import { getAuthUserId } from '@convex-dev/auth/server';
import { ConvexError, v } from 'convex/values';

import type { ChatMessage } from '../types';

import { capitalised } from '../content/limits';

import { internal } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';
import { internalMutation, mutation, query, type MutationCtx, type QueryCtx } from './_generated/server';
import { requireUser, touch } from './access';
import { limit, spend } from './limits';
import { storedPicture, sweepDelay } from './pictures';
import { tokensOf } from './sight';
import { gmColorOf, ownToken, runsTable, seat } from './table';
import { dropFile } from './usage';

/*
 * The table chat, see Chat and handouts in PLAN.md. Whispers and handouts for one player are
 * filtered here, so no other phone is ever sent them.
 */

/** Messages a session keeps, like the dice log, older ones are deleted. */
const maxMessages = 50;

/** Handouts are kept apart from the chat, so a busy table does not push the clue off a phone. */
const maxHandouts = 30;

const maxText = 1000;

/**
 * A player's picture, shrunk to 1600 px by uploadChatPicture in services/backend.ts, is well under
 * this even as PNG. The GM's handouts take the 15 MB of a map, see pictures.ts.
 */
export const maxPlayerPictureBytes = 8 * 1024 * 1024;

function latest(ctx: QueryCtx, sessionId: Id<'sessions'>, handout: boolean, count: number)
{
    return ctx.db
        .query('messages')
        .withIndex('by_sessionId_and_handout', (q) => q.eq('sessionId', sessionId).eq('handout', handout))
        .order('desc')
        .take(count);
}

/** Deletes the messages of a session past the newest keep, with their pictures. */
async function trim(ctx: MutationCtx, sessionId: Id<'sessions'>, handout: boolean, keep: number)
{
    for (const doc of (await latest(ctx, sessionId, handout, keep + 100)).slice(keep))
    {
        if (doc.storageId)
            await dropFile(ctx, doc.storageId);

        await ctx.db.delete('messages', doc._id);
    }
}

/** Every message and handout of a session, when it is deleted. */
export async function clearChat(ctx: MutationCtx, sessionId: Id<'sessions'>)
{
    await trim(ctx, sessionId, false, 0);
    await trim(ctx, sessionId, true, 0);
}

/** A line the app says in someone's name, what they did with the loot. mine is null for the GM. */
export async function say(ctx: MutationCtx, sessionId: Id<'sessions'>, userId: Id<'users'>, mine: Doc<'tokens'> | null, text: string)
{
    await ctx.db.insert('messages', { sessionId, userId, name: mine ? mine.name : 'GM', color: mine?.color, text, handout: false, loot: true });
    await trim(ctx, sessionId, false, maxMessages);
}

/**
 * The chat oldest first, for the host and the players. The host gets every whisper, but players'
 * to each other when the table keeps those private, a player what is for everyone and the
 * whispers and handouts they sent or got, and with asPlayer the table
 * screen only what is for everyone.
 */
export const list = query({
    args: { ...seat, sessionId: v.id('sessions'), asPlayer: v.optional(v.boolean()) },
    handler: async (ctx, { joined, sessionId, asPlayer }): Promise<ChatMessage[]> =>
    {
        const userId = await getAuthUserId(ctx);
        const session = await ctx.db.get('sessions', sessionId);

        if (!userId || !session)
            return [];

        const host = runsTable(session, userId, joined);
        const mine = host ? null : await ownToken(ctx, sessionId, userId);

        if (!host && !mine)
            return [];

        const gm = gmColorOf(session);
        const docs = [...(await latest(ctx, sessionId, false, maxMessages)), ...(await latest(ctx, sessionId, true, maxHandouts))];
        // Only a player's line has a colour, also that of a GM who joined.
        const byGm = (doc: Doc<'messages'>) => doc.color === undefined;
        const sent = (doc: Doc<'messages'>) => doc.userId === userId && byGm(doc) === host;
        // A player's whisper to another player, kept from the host when the table says so.
        const between = (doc: Doc<'messages'>) => doc.to !== undefined && !byGm(doc);
        const shown = docs.filter((doc) => (!doc.to && !doc.toGm) || (host ? asPlayer !== true && !(session.privateWhispers === true && between(doc)) : doc.to === mine?._id || sent(doc)));

        return shown
            .sort((a, b) => a._creationTime - b._creationTime)
            .map((doc) => ({
                id: doc._id,
                name: capitalised(doc.name),
                // The GM's own lines and whispers to the GM in the GM's colour as it is now.
                color: doc.color ?? gm,
                text: doc.text,
                to: doc.to,
                toGm: doc.toGm === true,
                toName: doc.toName && capitalised(doc.toName),
                toColor: doc.toGm ? gm : doc.toColor,
                handout: doc.handout,
                byGm: byGm(doc),
                picture: doc.storageId,
                loot: doc.loot,
                // A player who joins again on a new sign-in has a new account, so their own lines
                // are also known by their character. Only where a line sits, never who sees it.
                mine: sent(doc) || (mine !== null && !byGm(doc) && doc.name === mine.name),
            }));
    },
});

