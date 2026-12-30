import { v } from 'convex/values';

import { plainCount, slug } from '../content/variants';

import { mutation, query, type MutationCtx, type QueryCtx } from './_generated/server';
import { requireSignedIn } from './auth';
import { detailsValidator } from './schema';

function find(ctx: QueryCtx, id: string)
{
    return ctx.db.query('skylanders').withIndex('by_slug', (q) => q.eq('slug', id)).unique();
}

/** For a change to a figure someone else may just have removed. */
async function findOrThrow(ctx: QueryCtx, id: string)
{
    const figure = await find(ctx, id);

    if (!figure)
        throw new Error(`No figure ${id}`);

    return figure;
}

function findWanted(ctx: QueryCtx, id: string)
{
    return ctx.db.query('wanted').withIndex('by_slug', (q) => q.eq('slug', id)).unique();
}

/** Takes one version off the wanted list, and the figure with its last one. */
async function dropWanted(ctx: MutationCtx, id: string, version = 'normal')
{
    const wanted = await findWanted(ctx, id);

    if (!wanted)
        return;

    const wants = wanted.wants.filter((other) => other !== version);

    if (wants.length > 0)
        await ctx.db.patch('wanted', wanted._id, { wants });
    else
        await ctx.db.delete('wanted', wanted._id);

}

/** The whole collection, by name. Never more than the toys that exist, so it needs no pages. */
export const list = query({
    args: {},
    handler: async (ctx) =>
    {
        await requireSignedIn(ctx);

        const figures = await ctx.db.query('skylanders').withIndex('by_name').collect();

        return figures.map((figure) => ({ ...figure, id: figure.slug }));
    },
});

/**
 * Adds a figure, or counts one more when it is already there. A mutation is a transaction, so two
 * people adding the same figure at once both get counted. Answers how many there are now.
 */
export const add = mutation({
    args: { item: detailsValidator, variant: v.optional(v.string()) },
    handler: async (ctx, { item, variant }): Promise<number> =>
    {
        await requireSignedIn(ctx);

        // From the wiki title rather than the shown name, which drops "(character)".
        const id = slug(item.title);
        const existing = await find(ctx, id);
        const count = (existing?.count ?? 0) + 1;
        const variants = { ...existing?.variants };

        if (variant)
            variants[variant] = (variants[variant] ?? 0) + 1;

        if (existing)
            await ctx.db.patch('skylanders', existing._id, { count, variants });
        else
            await ctx.db.insert('skylanders', { ...item, slug: id, count, variants, addedAt: Date.now() });

        await dropWanted(ctx, id, variant);

        return count;
    },
});

/**
 * Adds or takes away copies, plain ones or of one special version. The total moves along with a
 * variant, because plain copies are the total minus the variants.
 */
export const changeCount = mutation({
    args: { id: v.string(), delta: v.number(), variant: v.optional(v.string()) },
    handler: async (ctx, { id, delta, variant }): Promise<null> =>
    {
        await requireSignedIn(ctx);

        const figure = await findOrThrow(ctx, id);
        const count = figure.count + delta;
        const variants = { ...figure.variants };

        if (variant)
            variants[variant] = (variants[variant] ?? 0) + delta;

        // Two people can take away the same last copy at once. The second one changes nothing.
        const tooFew = count < 1 || plainCount(count, variants) < 0 || (variant !== undefined && variants[variant] < 0);

        if (delta > 0 || !tooFew)
            await ctx.db.patch('skylanders', figure._id, { count, variants });

        if (delta > 0)
            await dropWanted(ctx, id, variant);

        return null;
    },
});

/** Fills in what a newer wiki lookup found. */
export const updateDetails = mutation({
    args: { id: v.string(), details: detailsValidator.partial() },
    handler: async (ctx, { id, details }): Promise<null> =>
    {
        await requireSignedIn(ctx);
        await ctx.db.patch('skylanders', (await findOrThrow(ctx, id))._id, details);

        return null;
    },
});

export const remove = mutation({
    args: { id: v.string() },
    handler: async (ctx, { id }): Promise<null> =>
    {
        await requireSignedIn(ctx);

        const figure = await find(ctx, id);

        if (figure)
            await ctx.db.delete('skylanders', figure._id);

        return null;
    },
});

/** The wanted figures, by name. One can be owned as well, for wanting another copy. */
export const wanted = query({
    args: {},
    handler: async (ctx) =>
    {
        await requireSignedIn(ctx);

        const figures = await ctx.db.query('wanted').withIndex('by_name').collect();

        return figures.map((figure) => ({ ...figure, id: figure.slug }));
    },
});

export const want = mutation({
    args: { item: detailsValidator, version: v.string() },
    handler: async (ctx, { item, version }): Promise<null> =>
    {
        await requireSignedIn(ctx);

        const id = slug(item.title);
        const wanted = await findWanted(ctx, id);

        if (!wanted)
            await ctx.db.insert('wanted', { ...item, slug: id, addedAt: Date.now(), wants: [version] });
        else if (!wanted.wants.includes(version))
            await ctx.db.patch('wanted', wanted._id, { wants: [...wanted.wants, version] });

        return null;
    },
});

export const unwant = mutation({
    args: { id: v.string(), version: v.string() },
    handler: async (ctx, { id, version }): Promise<null> =>
    {
        await requireSignedIn(ctx);
        await dropWanted(ctx, id, version);

        return null;
    },
});
