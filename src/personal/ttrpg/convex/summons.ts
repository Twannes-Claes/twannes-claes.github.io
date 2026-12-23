import { getAuthUserId } from '@convex-dev/auth/server';
import { ConvexError, v } from 'convex/values';

import type { Token } from '../types';
import { maxSummons, tokenName } from '../content/limits';
import { cleanCutOut } from '../map/cutOut';
import { cleanStats } from '../map/health';
import { spawnSpots } from '../map/spawn';

import type { Doc, Id } from './_generated/dataModel';
import { mutation, query, type MutationCtx, type QueryCtx } from './_generated/server';
import { requireUser } from './access';
import { dropCompanion } from './characters';
import { limit } from './limits';
import { dropDraftOf, dropToken, joinFight, ownToken, requireTurn, scenarioOf, sessionOf, showLook, tokenOf } from './play';
import { cutOutValidator, sizeValidator } from './schema';
import { refreshSight, tokensOn } from './sight';

/*
 * A player's summons and companions, see "Summons and companions" in PLAN.md: tokens of kind player
 * that belong to the player's own token through summonOf. So they see through the fog and walk like
 * players, on their owner's turn in a fight or their own; they stay out of group checks. At 0 HP
 * one vanishes onto the tray, off the map like a monster, until its player summons it again. Signed in with Discord, they
 * are kept with the character as companions and come along, off, to the next table.
 */

/** The player's own token a token answers to while the table is open: itself, or the one that summoned it. */
export async function controllerOf(ctx: QueryCtx, token: Doc<'tokens'>, userId: Id<'users'>): Promise<Doc<'tokens'> | null>
{
    const own = await ownToken(ctx, token.sessionId, userId);

    return own && (own._id === token._id || own._id === token.summonOf) ? own : null;
}

export function summonsOf(ctx: QueryCtx, ownerId: Id<'tokens'>)
{
    return ctx.db
        .query('tokens')
        .withIndex('by_summonOf', (q) => q.eq('summonOf', ownerId))
        .take(maxSummons);
}

/** A player's summons leave with them, on leaving or being removed. */
export async function dropSummonsOf(ctx: MutationCtx, ownerId: Id<'tokens'>)
{
    for (const summon of await summonsOf(ctx, ownerId))
        await dropToken(ctx, summon);

}

/** A summon's numbers at full health. Summons have no Perception of their own to check against. */
function summonStats(maxHp: number, ac: number)
{
    return cleanStats({ hp: maxHp, maxHp, tempHp: 0, ac, perception: 10 });
}

/** A saved character's companions come to the table with them, off, for the player to call. */
export async function bringCompanions(ctx: MutationCtx, owner: Doc<'tokens'>, characterId: Id<'characters'>)
{
    const companions = await ctx.db
        .query('companions')
        .withIndex('by_characterId', (q) => q.eq('characterId', characterId))
        .take(maxSummons);

    for (const companion of companions)
    {
        await ctx.db.insert('tokens', {
            sessionId: owner.sessionId,
            kind: 'player',
            name: companion.name,
            color: owner.color,
            size: companion.size,
            speed: 30,
            avatar: companion.avatar,
            cutOut: companion.cutOut,
            scenarioId: owner.scenarioId,
            x: owner.x,
            y: owner.y,
            tray: true,
            summonOf: owner._id,
            companionId: companion._id,
            ...summonStats(companion.maxHp, companion.ac),
        });
    }
}

/** Where a summon called beside its owner stands: the nearest free cells around them. */
async function besideOwner(ctx: QueryCtx, owner: Doc<'tokens'>, size: Token['size'])
{
    const scenario = await scenarioOf(ctx, owner.sessionId, owner.scenarioId);

    if (!scenario)
        throw new ConvexError('The map is not ready yet. Try again in a moment.');

    const here = await tokensOn(ctx, owner.sessionId, owner.scenarioId);
    const [spot] = spawnSpots({ ...scenario, spawn: { x: owner.x, y: owner.y } }, [{ size }], here);

    return { scenario, spot };
}

/** The player's summons, off ones too, with their numbers, for the phone's settings. */
export const mine = query({
    args: { sessionId: v.id('sessions') },
    handler: async (ctx, { sessionId }): Promise<Token[]> =>
    {
        const userId = await getAuthUserId(ctx);
        const own = userId ? await ownToken(ctx, sessionId, userId) : null;

        return own ? (await summonsOf(ctx, own._id)).map(tokenOf) : [];
    },
});

/**
 * A player calls a new summon beside their token, or with off, as on joining, has it wait off the
 * map until they call it. Signed in with Discord, it is kept with their character for next time. Gives its id, for its picture to follow.
 */
export const add = mutation({
    args: { sessionId: v.id('sessions'), name: v.string(), size: sizeValidator, maxHp: v.number(), ac: v.number(), off: v.optional(v.boolean()) },
    handler: async (ctx, { sessionId, name, size, maxHp, ac, off }) =>
    {
        const userId = await requireUser(ctx);
        const own = await ownToken(ctx, sessionId, userId);
        const summon = tokenName(name);

        if (!own)
            throw new ConvexError('Join the table first.');

        if (!summon)
            throw new ConvexError('Your companion needs a name.');

        const session = await sessionOf(ctx, sessionId);

        if (!off)
            await requireTurn(ctx, session, own._id, true);

        if ((await summonsOf(ctx, own._id)).length >= maxSummons)
            throw new ConvexError(`You can have ${maxSummons} companions at most.`);

        await limit(ctx, userId, 'make');

        const stats = summonStats(maxHp, ac);
        const beside = off ? null : await besideOwner(ctx, own, size);
        const companionId = own.characterId
            ? await ctx.db.insert('companions', { characterId: own.characterId, name: summon, size, maxHp: stats.maxHp, ac: stats.ac })
            : undefined;

        const tokenId = await ctx.db.insert('tokens', {
            sessionId,
            kind: 'player',
            name: summon,
            color: own.color,
            size,
            speed: 30,
            scenarioId: own.scenarioId,
            ...(beside?.spot ?? { x: own.x, y: own.y, tray: true }),
            summonOf: own._id,
            companionId,
            ...stats,
        });

        if (beside)
        {
            await joinFight(ctx, session, own._id, tokenId);
            await refreshSight(ctx, sessionId, beside.scenario);
        }

        return tokenId;
    },
});

