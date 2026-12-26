import { ConvexError, v } from 'convex/values';
import type { Id } from './_generated/dataModel';
import { internalMutation, type MutationCtx } from './_generated/server';

const minute = 60 * 1000;

/** Tries per window, and for a pool, how many every anonymous player may make together. */
interface Rule { max: number; window: number; pool?: number }

/**
 * How often one player may do each thing, as tries per window, well above what a table does. They
 * keep a script from eating the free plan's quota. Pings and wrong passwords have their own, see
 * pingGap in passing.ts and tryPassword in play.ts.
 */
const rates = {
    /** Joining, making characters and companions, calling summons, music links. */
    make: { max: 30, window: 10 * minute },
    /** Map, prop and player pictures, and quick sounds. */
    upload: { max: 60, window: 10 * minute, pool: 120 },
    /** Sessions put back from a file, each with all its pictures, see files.ts. */
    restore: { max: 10, window: 10 * minute },
    move: { max: 60, window: minute },
    hit: { max: 60, window: minute },
    /** Dice rolls, and rolls saved, see dice.ts. */
    roll: { max: 30, window: minute },
    /** Chat messages and handouts, see chat.ts. */
    chat: { max: 30, window: minute },
    /** Changes to the loot, each with a line in the chat, see loot.ts. */
    loot: { max: 30, window: minute },
    /** Notes saved while typing, at most one every 1.5 seconds, see useNotes.ts. */
    note: { max: 60, window: minute },
    /** A player's pictures in the chat, on top of chat: each one is stored, see chat.allowPicture. */
    picture: { max: 10, window: 10 * minute },
    /** Spell effects, each played on every screen for a few seconds, see play.cast. */
    cast: { max: 20, window: minute },
    /** Paths and rulers, sent every 150 ms while dragging, and lines every 400 ms, see view.ts. */
    drag: { max: 600, window: minute },
    /** Bugs and ideas, see feedback.ts. */
    feedback: { max: 5, window: 10 * minute, pool: 20 },
} satisfies Record<string, Rule>;

export type Rate = keyof typeof rates;

/**
 * Counts one try at something for a player, or says no once they are over its rate for the rest
 * of the window. A new anonymous sign-in is free and would start over, so the rates with a pool,
 * the two open to someone not at a table, also count every anonymous player together. One who
 * joined a table keeps only their own count, so a script filling the pool never locks them out.
 */
export async function spend(ctx: MutationCtx, userId: Id<'users'>, rate: Rate): Promise<boolean>
{
    const { max, window, pool }: Rule = rates[rate];

    if (!(await counted(ctx, userId, rate, max, window)))
        return false;

    if (pool === undefined || !(await ctx.db.get('users', userId))?.isAnonymous)
        return true;

    const atTable = await ctx.db
        .query('tokens')
        .withIndex('by_userId', (q) => q.eq('userId', userId))
        .first();

    return atTable !== null || (await counted(ctx, undefined, rate, pool, window));
}

/** One try against a count, a player's or, without a user, every anonymous player's together. */
async function counted(ctx: MutationCtx, userId: Id<'users'> | undefined, rate: Rate, max: number, window: number): Promise<boolean>
{
    const doc = await ctx.db
        .query('limits')
        .withIndex('by_userId_and_rate', (q) => q.eq('userId', userId).eq('rate', rate))
        .unique();
    const now = Date.now();
    const counting = doc !== null && doc.since > now - window;

    if (counting && doc.count >= max)
        return false;

    if (!doc)
        await ctx.db.insert('limits', { userId, rate, count: 1, since: now });
    else
        await ctx.db.patch('limits', doc._id, counting ? { count: doc.count + 1 } : { count: 1, since: now });

    return true;
}

/** Like spend, but refuses out loud. */
export async function limit(ctx: MutationCtx, userId: Id<'users'>, rate: Rate)
{
    if (!(await spend(ctx, userId, rate)))
        throw new ConvexError('Too many tries. Wait a moment and try again.');
}

/** spend for the /avatar route in http.ts, before it stores anything. */
export const spendOn = internalMutation({
    args: { userId: v.id('users'), rate: v.literal('upload') },
    handler: (ctx, { userId, rate }) => spend(ctx, userId, rate),
});
