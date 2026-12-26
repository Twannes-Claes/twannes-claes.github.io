import { ConvexError, v } from 'convex/values';

import type { Loot } from '../types';
import { capitalised } from '../content/limits';
import { changedLoot } from '../content/loot';

import type { Doc, Id } from './_generated/dataModel';
import { mutation, query, type MutationCtx, type QueryCtx } from './_generated/server';
import { requireUser, touch } from './access';
import { say } from './chat';
import { limit } from './limits';
import { lootChangeValidator } from './schema';
import { memberOf, ownToken, runsTable, seat } from './table';

/*
 * The party's gold and things, see Loot in PLAN.md. One document per session, as it is short and
 * always shown whole. Who may do what is in content/loot.ts.
 */

function lootOf(ctx: QueryCtx, sessionId: Id<'sessions'>)
{
    return ctx.db
        .query('loot')
        .withIndex('by_sessionId', (q) => q.eq('sessionId', sessionId))
        .unique();
}

/** The loot for everyone at the table, and for the host also while it is closed. */
export const list = query({
    args: { sessionId: v.id('sessions') },
    handler: async (ctx, { sessionId }): Promise<Loot | null> =>
    {
        if (!(await memberOf(ctx, sessionId)))
            return null;

        const loot = await lootOf(ctx, sessionId);

        return {
            gold: loot?.gold ?? 0,
            things: (loot?.things ?? []).map(({ id, text, value, owner }) => ({ id, text, value, owner: owner && { tokenId: owner.tokenId, name: owner.name } })),
        };
    },
});

/** Anyone at the table changes the loot, as far as they may, and the chat says so while it is live. */
export const change = mutation({
    args: { ...seat, sessionId: v.id('sessions'), change: lootChangeValidator },
    handler: async (ctx, { joined, sessionId, change }) =>
    {
        const userId = await requireUser(ctx);
        const session = await ctx.db.get('sessions', sessionId);
        const host = session !== null && runsTable(session, userId, joined);
        const mine = host ? null : await ownToken(ctx, sessionId, userId);

        if (!session || (!host && !mine))
            throw new ConvexError('Join the session first.');

        await limit(ctx, userId, 'loot');

        const doc = await lootOf(ctx, sessionId);
        const toId = change.kind === 'take' ? mine?._id : 'to' in change ? change.to : undefined;
        const token = toId ? await ctx.db.get('tokens', toId) : null;
        const to = token && token.sessionId === sessionId && token.kind === 'player' && !token.summonOf && !token.away ? { tokenId: token._id, characterId: token.characterId, name: capitalised(token.name) } : undefined;
        const changed = changedLoot(doc ?? { gold: 0, things: [] }, change, { actor: mine?._id ?? null, to, id: crypto.randomUUID() });

        if (typeof changed === 'string')
            throw new ConvexError(changed);

        const { gold, things, said } = changed;

        if (!said)
            return null;

        if (host)
            await touch(ctx, session);

        if (doc)
            await ctx.db.patch('loot', doc._id, { gold, things });
        else
            await ctx.db.insert('loot', { sessionId, gold, things });

        if (session.live === true)
            await say(ctx, sessionId, userId, mine, said);

        return null;
    },
});

/**
 * A player's token leaves the table, by leaving or a kick. A saved character keeps its things for
 * when it joins again, see claimLoot. An anonymous one cannot be known again, so its things go back
 * to the party.
 */
export async function releaseLoot(ctx: MutationCtx, token: Doc<'tokens'>)
{
    const doc = await lootOf(ctx, token.sessionId);
    const released = (owner: Doc<'loot'>['things'][number]['owner']) => owner?.tokenId === token._id && !(owner.characterId && token.characterId);

    if (doc?.things.some(({ owner }) => released(owner)))
        await ctx.db.patch('loot', doc._id, { things: doc.things.map((thing) => (released(thing.owner) ? { ...thing, owner: undefined } : thing)) });

}

/**
 * A saved character joined: the things it had here are its new token's. Also for a new name, which
 * a player without an account keeps by their token.
 */
export async function claimLoot(ctx: MutationCtx, sessionId: Id<'sessions'>, characterId: Id<'characters'> | undefined, tokenId: Id<'tokens'>, name: string)
{
    const doc = await lootOf(ctx, sessionId);
    const claims = (owner: Doc<'loot'>['things'][number]['owner']) => (characterId ? owner?.characterId === characterId : owner?.tokenId === tokenId);

    if (doc?.things.some(({ owner }) => claims(owner)))
        await ctx.db.patch('loot', doc._id, { things: doc.things.map((thing) => (claims(thing.owner) ? { ...thing, owner: { tokenId, characterId, name } } : thing)) });

}

/** The session's loot, when it is deleted. */
export async function clearLoot(ctx: MutationCtx, sessionId: Id<'sessions'>)
{
    const doc = await lootOf(ctx, sessionId);

    if (doc)
        await ctx.db.delete('loot', doc._id);

}
