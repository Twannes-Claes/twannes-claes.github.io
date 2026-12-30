import type { CatalogEntry, Skylander } from '../types';

import { giant, magicItem } from '../content/elements';

import { games } from './wiki';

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

/** What the cards can be sorted by, in the order of the list. */
export const sorts = {
    name: 'By name',
    newest: 'Newest first',
    copies: 'Most copies',
    game: 'By game',
};

export type Sort = keyof typeof sorts;

/** A game the wiki does not know goes last. */
const release = (item: Skylander) => (games.includes(item.game) ? games.indexOf(item.game) : games.length);

const compare: Record<Sort, (a: Skylander, b: Skylander) => number> = {
    name: () => 0,
    newest: (a, b) => b.addedAt - a.addedAt,
    copies: (a, b) => b.count - a.count,
    game: (a, b) => release(a) - release(b),
};

/** The cards with the query in their name, sorted, and by name where that says nothing. */
export function arrange(items: Skylander[], query: string, sort: Sort): Skylander[]
{
    const needle = query.trim().toLowerCase();

    return items
        .filter((item) => item.name.toLowerCase().includes(needle))
        .sort((a, b) => compare[sort](a, b) || a.name.localeCompare(b.name));
}
