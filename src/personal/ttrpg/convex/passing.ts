import { getAuthUserId } from '@convex-dev/auth/server';
import { ConvexError, v } from 'convex/values';

import type { Draft, Drawing, SharedMark, Spell } from '../types';
import { maxPlayers } from '../content/limits';
import { colourPattern } from '../map/colours';
import { maxDrawingPoints, maxDrawings, penWidths } from '../map/drawings';
import { clamp } from '../map/geometry';

import { internal } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';
import { internalMutation, mutation, query, type MutationCtx, type QueryCtx } from './_generated/server';
import { requireUser } from './access';
import { clearRolls } from './dice';
import { limit, spend } from './limits';
import { markKindValidator, spellFields } from './schema';
import { shownTo } from './sight';
import { controllerOf } from './summons';
import { fightOf, givesAway, gmColorOf, maxPathPoints, memberOf, onScenario, ownToken, runsTable, sameSeat, scenarioOf, seat, sessionOf, waitsTurn } from './table';

/*
 * What passes over the map while a table is open: pings, spells, the paths being drawn, rulers and
 * lines. Each is shown to the other screens and gone again, unlike what play.ts keeps.
 */

/** How soon after one ping the next is taken, so a held finger or a stuck key cannot flood screens. */
const pingGap = 500;

/**
 * How long a ping, spell or hit stays, enough for every screen to play it once. Gone after that, so
 * a screen that joins or wakes up later never takes an old one for new, whatever its clock says.
 */
export const effectLife = 5000;

/** Drops a ping, spell or hit that had its time, unless a newer one took its place. */
export const dropEffect = internalMutation({
    args: { table: v.union(v.literal('pings'), v.literal('casts'), v.literal('hits')), sessionId: v.id('sessions'), at: v.number() },
    handler: async (ctx, { table, sessionId, at }) =>
    {
        const doc = await ctx.db
            .query(table)
            .withIndex('by_sessionId', (q) => q.eq('sessionId', sessionId))
            .unique();

        if (doc?.at === at)
            await ctx.db.delete(table, doc._id);

        return null;
    },
});

/**
 * The last ping on the map being played, for the host and the players. Every screen flashes one
 * when it changes, never the one already there when the page opens, so the clock stays out of
 * this query.
 */
export const ping = query({
    args: { sessionId: v.id('sessions') },
    handler: async (ctx, { sessionId }) =>
    {
        const session = await memberOf(ctx, sessionId);
        const doc = session
            ? await ctx.db
                .query('pings')
                .withIndex('by_sessionId', (q) => q.eq('sessionId', sessionId))
                .unique()
            : null;

        if (!session || !doc || !session.live || doc.scenarioId !== session.activeScenarioId)
            return null;

        return { x: doc.x, y: doc.y, color: doc.color, at: doc.at, call: doc.call };
    },
});

/**
 * The host or a player at the table flashes a spot on the map being played, on every screen. With
 * call, the host's alone, every phone and the table screen moves there too.
 */
export const sendPing = mutation({
    args: { ...seat, sessionId: v.id('sessions'), x: v.number(), y: v.number(), call: v.optional(v.boolean()) },
    handler: async (ctx, { joined, sessionId, x, y, call }) =>
    {
        const userId = await requireUser(ctx);
        const session = await sessionOf(ctx, sessionId);
        const scenarioId = session.activeScenarioId;
        const mine = runsTable(session, userId, joined) ? null : await ownToken(ctx, sessionId, userId);

        if (!runsTable(session, userId, joined) && !mine)
            throw new ConvexError('Join the session to ping.');

        if (call && mine)
            throw new ConvexError('Only the GM can call everyone.');

        const scenario = scenarioId && session.live ? await scenarioOf(ctx, sessionId, scenarioId) : null;

        if (!scenarioId || !scenario || !onScenario(scenario, { x, y }))
            return null;

        const doc = await ctx.db
            .query('pings')
            .withIndex('by_sessionId', (q) => q.eq('sessionId', sessionId))
            .unique();
        const at = Date.now();
        const ping = { sessionId, scenarioId, x, y, at, color: mine ? mine.color : gmColorOf(session), call };

        // A call always goes through, also right after someone's ping.
        if (doc && !call && at - doc.at < pingGap)
            return null;

        if (doc)
            await ctx.db.replace('pings', doc._id, ping);
        else
            await ctx.db.insert('pings', ping);

        await ctx.scheduler.runAfter(effectLife, internal.passing.dropEffect, { table: 'pings', sessionId, at });

        return null;
    },
});

