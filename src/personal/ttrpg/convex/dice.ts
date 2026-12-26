import { getAuthUserId } from '@convex-dev/auth/server';
import { ConvexError, v } from 'convex/values';

import type { DiceRoll, SavedRoll, SetRoll } from '../types';
import { capitalised, maxSavedRolls, tokenName } from '../content/limits';
import { diceSides, maxDice, rollDice } from '../map/dice';
import { cleanRoll } from '../map/initiative';

import type { Id } from './_generated/dataModel';
import { mutation, query, type MutationCtx, type QueryCtx } from './_generated/server';
import { requireUser } from './access';
import { limit } from './limits';
import { ownToken, runsTable, seat } from './table';

/*
 * The dice roller, see Dice in PLAN.md. Rolled here, so nobody picks their own numbers, and kept
 * as a short log every screen at the table follows.
 */

/** Rolls a session keeps, older ones are deleted, so the log stays small on the free plan. */
const maxRolls = 20;

/** Every roll of a session, when its table closes or it is deleted. */
export async function clearRolls(ctx: MutationCtx, sessionId: Id<'sessions'>)
{
    const docs = await ctx.db
        .query('rolls')
        .withIndex('by_sessionId', (q) => q.eq('sessionId', sessionId))
        .take(maxRolls * 2);

    for (const doc of docs)
        await ctx.db.delete('rolls', doc._id);
}

/**
 * The last rolls, newest first, for the host and the players. Only the host gets hidden ones, and
 * not with asPlayer, as the table screen runs as the host, like decals.
 */
export const list = query({
    args: { ...seat, sessionId: v.id('sessions'), asPlayer: v.optional(v.boolean()) },
    handler: async (ctx, { joined, sessionId, asPlayer }): Promise<DiceRoll[]> =>
    {
        const userId = await getAuthUserId(ctx);
        const session = await ctx.db.get('sessions', sessionId);

        if (!userId || !session)
            return [];

        const gm = runsTable(session, userId, joined);
        const host = gm && asPlayer !== true;

        if (!gm && !(await ownToken(ctx, sessionId, userId)))
            return [];

        const docs = await ctx.db
            .query('rolls')
            .withIndex('by_sessionId', (q) => q.eq('sessionId', sessionId))
            .order('desc')
            .take(maxRolls);

        return docs.filter((doc) => host || !doc.hidden).map(({ _id, userId: by, name, color, sides, count, modifier, edge, hidden, dice, total }) => ({ id: _id, name: capitalised(name), color, mine: by === userId && (color === undefined) === gm, sides, count, modifier, edge, hidden, dice, total }));
    },
});

/** The dice someone asks for, checked, or an error for the page to show. */
function cleanDice({ sides, count, modifier }: SetRoll): SetRoll
{
    if (!diceSides.includes(sides) || !Number.isInteger(count) || count < 1 || count > maxDice)
        throw new ConvexError('Pick the dice to roll.');

    return { sides, count, modifier: cleanRoll(modifier) ?? 0 };
}

/** The host or a player rolls, giving the dice and the total. Only the host rolls hidden. */
export const roll = mutation({
    args: {
        ...seat,
        sessionId: v.id('sessions'),
        sides: v.number(),
        count: v.number(),
        modifier: v.number(),
        edge: v.optional(v.union(v.literal('advantage'), v.literal('disadvantage'))),
        hidden: v.optional(v.boolean()),
    },
    handler: async (ctx, { joined, sessionId, sides, count, modifier, edge, hidden }) =>
    {
        const userId = await requireUser(ctx);
        const session = await ctx.db.get('sessions', sessionId);
        const host = session !== null && runsTable(session, userId, joined);
        const mine = host ? null : await ownToken(ctx, sessionId, userId);

        if (!session || (!host && !mine))
            throw new ConvexError('Join the session to roll.');

        const dice = cleanDice({ sides, count, modifier });

        await limit(ctx, userId, 'roll');

        const ask = { ...dice, edge: sides === 20 && count === 1 ? edge : undefined };
        const rolled = rollDice(ask, Math.random);

        await ctx.db.insert('rolls', {
            sessionId,
            userId,
            name: mine ? mine.name : 'GM',
            color: mine?.color,
            ...ask,
            ...rolled,
            hidden: host && hidden ? true : undefined,
        });

        const old = await ctx.db
            .query('rolls')
            .withIndex('by_sessionId', (q) => q.eq('sessionId', sessionId))
            .order('desc')
            .take(maxRolls * 2);

        for (const doc of old.slice(maxRolls))
            await ctx.db.delete('rolls', doc._id);

        return rolled;
    },
});

