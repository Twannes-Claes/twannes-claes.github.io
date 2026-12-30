import { authTables } from '@convex-dev/auth/server';
import { defineSchema, defineTable } from 'convex/server';
import { v } from 'convex/values';

/**
 * What a wiki lookup fills in, see SkylanderDetails in types.ts. The ids of versions are plain
 * strings here, so a new one in content/variants.ts needs no deploy.
 */
export const detailsValidator = v.object({
    name: v.string(),
    title: v.string(),
    image: v.string(),
    element: v.string(),
    giant: v.boolean(),
    item: v.optional(v.union(v.literal('Magic Item'), v.literal('Adventure Pack'))),
    game: v.string(),
    url: v.string(),
    versions: v.array(v.string()),
    looks: v.record(v.string(), v.string()),
    catchphrase: v.string(),
    voice: v.string(),
    editions: v.array(v.object({ id: v.string(), name: v.string(), title: v.string(), image: v.string() })),
    detailsVersion: v.number(),
});

export default defineSchema({
    ...authTables,
    skylanders: defineTable(detailsValidator.extend({
        /** The id the page knows a figure by, from slug in content/variants.ts. */
        slug: v.string(),
        count: v.number(),
        variants: v.record(v.string(), v.number()),
        /** In milliseconds. Not _creationTime, which says when a moved figure was imported. */
        addedAt: v.number(),
    }))
        .index('by_slug', ['slug'])
        .index('by_name', ['name']),
    /** Apart from the figures owned, so nothing that counts those has to skip these. */
    wanted: defineTable(detailsValidator.extend({
        slug: v.string(),
        addedAt: v.number(),
        /** The versions wanted, with "normal" for the plain one. Never empty. */
        wants: v.array(v.string()),
    }))
        .index('by_slug', ['slug'])
        .index('by_name', ['name']),
});
