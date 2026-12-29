import type { CatalogEntry, ItemKind } from '../types';

import { elements } from '../content/elements';
import { editionId, repaintPages, type Edition } from '../content/variants';

import { call, lookSize, type WikiPage } from './wikiApi';

/*
 * Every figure and item on the wiki, for the search, and what each page's categories say about it.
 */

/** The repaints that also sit in Category:Skylanders, and so would show up in the search. */
const repaintCategories = ['Category:Dark Edition Skylanders', "Category:Eon's Elite"];

/** Titles of every page in a category, for the version lists below. */
async function members(category: string): Promise<string[]>
{
    const data = (await call({
        action: 'query',
        list: 'categorymembers',
        cmtitle: category,
        cmnamespace: '0',
        cmlimit: '500',
    })) as { query: { categorymembers: { title: string }[] } };

    return data.query.categorymembers.map((page) => page.title);
}

/**
 * What marks a page as an actual figure: an element, or being a Sensei, since Kaos (Sensei) has no
 * element category. Category:Skylanders also holds topic pages like "Trap Team" or "Minis", and
 * TV-only characters, which have neither.
 */
const figureCategories = [
    ...elements.map(({ name }) => `Category:${name} Skylanders`),
    'Category:Male Senseis',
    'Category:Female Senseis',
];

/**
 * Characters that never came out as a figure, so they are no use in a collection: the mobile
 * game Lost Islands' own characters like Birthday Bash, the digital-only ones from the Trap Team
 * tablet, pre-made Imaginators, TV-only characters, and scrapped or unreleased ones.
 */
const notFigureCategories = [
    'Category:Lost Islands Exclusive Skylanders',
    'Category:Tablet Exclusives',
    'Category:Instant Skylanders',
    'Category:Imaginators',
    'Category:TV Exclusive Characters',
    'Category:Non-Playable Characters',
    'Category:Scrapped Content',
];

/** The eight Giants and their repaints, plus a couple of pages that are not figures. */
export const giantCategory = 'Category:Giants';

/**
 * Special paint jobs of a figure, like Legendary Stealth Elf or Springtime Trigger Happy. The wiki
 * gives each a page of its own, but here they are versions of the figure, see content/variants.ts.
 */
const altDecoCategory = 'Category:Alt Deco Skylanders';

/**
 * A figure's SuperChargers release, like Double Dare Trigger Happy. A figure of its own on the
 * wiki, but collected as a version of the original here, the same as a paint job.
 */
const reissueCategory = 'Category:SuperCharger Versions of Previous Skylanders';

/**
 * Toys that are not Skylanders but go on the portal all the same: magic items like the Ghost
 * Pirate Swords or the Dragonfire Cannon, and adventure packs like Pirate Seas. They are not in
 * Category:Skylanders, so they are fetched from these on their own.
 */
const itemCategories: { category: string; kind: ItemKind }[] = [
    { category: 'Category:Magic Items', kind: 'Magic Item' },
    { category: 'Category:Adventure Packs', kind: 'Adventure Pack' },
];

/** Pages in those categories about the toys in general rather than one toy. */
const notItems = new Set([
    'Magic Item',
    'Sidekicks',
    'Trophies',
    'Trap',
    'Instant Vehicles',
    'Expansion Packs',
]);

export function itemOf(categories: Set<string>): ItemKind | undefined
{
    return itemCategories.find(({ category }) => categories.has(category))?.kind;
}

export function elementOf(categories: Set<string>): string
{
    return elements.find(({ name }) => categories.has(`Category:${name} Skylanders`))?.name ?? '';
}

interface CatalogPage
{
    title: string;
    thumb: string;
    categories: Set<string>;
    /** An actual figure, see figureCategories. */
    figure: boolean;
    /** Never came out as a figure, see notFigureCategories. */
    unreleased: boolean;
    /**
     * For a paint job or a SuperChargers release of another figure, the original figure's name,
     * empty for everything else. Found through the longest figure name the title ends with, and
     * followed down, so Dark Super Shot Stealth Elf comes back to Stealth Elf through Super Shot
     * Stealth Elf.
     */
    base: string;
    /** Set on magic items and adventure packs, see itemCategories. */
    item?: ItemKind;
}

