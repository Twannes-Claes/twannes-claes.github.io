import type { Id } from './_generated/dataModel';
import type { MutationCtx, QueryCtx } from './_generated/server';

/*
 * The running total of stored bytes behind the storage meter, so it never reads every file. It
 * counts the files something keeps: a prop, a map picture, a token picture or a sound. An upload on its
 * way, or one refused, is not counted, and is deleted with ctx.storage.delete as it is. A kept
 * file is deleted with dropFile, so the total stays true.
 */

/** Every kept file's bytes together. */
export async function totalBytes(ctx: QueryCtx): Promise<number>
{
    return (await ctx.db.query('usage').first())?.bytes ?? 0;
}

/** Adds bytes to the total, or takes them off when negative, see storedFile in pictures.ts. */
export async function count(ctx: MutationCtx, bytes: number)
{
    const row = await ctx.db.query('usage').first();

    if (row)
        await ctx.db.patch('usage', row._id, { bytes: Math.max(0, row.bytes + bytes) });
    else
        await ctx.db.insert('usage', { bytes: Math.max(0, bytes) });

}

/** Deletes a kept file and takes its bytes off the total. */
export async function dropFile(ctx: MutationCtx, storageId: Id<'_storage'>)
{
    const file = await ctx.db.system.get('_storage', storageId);

    if (!file)
        return;

    await ctx.storage.delete(storageId);
    await count(ctx, -file.size);
}

/**
 * Whether a stored file already belongs to a prop, a map, a token, a preset, a handout or a sound. A storage id is part
 * of the file's public address, so without this a host could register someone else's file as their
 * own and then delete it.
 */
export async function claimed(ctx: QueryCtx, storageId: Id<'_storage'>): Promise<boolean>
{
    const prop = await ctx.db
        .query('pictures')
        .withIndex('by_storageId', (q) => q.eq('storageId', storageId))
        .first();
    const map = await ctx.db
        .query('mapPictures')
        .withIndex('by_storageId', (q) => q.eq('storageId', storageId))
        .first();
    const avatar = await ctx.db
        .query('tokens')
        .withIndex('by_avatarId', (q) => q.eq('avatarId', storageId))
        .first();
    const preset = await ctx.db
        .query('presets')
        .withIndex('by_avatarId', (q) => q.eq('avatarId', storageId))
        .first();
    const character = await ctx.db
        .query('characters')
        .withIndex('by_avatarId', (q) => q.eq('avatarId', storageId))
        .first();
    const companion = await ctx.db
        .query('companions')
        .withIndex('by_avatarId', (q) => q.eq('avatarId', storageId))
        .first();
    const handout = await ctx.db
        .query('messages')
        .withIndex('by_storageId', (q) => q.eq('storageId', storageId))
        .first();
    const sound = await ctx.db
        .query('sounds')
        .withIndex('by_storageId', (q) => q.eq('storageId', storageId))
        .first();

    return prop !== null || map !== null || avatar !== null || preset !== null || character !== null || companion !== null || handout !== null || sound !== null;
}

/**
 * dropFile for a picture that copies of a map or a monster share, see copyMaps in copies.ts. Called
 * once the caller's own row is gone, so the last one to go deletes the file.
 */
export async function dropShared(ctx: MutationCtx, storageId: Id<'_storage'>)
{
    if (!(await claimed(ctx, storageId)))
        await dropFile(ctx, storageId);

}
