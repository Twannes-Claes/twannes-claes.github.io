import type { CatalogEntry } from '../types';

import { giant, magicItem } from '../content/elements';

/** Short enough that "fi" still means a name, long enough that "fir" can mean Fire. */
const minTagQuery = 3;

/**
 * Whether the query is the start of the figure's element or of Giants, or for an item of "Items",
 * "Magic Item" or "Adventure Pack".
 */
function matchesTag(entry: CatalogEntry, needle: string): boolean
{
    const tags = [
        entry.element,
        entry.giant ? giant.name : '',
        entry.item ?? '',
        entry.item ? magicItem.name : '',
    ];

    return tags.some((tag) => tag && tag.toLowerCase().startsWith(needle));
}

/**
 * Names starting with the query first, then names containing it anywhere, then figures whose
 * element or Giants tag starts with it, so "fire" or "giants" lists those. An empty query shows
 * the whole catalog, so the list can be browsed without knowing a name. `named` counts the name
 * matches at the front.
 */
export function matchCatalog(catalog: CatalogEntry[], query: string): { results: CatalogEntry[]; named: number }
{
    const needle = query.trim().toLowerCase();

    if (!needle)
        return { results: catalog, named: 0 };

    const starts: CatalogEntry[] = [];
    const contains: CatalogEntry[] = [];
    const tagged: CatalogEntry[] = [];

    for (const entry of catalog)
    {
        const index = entry.name.toLowerCase().indexOf(needle);

        if (index === 0)
            starts.push(entry);
        else if (index > 0)
            contains.push(entry);
        else if (needle.length >= minTagQuery && matchesTag(entry, needle))
            tagged.push(entry);
    }

    return { results: [...starts, ...contains, ...tagged], named: starts.length + contains.length };
}
