import { ConvexError } from 'convex/values';

import type { Scenario } from '../types';
import { restedOn } from '../map/health';

import type { Doc, Id } from './_generated/dataModel';
import type { MutationCtx, QueryCtx } from './_generated/server';
import { standing } from './hitLog';
import { maxMonsters } from './play';
import { tokensOf } from './sight';
import { scenarioOf } from './table';

/*
 * Copying maps from one session into another, for Start and for Add maps, see Played sessions in
 * PLAN.md. The caller checks that both sessions are the GM's own.
 *
 * A copy is made whole in the mutation that asks for it, so a failure leaves nothing behind. It
 * reads and writes each map once, less than one autosave of the same session reads, so a session
 * that saves can be copied too.
 */

/** The map pictures a session keeps, see freeMaps in sessions.ts. */
export function mapPicturesOf(ctx: QueryCtx, sessionId: Id<'sessions'>)
{
    return ctx.db
        .query('mapPictures')
        .withIndex('by_sessionId', (q) => q.eq('sessionId', sessionId))
        .take(1000);
}

/**
 * Copies maps with their monsters into another session, by the id each had. What players left on
 * them stays behind: no players, blood, explored fog or drawings, and a monster from a game comes
 * rested. The pictures are shared, see dropShared in usage.ts. The caller adds the copies to the
 * session's order.
 */
export async function copyMaps(ctx: MutationCtx, from: Doc<'sessions'>, to: Id<'sessions'>, scenarioIds: string[]): Promise<Map<string, Scenario>>
{
    const copies = new Map<string, Scenario>();

    for (const id of new Set(scenarioIds))
    {
        const scenario = await scenarioOf(ctx, from._id, id);

        // Notes get their own ids too, as a game remembers which were read by id.
        if (scenario)
            copies.set(id, { ...scenario, id: crypto.randomUUID(), notes: scenario.notes?.map((note) => ({ ...note, id: crypto.randomUUID() })) });

    }

    for (const scenario of copies.values())
        await ctx.db.insert('scenarios', { sessionId: to, scenario });

    const monsters = (await tokensOf(ctx, from._id)).filter((token) => token.kind === 'npc');

    for (const monster of monsters)
    {
        const copy = copies.get(monster.scenarioId);

        if (!copy)
            continue;

        const rested = from.played === true ? restedOn(monster) : null;

        await ctx.db.insert('tokens', { ...standing(monster), ...rested, sessionId: to, scenarioId: copy.id, inSight: undefined, leavingUntil: undefined });
    }

    if ((await tokensOf(ctx, to)).filter((token) => token.kind === 'npc').length > maxMonsters)
        throw new ConvexError(`A session holds at most ${maxMonsters} monsters.`);

    const shown = new Set([...copies.values()].map((scenario) => scenario.background));
    const kept = new Set((await mapPicturesOf(ctx, to)).map((picture) => picture.storageId));

    for (const { storageId } of await mapPicturesOf(ctx, from._id))
    {
        if (shown.has(storageId) && !kept.has(storageId))
            await ctx.db.insert('mapPictures', { sessionId: to, storageId });

        kept.add(storageId);
    }

    return copies;
}
