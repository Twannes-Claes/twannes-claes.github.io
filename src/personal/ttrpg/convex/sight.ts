import type { Scenario } from '../types';
import { isConcealed } from '../content/conditions';
import { inSight } from '../map/visibility';

import type { Doc, Id } from './_generated/dataModel';
import type { MutationCtx, QueryCtx } from './_generated/server';

/**
 * The most tokens read of a session: its monsters, a full table, and the players of other evenings
 * who are away. ponytail: a game continued with ever new groups would pass it one day; let the GM
 * delete players who are away if that happens.
 */
const maxTokens = 400;

/** Every token of a session, also of players who are away. */
export function tokensOf(ctx: QueryCtx, sessionId: Id<'sessions'>)
{
    return ctx.db
        .query('tokens')
        .withIndex('by_sessionId_and_userId', (q) => q.eq('sessionId', sessionId))
        .take(maxTokens);
}

/**
 * The tokens on one map of a session, so a move re-reads only the map being played. Not the
 * monsters on its tray or the players who are away, which are off the map for sight, turns and
 * everyone's screens alike.
 */
export async function tokensOn(ctx: QueryCtx, sessionId: Id<'sessions'>, scenarioId: string)
{
    const here = await ctx.db
        .query('tokens')
        .withIndex('by_sessionId_and_scenarioId', (q) => q.eq('sessionId', sessionId).eq('scenarioId', scenarioId))
        .take(maxTokens);

    return here.filter((token) => token.tray !== true && token.away !== true);
}

/**
 * Whether a player gets a token: their own and their summons always, and of the rest what is not
 * concealed and, for a monster, in sight. viewer is the player's own token, or null for what
 * every player sees, as the Player view shows. The one rule for all a phone hears of a token.
 */
export function shownTo(token: Doc<'tokens'>, viewer: Id<'tokens'> | null): boolean
{
    if (viewer !== null && (token._id === viewer || token.summonOf === viewer))
        return true;

    return !isConcealed(token) && (token.kind === 'player' || token.inSight === true);
}

/**
 * Marks which monsters on a scenario a player can see right now, so the players' tokens query
 * leaves out the rest without reading the map, see play.ts. Run by every write that changes
 * sight: a move, a join, a respawn, a new monster, a removed player, a door, wall or fog of war
 * switch saved. With the fog of war off every monster on the map counts as seen; the GM's
 * hidden ones still stay off the players' screens, see shownTo.
 * ponytail: it judges from where tokens end up. A monster glimpsed only halfway along a walk is
 * not sent; check points along the path if that ever matters at the table. One walking out of
 * sight stays seen until its walk ends, see leavingUntil.
 *
 * It also notes on the session whether the map being played has a spawn point, for the same reason.
 */
export async function refreshSight(ctx: MutationCtx, sessionId: Id<'sessions'>, scenario: Scenario)
{
    const session = await ctx.db.get('sessions', sessionId);

    if (session?.activeScenarioId === scenario.id && (session.mapOnly === true) !== (scenario.noSpawn === true))
        await ctx.db.patch('sessions', sessionId, { mapOnly: scenario.noSpawn });

    const here = await tokensOn(ctx, sessionId, scenario.id);
    const eyes = here.filter((token) => token.kind === 'player');

    for (const token of here)
    {
        if (token.kind !== 'npc')
            continue;

        const seen = scenario.fogOff === true || eyes.some((eye) => inSight(scenario.walls, eye, token)) || (token.leavingUntil ?? 0) > Date.now();

        if (seen !== (token.inSight === true))
            await ctx.db.patch('tokens', token._id, { inSight: seen });

    }
}
