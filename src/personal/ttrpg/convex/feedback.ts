import { ConvexError, v } from 'convex/values';

import { capitalised } from '../content/limits';

import { mutation, query } from './_generated/server';
import { requireOwner, requireUser } from './access';
import { limit } from './limits';
import { whereValidator } from './schema';

/** A few lines, enough for a bug's steps, not a dump. */
const maxText = 1000;
/** An address or a token name, far longer than either ever is. */
const maxWhere = 300;

/** Anyone signed in, a player too, sends a bug or an idea to the owner. */
export const send = mutation({
    args: { kind: v.union(v.literal('bug'), v.literal('idea')), text: v.string(), context: whereValidator },
    handler: async (ctx, { kind, text, context }) =>
    {
        const userId = await requireUser(ctx);
        const trimmed = text.trim();

        if (!trimmed || trimmed.length > maxText)
            throw new ConvexError(`Write a note of up to ${maxText} letters.`);

        if (context.page.length > maxWhere || (context.as?.length ?? 0) > maxWhere)
            throw new ConvexError('That note could not be sent.');

        await limit(ctx, userId, 'feedback');
        await ctx.db.insert('feedback', { userId, kind, text: trimmed, context, done: false });

        return null;
    },
});

/** For the owner: the latest notes, newest first, each with its sender's name. */
export const list = query({
    args: {},
    handler: async (ctx) =>
    {
        await requireOwner(ctx);

        const notes = await ctx.db.query('feedback').order('desc').take(100);

        return Promise.all(
            notes.map(async (note) =>
            {
                const user = await ctx.db.get('users', note.userId);

                return { ...note, who: capitalised(user?.name ?? (user?.isAnonymous ? 'A player' : 'Unknown')) };
            }),
        );
    },
});

export const markDone = mutation({
    args: { feedbackId: v.id('feedback'), done: v.boolean() },
    handler: async (ctx, { feedbackId, done }) =>
    {
        await requireOwner(ctx);

        if (await ctx.db.get('feedback', feedbackId))
            await ctx.db.patch('feedback', feedbackId, { done });

        return null;
    },
});

export const remove = mutation({
    args: { feedbackId: v.id('feedback') },
    handler: async (ctx, { feedbackId }) =>
    {
        await requireOwner(ctx);

        if (await ctx.db.get('feedback', feedbackId))
            await ctx.db.delete('feedback', feedbackId);

        return null;
    },
});