/** A player calls a summon onto the map beside them, or sends it off onto the tray. */
export const setOn = mutation({
    args: { tokenId: v.id('tokens'), on: v.boolean() },
    handler: async (ctx, { tokenId, on }) =>
    {
        const userId = await requireUser(ctx);
        const summon = await ctx.db.get('tokens', tokenId);
        const owner = summon?.summonOf ? await controllerOf(ctx, summon, userId) : null;

        if (!summon || !owner)
            throw new ConvexError('That is not your companion.');

        const session = await sessionOf(ctx, owner.sessionId);

        await requireTurn(ctx, session, owner._id, true);

        if (!on)
        {
            await ctx.db.patch('tokens', tokenId, { tray: true, path: undefined, movedAt: undefined });
            await dropDraftOf(ctx, tokenId);
        }
        else
        {
            const { spot } = await besideOwner(ctx, owner, summon.size);

            await ctx.db.patch('tokens', tokenId, { tray: undefined, scenarioId: owner.scenarioId, ...spot, path: undefined, movedAt: undefined });
            await joinFight(ctx, session, owner._id, tokenId);
        }

        const scenario = await scenarioOf(ctx, owner.sessionId, owner.scenarioId);

        if (scenario)
            await refreshSight(ctx, owner.sessionId, scenario);

        return null;
    },
});

/**
 * A player summons one again: back at full health, without conditions, beside them. For one that
 * fell at 0, which waits off the map, or a fresh one in place of a hurt one.
 */
export const resummon = mutation({
    args: { tokenId: v.id('tokens') },
    handler: async (ctx, { tokenId }) =>
    {
        const userId = await requireUser(ctx);
        const summon = await ctx.db.get('tokens', tokenId);
        const owner = summon?.summonOf ? await controllerOf(ctx, summon, userId) : null;

        if (!summon || !owner)
            throw new ConvexError('That is not your companion.');

        const session = await sessionOf(ctx, owner.sessionId);

        await requireTurn(ctx, session, owner._id, true);

        const { scenario, spot } = await besideOwner(ctx, owner, summon.size);

        await dropDraftOf(ctx, tokenId);
        await ctx.db.patch('tokens', tokenId, {
            ...summonStats(summon.maxHp ?? 1, summon.ac ?? 10),
            conditions: undefined,
            tray: undefined,
            scenarioId: owner.scenarioId,
            ...spot,
            path: undefined,
            movedAt: undefined,
        });
        await joinFight(ctx, session, owner._id, tokenId);
        await refreshSight(ctx, owner.sessionId, scenario);

        return null;
    },
});

/**
 * A player changes a summon as they level up: its look, max HP and AC, on their saved character
 * too. Its HP stays, never past the new max.
 */
export const edit = mutation({
    args: { tokenId: v.id('tokens'), name: v.string(), size: sizeValidator, maxHp: v.number(), ac: v.number(), cutOut: v.optional(cutOutValidator) },
    handler: async (ctx, { tokenId, name, size, maxHp, ac, cutOut }) =>
    {
        const userId = await requireUser(ctx);
        const summon = await ctx.db.get('tokens', tokenId);
        const owner = summon?.summonOf ? await controllerOf(ctx, summon, userId) : null;
        const renamed = tokenName(name);

        if (!summon || !owner)
            throw new ConvexError('That is not your companion.');

        if (!renamed)
            throw new ConvexError('Your companion needs a name.');

        const stats = cleanStats({ hp: summon.hp ?? maxHp, maxHp, tempHp: summon.tempHp ?? 0, ac, perception: summon.perception ?? 10 });

        const out = cleanCutOut(cutOut);

        await showLook(ctx, summon, { name: renamed, color: summon.color, size, ...out });
        await ctx.db.patch('tokens', tokenId, stats);

        if (summon.companionId && (await ctx.db.get('companions', summon.companionId)))
            await ctx.db.patch('companions', summon.companionId, { name: renamed, size, maxHp: stats.maxHp, ac: stats.ac, ...out });

        return null;
    },
});

/**
 * A player deletes a summon for good, from their saved character too. The GM taking one off the
 * table goes through kick in play.ts instead, which leaves the saved one.
 */
export const remove = mutation({
    args: { tokenId: v.id('tokens') },
    handler: async (ctx, { tokenId }) =>
    {
        const userId = await requireUser(ctx);
        const summon = await ctx.db.get('tokens', tokenId);
        const owner = summon?.summonOf ? await controllerOf(ctx, summon, userId) : null;

        if (!summon || !owner)
            throw new ConvexError('That is not your companion.');

        const companion = summon.companionId ? await ctx.db.get('companions', summon.companionId) : null;

        if (companion)
            await dropCompanion(ctx, companion);

        await dropToken(ctx, summon);

        const scenario = await scenarioOf(ctx, owner.sessionId, owner.scenarioId);

        if (scenario)
            await refreshSight(ctx, owner.sessionId, scenario);

        return null;
    },
});