/** What a player's saved rolls are kept with: their saved character, or else their token. Null for anyone not at the table. */
async function keeperOf(ctx: QueryCtx, sessionId: Id<'sessions'>, userId: Id<'users'>): Promise<Id<'characters'> | Id<'tokens'> | null>
{
    const token = await ownToken(ctx, sessionId, userId);
    const character = token?.characterId ? await ctx.db.get('characters', token.characterId) : null;

    return character?.userId === userId ? character._id : (token?._id ?? null);
}

function savedOf(ctx: QueryCtx, owner: Id<'characters'> | Id<'tokens'>)
{
    return ctx.db
        .query('savedRolls')
        .withIndex('by_owner', (q) => q.eq('owner', owner))
        .order('desc')
        .take(maxSavedRolls);
}

/** The player's own saved rolls, newest first. Nobody else gets them, the GM included. */
export const saved = query({
    args: { sessionId: v.id('sessions') },
    handler: async (ctx, { sessionId }): Promise<SavedRoll[]> =>
    {
        const userId = await getAuthUserId(ctx);
        const owner = userId && (await keeperOf(ctx, sessionId, userId));

        return owner ? (await savedOf(ctx, owner)).map(({ _id, name, sides, count, modifier }) => ({ id: _id, name, sides, count, modifier })) : [];
    },
});

/** A player saves a roll, with or without a name, or with an id changes one. Gives its id. */
export const save = mutation({
    args: { sessionId: v.id('sessions'), id: v.optional(v.id('savedRolls')), name: v.string(), sides: v.number(), count: v.number(), modifier: v.number() },
    handler: async (ctx, { sessionId, id, name, ...dice }): Promise<Id<'savedRolls'>> =>
    {
        const userId = await requireUser(ctx);
        const owner = await keeperOf(ctx, sessionId, userId);

        if (!owner)
            throw new ConvexError('Join the session to save a roll.');

        const row = { name: tokenName(name), ...cleanDice(dice) };

        await limit(ctx, userId, 'roll');

        if (id)
        {
            if ((await ctx.db.get('savedRolls', id))?.owner !== owner)
                throw new ConvexError('That saved roll is gone.');

            await ctx.db.patch('savedRolls', id, row);

            return id;
        }

        if ((await savedOf(ctx, owner)).length >= maxSavedRolls)
            throw new ConvexError(`You can keep ${maxSavedRolls} saved rolls at most.`);

        return await ctx.db.insert('savedRolls', { owner, ...row });
    },
});

/** A player deletes a saved roll. */
export const forget = mutation({
    args: { sessionId: v.id('sessions'), id: v.id('savedRolls') },
    handler: async (ctx, { sessionId, id }) =>
    {
        const owner = await keeperOf(ctx, sessionId, await requireUser(ctx));

        if (owner && (await ctx.db.get('savedRolls', id))?.owner === owner)
            await ctx.db.delete('savedRolls', id);

        return null;
    },
});

/** Every saved roll of a character or a token, when it is deleted. */
export async function clearSaved(ctx: MutationCtx, owner: Id<'characters'> | Id<'tokens'>)
{
    for (const doc of await savedOf(ctx, owner))
        await ctx.db.delete('savedRolls', doc._id);
}
