import { getAuthUserId } from '@convex-dev/auth/server';
import { ConvexError, v } from 'convex/values';

import type { Initiative, Point, Scenario } from '../types';
import { tableSettings } from '../content/tableSettings';
import { distance } from '../map/geometry';
import { hasRolled } from '../map/initiative';
import { cellsAcross } from '../map/size';

import type { Doc, Id } from './_generated/dataModel';
import type { MutationCtx, QueryCtx } from './_generated/server';
import { shownTo, tokensOn } from './sight';

/*
 * What every function at a table asks first: which session, whose token, which map, whose turn.
 * Apart from play.ts so its neighbours can ask too without importing each other in a circle.
 */

/** A walk longer than this is not something anyone drew by hand. */
export const maxPathPoints = 1000;

/**
 * Whether a point is on the scenario, give or take two cells: a big creature's middle can stand
 * past a ragged edge of the grid. Also false for NaN and Infinity, which validators let through.
 */
export function onScenario({ width, height, grid }: Scenario, { x, y }: Point): boolean
{
    const margin = grid.size * 2;

    return x >= -margin && y >= -margin && x <= width + margin && y <= height + margin;
}

/** What a phone sends along with every call, see runsTable. */
export const seat = { joined: v.optional(v.boolean()) };

/**
 * Whether someone asks as the GM. A GM who joined their own table with a phone is a player there,
 * no more: held to the same rules, and shown and told the same.
 */
export function runsTable(session: Doc<'sessions'>, userId: Id<'users'> | null, joined: boolean | undefined): boolean
{
    return session.ownerId === userId && joined !== true;
}

/** Whether a path, ruler or line comes from the asker, and from the same side of the table: a GM may play along on a phone. */
export function sameSeat(doc: { userId: Id<'users'>; joined?: boolean }, userId: Id<'users'> | null, joined: boolean | undefined): boolean
{
    return doc.userId === userId && (doc.joined === true) === (joined === true);
}

export async function sessionOf(ctx: QueryCtx, sessionId: Id<'sessions'>): Promise<Doc<'sessions'>>
{
    const session = await ctx.db.get('sessions', sessionId);

    if (!session)
        throw new ConvexError('That session does not exist.');

    return session;
}

/**
 * Whether a ruler, area or spell starting or ending at these points lands on a token its maker
 * gets and the other players do not, so sharing it would give the token away, see marks and spell.
 * maker is a player's own token, or null for the GM, who gets every token.
 */
export async function givesAway(ctx: QueryCtx, sessionId: Id<'sessions'>, scenarioId: string, points: Point[], maker: Id<'tokens'> | null): Promise<boolean>
{
    const unseen = (await tokensOn(ctx, sessionId, scenarioId)).filter((token) => !shownTo(token, null) && (maker === null || shownTo(token, maker)));
    // The map is big, and a ruler asks with every cell, so it is only read when it matters.
    const scenario = unseen.length > 0 ? await scenarioOf(ctx, sessionId, scenarioId) : null;

    return scenario !== null && !scenario.noSpawn && unseen.some((token) => points.some((point) => distance(point, token) <= (scenario.grid.size * cellsAcross(token.size)) / 2));
}

/**
 * What changes often at a live table: the fight, the group check and the notes read. Kept off the
 * session, which every query at the table reads, so a turn ending only reruns status.
 */
export function stateOf(ctx: QueryCtx, sessionId: Id<'sessions'>)
{
    return ctx.db
        .query('tableState')
        .withIndex('by_sessionId', (q) => q.eq('sessionId', sessionId))
        .unique();
}

/** The fight on the map being played, if there is one. */
export async function fightOf(ctx: QueryCtx, sessionId: Id<'sessions'>): Promise<Initiative | undefined>
{
    return (await stateOf(ctx, sessionId))?.initiative;
}

/** Changes the table's state, see stateOf. An undefined field is cleared. */
export async function setState(ctx: MutationCtx, sessionId: Id<'sessions'>, change: Partial<Pick<Doc<'tableState'>, 'initiative' | 'check' | 'notesRead' | 'doors'>>)
{
    const doc = await stateOf(ctx, sessionId);

    if (doc)
        await ctx.db.patch('tableState', doc._id, change);
    else
        await ctx.db.insert('tableState', { sessionId, ...change });

}