/** The last spell effect on the map being played, played like a ping, see Spell in types.ts. */
export const spell = query({
    args: { ...seat, sessionId: v.id('sessions'), asPlayer: v.optional(v.boolean()) },
    handler: async (ctx, { joined, sessionId, asPlayer }): Promise<Spell | null> =>
    {
        const session = await memberOf(ctx, sessionId);
        const userId = await getAuthUserId(ctx);
        const doc = session
            ? await ctx.db
                .query('casts')
                .withIndex('by_sessionId', (q) => q.eq('sessionId', sessionId))
                .unique()
            : null;

        if (!session || !doc || !session.live || doc.scenarioId !== session.activeScenarioId)
            return null;

        if (doc.secret === true && (!runsTable(session, userId, joined) || asPlayer === true))
            return null;

        return { kind: doc.kind, from: doc.from, to: doc.to, element: doc.element, at: doc.at };
    },
});

/**
 * A spell effect ready to play, or null off the map. Apart from playing it, as a hit has to ask
 * what it would give away before it takes the dead off the map.
 */
export async function spellOf(ctx: QueryCtx, session: Doc<'sessions'>, gm: boolean, shape: Omit<Spell, 'at' | 'rise' | 'free'>): Promise<Omit<Doc<'casts'>, '_id' | '_creationTime'> | null>
{
    const sessionId = session._id;
    const scenarioId = session.activeScenarioId;
    const scenario = scenarioId && session.live ? await scenarioOf(ctx, sessionId, scenarioId) : null;

    if (!scenarioId || !scenario || !onScenario(scenario, shape.from) || ![shape.to.x, shape.to.y].every(Number.isFinite))
        return null;

    const secret = gm && (await givesAway(ctx, sessionId, scenarioId, [shape.from, shape.to], null));

    return { sessionId, scenarioId, ...shape, secret: secret || undefined, at: Date.now() };
}

export async function playSpell(ctx: MutationCtx, row: NonNullable<Awaited<ReturnType<typeof spellOf>>>)
{
    const doc = await ctx.db
        .query('casts')
        .withIndex('by_sessionId', (q) => q.eq('sessionId', row.sessionId))
        .unique();

    if (doc)
        await ctx.db.replace('casts', doc._id, row);
    else
        await ctx.db.insert('casts', row);

    await ctx.scheduler.runAfter(effectLife, internal.passing.dropEffect, { table: 'casts', sessionId: row.sessionId, at: row.at });
}

/**
 * The host or a player at the table plays a spell effect in the shape of the ruler they drew, on
 * every screen. Anyone who may measure may cast, as it is only a picture.
 */
export const cast = mutation({
    args: {
        ...seat,
        sessionId: v.id('sessions'),
        ...spellFields,
    },
    handler: async (ctx, { joined, sessionId, ...shape }) =>
    {
        const userId = await requireUser(ctx);
        const session = await sessionOf(ctx, sessionId);

        const gm = runsTable(session, userId, joined);

        if (!gm && !(await ownToken(ctx, sessionId, userId)))
            throw new ConvexError('Join the session to cast.');

        const played = await spellOf(ctx, session, gm, shape);

        if (!played)
            return null;

        await limit(ctx, userId, 'cast');
        await playSpell(ctx, played);

        return null;
    },
});

/** How long a path drawn but not walked shows without a change, so one left behind still goes. */
const draftLife = 5 * 60 * 1000;

function draftOf(ctx: QueryCtx, tokenId: Id<'tokens'>)
{
    return ctx.db
        .query('drafts')
        .withIndex('by_tokenId', (q) => q.eq('tokenId', tokenId))
        .unique();
}

export async function dropDraftOf(ctx: MutationCtx, tokenId: Id<'tokens'>)
{
    const doc = await draftOf(ctx, tokenId);

    if (doc)
        await ctx.db.delete('drafts', doc._id);

}

/**
 * The paths players are drawing on the map being played, or waiting to walk, for everyone at the
 * table but whoever draws each one, whose own screen shows it already. Only players' paths are
 * shared: a monster's is the GM's plan, and only the GM view shows it. A path starts at its
 * token, so one of a token a player does not get stays off their phone. With asPlayer the host
 * gets the ones they draw too: the Player view on the table screen runs as the host, but does
 * not show what the GM view draws, see PlayerView.tsx.
 */
