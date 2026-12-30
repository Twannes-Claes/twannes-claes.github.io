import type { Edition, Looks, VariantCounts, VariantId, WantedVersion } from './content/variants';

/**
 * The backend module, typed without importing it, because the page loads it on demand and a
 * normal import would pull Convex into the portfolio bundle.
 */
export type Db = typeof import('./services/db');

/**
 * Toys that go on the portal without being a Skylander, like the Ghost Pirate Swords or the
 * Pirate Seas ship, sorted the way the wiki sorts them. Also what the stage shows.
 */
export type ItemKind = 'Magic Item' | 'Adventure Pack';

export interface Skylander
{
    /** Derived from the title by slug in content/variants.ts. */
    id: string;
    /** As shown, without the wiki's "(character)", see services/catalog.ts. */
    name: string;
    /**
     * The wiki page title, which can differ from the name, like "Blaster-Tron (character)". Used
     * for lookups and the id.
     */
    title: string;
    /** Thumbnail from the Skylanders wiki, empty when the wiki has none. */
    image: string;
    /** Magic, Tech, Water and so on, empty when the wiki page does not say. */
    element: string;
    /** One of the big Giants figures, from the wiki. */
    giant: boolean;
    /** Set on magic items and adventure packs, missing on Skylanders. */
    item?: ItemKind;
    /** The game the figure first appeared in. */
    game: string;
    /** Wiki page, empty when the name did not match one. */
    url: string;
    /** How many of this figure we own, at least 1, special versions included. */
    count: number;
    /** Set on the cards under Wanted, where the counts are of the versions wanted, not owned. */
    wanted?: true;
    /** The special versions among those copies, see content/variants.ts. */
    variants: VariantCounts;
    /** The special versions this figure was released in, from the wiki. */
    versions: VariantId[];
    /** A picture of each version, from the wiki. */
    looks: Looks;
    /** The official catchphrase from the wiki, like "All Fired Up!", empty when it has none. */
    catchphrase: string;
    /** A recording of the catchphrase, which only some wiki pages have, empty otherwise. */
    voice: string;
    /** Special paint jobs with wiki pages of their own, like Springtime Trigger Happy. */
    editions: Edition[];
    /**
     * Which version of the wiki lookup filled these details in, see detailsVersion in
     * services/wiki.ts. Older means useCollection.ts looks the figure up again.
     */
    detailsVersion: number;
    /** When it was added, in milliseconds. */
    addedAt: number;
}

/** What a wiki lookup knows about a figure, before it is stored. */
export type SkylanderDetails = Omit<Skylander, 'id' | 'count' | 'variants' | 'addedAt'>;

/** A figure on the wanted list, which says nothing about owning it. */
export type Wanted = Omit<Skylander, 'count' | 'variants'> & {
    /** Which versions of it, at least one. */
    wants: WantedVersion[];
};

/** One search suggestion, with a small picture for the dropdown. */
export interface CatalogEntry
{
    /** As shown, without the wiki's "(character)". */
    name: string;
    /** The wiki page title, for looking the figure up. */
    title: string;
    /** Small wiki thumbnail, empty for the few pages without one. */
    thumb: string;
    /** Empty when the wiki page does not say, like on Kaos. */
    element: string;
    giant: boolean;
    /** Set on magic items and adventure packs, see Skylander. */
    item?: ItemKind;
}