/** The token whose turn it is, also one off the map. */
export function turnTokenOf(ctx: QueryCtx, fight: Initiative)
{
    const turnId = fight.turn ? ctx.db.normalizeId('tokens', fight.turn) : null;

    return turnId ? ctx.db.get('tokens', turnId) : null;
}

/** Whether a token is a player's own or one of their companions. */
export function belongsTo(token: Doc<'tokens'> | null | undefined, ownerId: Id<'tokens'>): boolean
{
    return token?._id === ownerId || token?.summonOf === ownerId;
}

/**
 * A player held by the fight: everyone while the rolls come in, then all but whose turn it is. On
 * their companion's turn they play all their tokens too, see Summons and companions in PLAN.md.
 */
export async function waitsTurn(ctx: QueryCtx, fight: Initiative | undefined, ownerId: Id<'tokens'>): Promise<boolean>
{
    if (!fight?.begun)
        return fight !== undefined;

    // Without a roll by Begin, a player sits the fight out and moves freely.
    return hasRolled(fight, ownerId) && !belongsTo(await turnTokenOf(ctx, fight), ownerId);
}

/**
 * Refuses a player's token moving while the GM pauses the table or it is not their turn: moves,
 * and summons called or sent off in summons.ts, which are moves too. Those, with calling, may also
 * go before the turns begin, once the player's own roll is in for the companion to take.
 */
export async function requireTurn(ctx: QueryCtx, session: Doc<'sessions'>, ownerId: Id<'tokens'>, calling = false)
{
    if (session.live !== true || session.frozen === true)
        throw new ConvexError('Movement is paused by the GM.');

    const fight = await fightOf(ctx, session._id);

    if (calling && fight?.begun === false && hasRolled(fight, ownerId))
        return;

    if (await waitsTurn(ctx, fight, ownerId))
        throw new ConvexError('Wait for your turn.');

}

/** The token kept for a player, also while they are away. Only for coming back, see ownToken. */
export function keptToken(ctx: QueryCtx, sessionId: Id<'sessions'>, userId: Id<'users'>)
{
    return ctx.db
        .query('tokens')
        .withIndex('by_sessionId_and_userId', (q) => q.eq('sessionId', sessionId).eq('userId', userId))
        .unique();
}

/**
 * The token of a player at the table, which every call of theirs asks for. Null while the table is
 * closed, and after Continue until they give the password again, so they reach nothing of it.
 */
export async function ownToken(ctx: QueryCtx, sessionId: Id<'sessions'>, userId: Id<'users'>)
{
    if ((await ctx.db.get('sessions', sessionId))?.live !== true)
        return null;

    const token = await keptToken(ctx, sessionId, userId);

    return token?.away === true ? null : token;
}

export function scenarioDocOf(ctx: QueryCtx, sessionId: Id<'sessions'>, scenarioId: string)
{
    return ctx.db
        .query('scenarios')
        .withIndex('by_sessionId_and_scenario_id', (q) =>
            q.eq('sessionId', sessionId).eq('scenario.id', scenarioId),
        )
        .unique();
}

export async function scenarioOf(ctx: QueryCtx, sessionId: Id<'sessions'>, scenarioId: string): Promise<Scenario | null>
{
    return (await scenarioDocOf(ctx, sessionId, scenarioId))?.scenario ?? null;
}

/**
 * The session, for its host or, while the table is open, a player who joined it. Null for anyone
 * else, and for a session that is gone: the pages follow these queries live, so they show a message rather than fail.
 */
export async function memberOf(ctx: QueryCtx, sessionId: Id<'sessions'>): Promise<Doc<'sessions'> | null>
{
    const userId = await getAuthUserId(ctx);
    const session = await ctx.db.get('sessions', sessionId);

    if (!userId || !session)
        return null;

    return session.ownerId === userId || (await ownToken(ctx, sessionId, userId)) ? session : null;
}

/** The GM's colour on every screen, as players have their ring, see gmColor in the schema. */
export function gmColorOf(session: Doc<'sessions'>)
{
    return tableSettings(session).gmColor;
}
