import { ConvexError, v } from 'convex/values';

import type { Sound } from '../types';

import { byName, capitalised, listName, maxSoundBytes, maxSounds, soundTypes } from '../content/limits';

import { mutation, query } from './_generated/server';
import { requireHost } from './access';
import { storedFile } from './pictures';
import { dropFile } from './usage';

/*
 * The GM's quick sounds, short files of their own kept for all their sessions, see Music in
 * PLAN.md. Uploaded like a picture, through pictures.uploadUrl, and played only in the GM's tab.
 */

/** The host's sounds, by name. */
export const list = query({
    args: {},
    handler: async (ctx): Promise<Sound[]> =>
    {
        const ownerId = await requireHost(ctx);
        const sounds = await ctx.db
            .query('sounds')
            .withIndex('by_ownerId', (q) => q.eq('ownerId', ownerId))
            .take(maxSounds);

        return sounds
            .map(({ _id, name, storageId }) => ({ id: _id, name: capitalised(name), src: storageId }))
            .sort(byName);
    },
});

/** Keeps an uploaded sound. Null for a refused file, see storedFile in pictures.ts. */
export const add = mutation({
    args: { storageId: v.id('_storage'), name: v.string() },
    handler: async (ctx, { storageId, name }) =>
    {
        const ownerId = await requireHost(ctx);
        const kept = await ctx.db
            .query('sounds')
            .withIndex('by_ownerId', (q) => q.eq('ownerId', ownerId))
            .take(maxSounds);

        // The file it leaves behind goes with the sweep, see pictures.ts.
        if (kept.length >= maxSounds)
            throw new ConvexError(`You can keep ${maxSounds} sounds. Delete one first.`);

        if (!(await storedFile(ctx, storageId, soundTypes, maxSoundBytes)))
            return null;

        return await ctx.db.insert('sounds', { ownerId, storageId, name: listName(name) || 'Sound' });
    },
});

/** Deletes one of the host's sounds and its file. */
export const remove = mutation({
    args: { soundId: v.id('sounds') },
    handler: async (ctx, { soundId }) =>
    {
        const ownerId = await requireHost(ctx);
        const sound = await ctx.db.get('sounds', soundId);

        // Already gone, from another tab, is the same as done.
        if (!sound || sound.ownerId !== ownerId)
            return null;

        await dropFile(ctx, sound.storageId);
        await ctx.db.delete('sounds', soundId);

        return null;
    },
});