export const drafts = query({
    args: { ...seat, sessionId: v.id('sessions'), asPlayer: v.optional(v.boolean()) },
    handler: async (ctx, { joined, sessionId, asPlayer }): Promise<Draft[]> =>
    {
        const session = await memberOf(ctx, sessionId);
        const userId = await getAuthUserId(ctx);

        if (!userId || !session || !session.live)
            return [];

        const docs = await ctx.db
            .query('drafts')
            .withIndex('by_sessionId', (q) => q.eq('sessionId', sessionId))
            .take(maxPlayers * 2);

        const gm = runsTable(session, userId, joined);
        const host = gm && asPlayer !== true;
        const mine = gm ? null : await ownToken(ctx, sessionId, userId);
        const shared: Draft[] = [];

        for (const doc of docs)
        {
            const { scenarioId, tokenId, points, feet } = doc;

            if (scenarioId !== session.activeScenarioId || (asPlayer !== true && sameSeat(doc, userId, joined)))
                continue;

            const token = host ? null : await ctx.db.get('tokens', tokenId);

            if (host || (token && shownTo(token, mine?._id ?? null)))
                shared.push({ id: tokenId, points, feet });

        }

        return shared;
    },
});

/**
 * A player's path as it is drawn, or null once it is walked or dropped. The host draws for any
 * player, a player only for their own token, while the session is live and not frozen.
 */
export const draw = mutation({
    args: {
        ...seat,
        tokenId: v.id('tokens'),
        points: v.union(v.array(v.object({ x: v.number(), y: v.number() })), v.null()),
        feet: v.number(),
    },
    handler: async (ctx, { joined, tokenId, points, feet }) =>
    {
        const userId = await requireUser(ctx);
        const token = await ctx.db.get('tokens', tokenId);

        if (!token || token.kind !== 'player' || token.away)
            return null;

        const session = await sessionOf(ctx, token.sessionId);
        const host = runsTable(session, userId, joined);

        const owner = host ? null : await controllerOf(ctx, token, userId);

        if (!host && !owner)
            throw new ConvexError('That is not your token.');

        const allowed = session.live === true && token.scenarioId === session.activeScenarioId && (host || (session.frozen !== true && !(await waitsTurn(ctx, await fightOf(ctx, token.sessionId), owner?._id ?? tokenId))));
        const scenario = points && allowed ? await scenarioOf(ctx, token.sessionId, token.scenarioId) : null;

        if (!points || !scenario)
        {
            await dropDraftOf(ctx, tokenId);

            return null;
        }

        if (points.length > maxPathPoints)
            throw new ConvexError('That path is too long.');

        // Over the rate the path only shows a moment late, so nothing is said.
        if (!(await spend(ctx, userId, 'drag')))
            return null;

        if (!points.every((point) => onScenario(scenario, point)))
            throw new ConvexError('That is off the map.');

        const doc = await draftOf(ctx, tokenId);
        const draft = {
            sessionId: token.sessionId,
            scenarioId: token.scenarioId,
            tokenId,
            userId,
            joined,
            points,
            feet: Math.round(clamp(feet, 0, 100000)),
            at: Date.now(),
        };

        if (doc)
        {
            await ctx.db.replace('drafts', doc._id, draft);

            return null;
        }

        const draftId = await ctx.db.insert('drafts', draft);

        await ctx.scheduler.runAfter(draftLife, internal.passing.dropDraft, { draftId });

        return null;
    },
});

/** Drops a path nobody has changed in a while, or checks again when it last changed. */
export const dropDraft = internalMutation({
    args: { draftId: v.id('drafts') },
    handler: async (ctx, { draftId }) =>
    {
        const doc = await ctx.db.get('drafts', draftId);

        if (!doc)
            return null;

        const left = doc.at + draftLife - Date.now();

        if (left > 0)
            await ctx.scheduler.runAfter(left, internal.passing.dropDraft, { draftId });
        else
            await ctx.db.delete('drafts', draftId);

        return null;
    },
});

/** How long a ruler or area shows without a change, so one left by a closed phone still goes. */
const markLife = 60 * 1000;

/**
 * The rulers and areas of effect being dragged out on the map being played, for everyone at the
 * table but whoever drags each one, whose own screen draws it. With asPlayer the host gets their
 * own too, for the Player view on the table screen, like drafts.
 */