let catalogPages: Promise<CatalogPage[]> | undefined;

/** The categories fetchPages() asks about. */
const catalogCategories = [
    ...figureCategories,
    ...notFigureCategories,
    giantCategory,
    altDecoCategory,
    reissueCategory,
    // Not needed in the figure request, but listed so a copy saved before items were fetched
    // is thrown away.
    ...itemCategories.map(({ category }) => category),
];

const cacheKey = 'skylanders-catalog';

/**
 * The pages as the last visit fetched them. Stored with the categories they were sorted by, so a
 * change to the lists above throws an old copy away instead of using it.
 */
interface CachedCatalog
{
    categories: string[];
    pages: (Omit<CatalogPage, 'categories'> & { categories: string[] })[];
}

/** The last visit's pages, or nothing when there are none or storage is blocked. */
function readCache(): CatalogPage[] | undefined
{
    try
    {
        const cached = JSON.parse(localStorage.getItem(cacheKey) ?? 'null') as CachedCatalog | null;

        if (cached?.categories.join('|') !== catalogCategories.join('|'))
            return undefined;

        return cached.pages.map((page) => ({ ...page, categories: new Set(page.categories) }));
    }
    catch
    {
        // Storage blocked or the copy unreadable, the wiki is asked instead.
        return undefined;
    }
}

function writeCache(pages: CatalogPage[])
{
    const cached: CachedCatalog = {
        categories: catalogCategories,
        pages: pages.map((page) => ({ ...page, categories: [...page.categories] })),
    };

    try
    {
        localStorage.setItem(cacheKey, JSON.stringify(cached));
    }
    catch
    {
        // Storage blocked or full, the next visit just waits for the wiki again.
    }
}

/** The magic items or adventure packs, with a small picture each. */
async function itemPages({ category, kind }: (typeof itemCategories)[number]): Promise<CatalogPage[]>
{
    const data = (await call({
        action: 'query',
        generator: 'categorymembers',
        gcmtitle: category,
        gcmnamespace: '0',
        gcmlimit: '500',
        prop: 'pageimages',
        piprop: 'thumbnail',
        pithumbsize: '96',
    })) as { query?: { pages: Record<string, WikiPage> } };

    return Object.values(data.query?.pages ?? {})
        .filter((page) => !notItems.has(page.title))
        .map((page) => ({
            title: page.title,
            thumb: page.thumbnail?.source ?? '',
            categories: new Set([category]),
            figure: false,
            unreleased: false,
            base: '',
            item: kind,
        }));
}

/**
 * Every page in Category:Skylanders, straight from the wiki, then the magic items and adventure
 * packs. The category holds a few hundred pages, which a single request covers. Dark and Eon's
 * Elite repaints are found through their own categories as well, since not all of them are marked
 * Alt Deco.
 */
async function downloadPages(): Promise<CatalogPage[]>
{
    const [figures, ...items] = await Promise.all([downloadFigures(), ...itemCategories.map(itemPages)]);
    const titles = new Set(figures.map((page) => page.title));

    // A page in both is left a figure.
    return [...figures, ...items.flat().filter((page) => !titles.has(page.title))];
}