/**
 * The other players at the table, to whisper to. Names only and apart from play.tokens, which
 * leaves out a player gone invisible.
 */
export const people = query({
    args: { sessionId: v.id('sessions') },
    handler: async (ctx, { sessionId }): Promise<{ id: Id<'tokens'>; name: string }[]> =>
    {
        const userId = await getAuthUserId(ctx);
        const mine = userId ? await ownToken(ctx, sessionId, userId) : null;

        if (!mine)
            return [];

        return (await tokensOf(ctx, sessionId))
            .filter((token) => token.kind === 'player' && !token.summonOf && !token.away && token._id !== mine._id)
            .map((token) => ({ id: token._id, name: capitalised(token.name) }));
    },
});

/**
 * Sends to everyone or, as a whisper, to one player or from a player to the host. Only the host
 * sends handouts, with a picture uploaded through pictures.uploadUrl. A player sends a picture
 * stored by the /chat-picture route in http.ts. False when that picture was refused, see storedPicture.
 */
export const send = mutation({
    args: {
        ...seat,
        sessionId: v.id('sessions'),
        text: v.string(),
        to: v.optional(v.id('tokens')),
        toGm: v.optional(v.boolean()),
        handout: v.optional(v.boolean()),
        storageId: v.optional(v.id('_storage')),
    },
    handler: async (ctx, { joined, sessionId, text, to, toGm, handout = false, storageId }) =>
    {
        const userId = await requireUser(ctx);
        const session = await ctx.db.get('sessions', sessionId);
        const host = session !== null && runsTable(session, userId, joined);
        const mine = host ? null : await ownToken(ctx, sessionId, userId);

        if (!session || (!host && !mine))
            throw new ConvexError('Join the session to chat.');

        if (!host && handout)
            throw new ConvexError('Only the GM sends handouts.');

        // The host is the GM, so only a player whispers to the GM.
        const gm = !host && toGm === true;
        const player = to && !gm ? await ctx.db.get('tokens', to) : null;

        if (to && !gm && (!player || player.sessionId !== sessionId || player.kind !== 'player' || player.away || player._id === mine?._id))
            throw new ConvexError('That player has left.');

        const clean = text.trim().slice(0, maxText);

        if (!clean && !storageId)
            throw new ConvexError('Write something first.');

        await limit(ctx, userId, 'chat');

        const picture = storageId ? await storedPicture(ctx, storageId, host ? undefined : maxPlayerPictureBytes) : undefined;
        // A player's picture is a line of the chat, gone with the oldest. The GM's is a handout.
        const kept = handout || (host && storageId !== undefined);

        if (picture === null)
            return false;

        if (host)
            await touch(ctx, session);

        await ctx.db.insert('messages', {
            sessionId,
            userId,
            name: mine ? mine.name : 'GM',
            color: mine?.color,
            text: clean,
            to: player?._id,
            toGm: gm || undefined,
            toName: player?.name,
            toColor: player?.color,
            handout: kept,
            storageId,
        });
        await trim(ctx, sessionId, kept, kept ? maxHandouts : maxMessages);

        return true;
    },
});

/** The host takes a message or a handout out of the chat, with its picture. */
export const remove = mutation({
    args: { messageId: v.id('messages') },
    handler: async (ctx, { messageId }) =>
    {
        const userId = await requireUser(ctx);
        const doc = await ctx.db.get('messages', messageId);
        const session = doc ? await ctx.db.get('sessions', doc.sessionId) : null;

        if (!doc || session?.ownerId !== userId)
            return null;

        if (doc.storageId)
            await dropFile(ctx, doc.storageId);

        await ctx.db.delete('messages', messageId);

        return null;
    },
});

/**
 * Whether someone at the table may store a picture for the chat, ten every ten minutes ('picture'
 * in limits.ts), asked by the /chat-picture route in http.ts before it stores anything. A file
 * nothing claims is swept away, see pictures.sweep.
 */
export const allowPicture = internalMutation({
    args: { sessionId: v.id('sessions'), userId: v.id('users') },
    handler: async (ctx, { sessionId, userId }): Promise<'allowed' | 'not joined' | 'too many'> =>
    {
        const session = await ctx.db.get('sessions', sessionId);

        if (!session || (session.ownerId !== userId && !(await ownToken(ctx, sessionId, userId))))
            return 'not joined';

        if (!(await spend(ctx, userId, 'picture')))
            return 'too many';

        await ctx.scheduler.runAfter(sweepDelay, internal.pictures.sweep, { since: Date.now() });

        return 'allowed';
    },
});