export const marks = query({
    args: { ...seat, sessionId: v.id('sessions'), asPlayer: v.optional(v.boolean()) },
    handler: async (ctx, { joined, sessionId, asPlayer }): Promise<SharedMark[]> =>
    {
        const session = await memberOf(ctx, sessionId);
        const userId = await getAuthUserId(ctx);

        if (!session || !session.live)
            return [];

        const docs = await ctx.db
            .query('marks')
            .withIndex('by_sessionId_and_userId', (q) => q.eq('sessionId', sessionId))
            .take(maxPlayers + 1);
        const host = runsTable(session, userId, joined) && asPlayer !== true;

        return docs
            .filter((doc) => doc.scenarioId === session.activeScenarioId && (asPlayer === true || !sameSeat(doc, userId, joined)) && (host || doc.secret !== true))
            .map(({ _id, kind, from, to, rise, free, color }) => ({ id: _id, kind, from, to, rise, free, color }));
    },
});

/**
 * Someone at the table drags out a ruler or an area, or lets go of it with null. The host and
 * players who joined, on the map being played, while the session is live. Frozen or not: measuring
 * is talking, not moving.
 */
export const mark = mutation({
    args: {
        ...seat,
        sessionId: v.id('sessions'),
        mark: v.union(
            v.object({
                kind: markKindValidator,
                from: v.object({ x: v.number(), y: v.number() }),
                to: v.object({ x: v.number(), y: v.number() }),
                rise: v.optional(v.number()),
                free: v.optional(v.boolean()),
            }),
            v.null(),
        ),
    },
    handler: async (ctx, { joined, sessionId, mark }) =>
    {
        const userId = await requireUser(ctx);
        const session = await sessionOf(ctx, sessionId);
        const token = runsTable(session, userId, joined) ? null : await ownToken(ctx, sessionId, userId);
        const doc = await ctx.db
            .query('marks')
            .withIndex('by_sessionId_and_userId', (q) => q.eq('sessionId', sessionId).eq('userId', userId))
            .unique();
        const finite = mark !== null && [mark.from.x, mark.from.y, mark.to.x, mark.to.y].every(Number.isFinite);
        const atTable = runsTable(session, userId, joined) || token !== null;

        if (!mark || !finite || !atTable || session.live !== true || !session.activeScenarioId)
        {
            if (doc)
                await ctx.db.delete('marks', doc._id);

            return null;
        }

        if (!(await spend(ctx, userId, 'drag')))
            return null;

        const secret = await givesAway(ctx, sessionId, session.activeScenarioId, [mark.from, mark.to], token?._id ?? null);
        const row = {
            sessionId,
            scenarioId: session.activeScenarioId,
            userId,
            joined,
            ...mark,
            secret: secret || undefined,
            rise: mark.rise === undefined || !Number.isFinite(mark.rise) ? undefined : Math.min(9999, Math.abs(Math.round(mark.rise))),
            color: token?.color ?? gmColorOf(session),
            at: Date.now(),
        };

        if (doc)
        {
            await ctx.db.replace('marks', doc._id, row);

            return null;
        }

        const markId = await ctx.db.insert('marks', row);

        await ctx.scheduler.runAfter(markLife, internal.passing.dropMark, { markId });

        return null;
    },
});

/** Every line drawn in a session, on any map, oldest first. */
async function drawingsOf(ctx: QueryCtx, sessionId: Id<'sessions'>): Promise<Doc<'drawings'>[]>
{
    const docs = await ctx.db
        .query('drawings')
        .withIndex('by_sessionId_and_key', (q) => q.eq('sessionId', sessionId))
        .take(maxDrawings * (maxPlayers + 1));

    return docs.sort((a, b) => a._creationTime - b._creationTime);
}

/**
 * Clears what only lasts a moment at the table, when it closes or the session is deleted: pings,
 * spells and hits, which would play again once it opens, paths and rulers half drawn, the lines
 * drawn and the dice log.
 */
export async function clearPassing(ctx: MutationCtx, sessionId: Id<'sessions'>)
{
    for (const table of ['pings', 'casts', 'hits'] as const)
    {
        const doc = await ctx.db
            .query(table)
            .withIndex('by_sessionId', (q) => q.eq('sessionId', sessionId))
            .unique();

        if (doc)
            await ctx.db.delete(table, doc._id);

    }

    const drafts = await ctx.db
        .query('drafts')
        .withIndex('by_sessionId', (q) => q.eq('sessionId', sessionId))
        .take(100);

    for (const draft of drafts)
        await ctx.db.delete('drafts', draft._id);

    const marks = await ctx.db
        .query('marks')
        .withIndex('by_sessionId_and_userId', (q) => q.eq('sessionId', sessionId))
        .take(100);

    for (const mark of marks)
        await ctx.db.delete('marks', mark._id);

    for (const drawing of await drawingsOf(ctx, sessionId))
        await ctx.db.delete('drawings', drawing._id);

    await clearRolls(ctx, sessionId);
}