function downloadFigures(): Promise<CatalogPage[]>
{
    return Promise.all([
        call({
            action: 'query',
            generator: 'categorymembers',
            gcmtitle: 'Category:Skylanders',
            gcmnamespace: '0',
            gcmlimit: '500',
            prop: 'pageimages|categories',
            piprop: 'thumbnail',
            pithumbsize: '96',
            // Only asks about the categories used here, so each page lists at most a few.
            clcategories: catalogCategories.join('|'),
            cllimit: '500',
        }) as Promise<{ query: { pages: Record<string, WikiPage> } }>,
        ...repaintCategories.map(members),
    ]).then(([data, ...repaints]) =>
    {
        const repainted = new Set(repaints.flat());
        const pages = Object.values(data.query.pages).map((page) =>
        {
            const categories = new Set(page.categories?.map(({ title }) => title));

            return {
                title: page.title,
                thumb: page.thumbnail?.source ?? '',
                categories,
                // Giants alone does not make a figure, it also holds pages like "Giant Chest".
                figure: figureCategories.some((category) => categories.has(category)),
                unreleased: notFigureCategories.some((category) => categories.has(category)),
                repaint:
                    categories.has(altDecoCategory) ||
                    categories.has(reissueCategory) ||
                    repainted.has(page.title),
            };
        });
        const figures = pages.filter((page) => page.figure).map((page) => page.title);
        // Each version's direct original, before following it down.
        const parents = new Map(
            pages
                .filter((page) => page.repaint)
                .map((page) => [
                    page.title,
                    figures
                        .filter((name) => name !== page.title && page.title.endsWith(` ${name}`))
                        .sort((a, b) => b.length - a.length)[0] ?? '',
                ]),
        );
        const original = (title: string): string =>
        {
            const parent = parents.get(title);

            return parent ? original(parent) : title;
        };

        return pages.map(({ repaint, ...page }) => ({
            ...page,
            base: repaint && parents.get(page.title) ? original(page.title) : '',
        }));
    });
}

/**
 * The catalog pages, shared by the search and the lookups. The last visit's copy is used straight
 * away, so the search opens without waiting for the wiki, and a fresh copy is saved behind it for
 * next time. The wiki changes rarely, so one visit behind is close enough.
 */
function fetchPages(): Promise<CatalogPage[]>
{
    if (catalogPages)
        return catalogPages;

    const download = downloadPages();
    const cached = readCache();

    // A failure is reported through catalogPages when there is no copy, and harmless when there is.
    download.then(writeCache).catch(() => undefined);
    catalogPages = cached ? Promise.resolve(cached) : download;

    // A failed request is asked again next time rather than kept.
    catalogPages.catch(() =>
    {
        catalogPages = undefined;
    });

    return catalogPages;
}

/**
 * A figure's name as shown, without the "(character)" the wiki adds to tell it apart from a page
 * of the same name, like Blaster-Tron (character). The page title stays in `title`, for lookups.
 */
export function displayName(title: string): string
{
    return title.replace(/\s*\(character\)$/i, '');
}

/**
 * Every figure and item with a small thumbnail, for the search dropdown. Paint jobs of another
 * figure are left out, since they are picked as a version of that figure when adding it.
 */
export async function fetchCatalog(): Promise<CatalogEntry[]>
{
    const pages = await fetchPages();

    return pages
        .filter((page) => page.item || (page.figure && !page.unreleased && !page.base))
        .map((page) => ({
            name: displayName(page.title),
            title: page.title,
            thumb: page.thumb,
            element: elementOf(page.categories),
            giant: page.categories.has(giantCategory),
            item: page.item,
        }))
        .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * A figure's special paint jobs, like Springtime and Power Blue for Trigger Happy, with the
 * picture from their page at the size of the other version pictures. Legendary, Dark and Eon's
 * Elite are left to the variants, which cover them for every figure.
 */
export async function editionsOf(name: string): Promise<Edition[]>
{
    const pages = await fetchPages();
    const variantPrefixes = new Set(repaintPages.map(({ prefix }) => prefix));

    return pages
        .filter((page) => page.base === name && !page.unreleased)
        .map((page) => ({ page, prefix: page.title.slice(0, -name.length - 1) }))
        .filter(({ prefix }) => !variantPrefixes.has(prefix))
        .map(({ page, prefix }) => ({
            id: editionId(prefix),
            name: prefix,
            title: page.title,
            image: page.thumb.replace(/scale-to-width-down\/\d+/, `scale-to-width-down/${lookSize}`),
        }))
        .sort((a, b) => a.name.localeCompare(b.name));
}