/**
 * The lines drawn on the map being played, for the host and the players, the drawer's own too:
 * once let go, only this shows it. Each says whether the asker may erase it.
 */
export const drawings = query({
    args: { ...seat, sessionId: v.id('sessions') },
    handler: async (ctx, { joined, sessionId }): Promise<Drawing[]> =>
    {
        const session = await memberOf(ctx, sessionId);
        const userId = await getAuthUserId(ctx);

        if (!session || !session.live)
            return [];

        const host = runsTable(session, userId, joined);

        return (await drawingsOf(ctx, sessionId))
            .filter((doc) => doc.scenarioId === session.activeScenarioId)
            .map((doc) => ({ id: doc._id, points: doc.points, color: doc.color, width: doc.width, erasable: host || sameSeat(doc, userId, joined) }));
    },
});

/**
 * Someone at the table starts a line with a key their screen made up, or sends its points so far.
 * The host and players who joined, on the map being played, while the session is live. Frozen or
 * not, like a ruler. The pen counts only for a new line: one keeps how it started.
 */
export const drawLine = mutation({
    args: {
        ...seat,
        sessionId: v.id('sessions'),
        key: v.string(),
        points: v.array(v.object({ x: v.number(), y: v.number() })),
        pen: v.object({ color: v.optional(v.string()), width: v.number() }),
    },
    handler: async (ctx, { joined, sessionId, key, points, pen }) =>
    {
        const userId = await requireUser(ctx);
        const session = await sessionOf(ctx, sessionId);
        const token = runsTable(session, userId, joined) ? null : await ownToken(ctx, sessionId, userId);
        const atTable = runsTable(session, userId, joined) || token !== null;
        const fine = key.length > 0 && key.length <= 64 && points.length > 0 && points.length <= maxDrawingPoints && points.every((point) => Number.isFinite(point.x) && Number.isFinite(point.y));

        // Refused out loud, so the drawer's screen drops the line it still shows, see drawTool.
        if (!fine || !atTable || session.live !== true || !session.activeScenarioId)
            throw new ConvexError('That line could not be drawn.');

        await limit(ctx, userId, 'drag');

        const doc = await ctx.db
            .query('drawings')
            .withIndex('by_sessionId_and_key', (q) => q.eq('sessionId', sessionId).eq('key', key))
            .unique();

        if (doc)
        {
            if (doc.userId !== userId)
                throw new ConvexError('That line could not be drawn.');

            await ctx.db.patch('drawings', doc._id, { points });

            return null;
        }

        // Past the limit the oldest go, so drawing never just stops working.
        const own = (await drawingsOf(ctx, sessionId)).filter((other) => other.userId === userId);

        for (const old of own.slice(0, Math.max(0, own.length - maxDrawings + 1)))
            await ctx.db.delete('drawings', old._id);

        const color = pen.color !== undefined && colourPattern.test(pen.color) ? pen.color : (token?.color ?? gmColorOf(session));
        const width = Number.isFinite(pen.width) ? Math.min(Math.max(pen.width, penWidths.min), penWidths.max) : penWidths.start;

        await ctx.db.insert('drawings', { sessionId, scenarioId: session.activeScenarioId, userId, joined, key, color, width, points });

        return null;
    },
});

/** Erases lines: a player only their own, the host any. */
export const eraseDrawings = mutation({
    args: { ...seat, sessionId: v.id('sessions'), drawingIds: v.array(v.id('drawings')) },
    handler: async (ctx, { joined, sessionId, drawingIds }) =>
    {
        const userId = await requireUser(ctx);
        const session = await sessionOf(ctx, sessionId);

        for (const drawingId of drawingIds.slice(0, maxDrawings * (maxPlayers + 1)))
        {
            const doc = await ctx.db.get('drawings', drawingId);

            if (doc && doc.sessionId === sessionId && (sameSeat(doc, userId, joined) || runsTable(session, userId, joined)))
                await ctx.db.delete('drawings', drawingId);
        }

        return null;
    },
});

/** Drops a ruler or area that has not changed for markLife, or looks again once it would have. */
export const dropMark = internalMutation({
    args: { markId: v.id('marks') },
    handler: async (ctx, { markId }) =>
    {
        const doc = await ctx.db.get('marks', markId);

        if (!doc)
            return null;

        const left = doc.at + markLife - Date.now();

        if (left > 0)
            await ctx.scheduler.runAfter(left, internal.passing.dropMark, { markId });
        else
            await ctx.db.delete('marks', markId);

        return null;
    },
});
