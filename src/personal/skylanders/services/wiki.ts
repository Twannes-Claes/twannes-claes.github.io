import type { SkylanderDetails } from '../types';

import {
    repaintPages,
    variants,
    wikiPage,
    type Look,
    type Looks,
    type VariantId,
} from '../content/variants';

import { displayName, editionsOf, elementOf, giantCategory, itemOf } from './catalog';
import { call, lookSize, type WikiPage } from './wikiApi';
import { catchphraseOf, infoboxFiles } from './wikitext';

/* Everything the wiki knows about one figure, put together from its page. */

/** Release order, so the first category match is the game a figure debuted in. */
const games = [
    "Spyro's Adventure",
    'Giants',
    'Swap Force',
    'Trap Team',
    'SuperChargers',
    'Imaginators',
];

/** Versions the wiki marks with a category on the figure's own page. */
const categoryVersions: { id: VariantId; category: string }[] = [
    { id: 'series2', category: 'Category:Series 2 Skylanders' },
    { id: 'series3', category: 'Category:Series 3 Skylanders' },
    { id: 'lightcore', category: 'Category:LightCore Skylanders' },
];

/**
 * Which repaints of a figure exist, from whether their "Legendary X" style pages do, with the
 * picture on each page.
 */
async function repaintsOf(name: string): Promise<{ id: VariantId; thumb: string }[]>
{
    const titles = new Map(repaintPages.map(({ id, prefix }) => [`${prefix} ${name}`, id]));
    const data = (await call({
        action: 'query',
        titles: [...titles.keys()].join('|'),
        redirects: '1',
        prop: 'pageimages',
        piprop: 'thumbnail',
        pithumbsize: lookSize,
    })) as { query: { pages: Record<string, WikiPage> } };

    // A redirect lands on another title, often the figure itself, so only an exact match counts.
    return Object.values(data.query.pages)
        .filter((page) => page.missing === undefined && titles.has(page.title))
        .map((page) => ({
            id: titles.get(page.title) as VariantId,
            thumb: page.thumbnail?.source ?? '',
        }));
}

/**
 * Links for wiki file names, keyed by the name they were asked for: a picture at the size of the
 * version pictures, or a recording as it is.
 */
async function fileThumbs(files: string[]): Promise<Map<string, string>>
{
    if (files.length === 0)
        return new Map();

    const data = (await call({
        action: 'query',
        titles: files.map((file) => `File:${file}`).join('|'),
        prop: 'imageinfo',
        iiprop: 'url',
        iiurlwidth: lookSize,
    })) as {
        query: {
            normalized?: { from: string; to: string }[];
            pages: Record<
                string,
                { title: string; imageinfo?: { thumburl?: string; url?: string }[] }
            >;
        };
    };
    // The wiki answers with its own spelling of a name, spaces for underscores and a capital first.
    const spelled = new Map(data.query.normalized?.map(({ from, to }) => [to, from]));
    const thumbs = new Map<string, string>();

    for (const page of Object.values(data.query.pages))
    {
        // Recordings have no thumbnail, only their own link.
        const thumb = page.imageinfo?.[0]?.thumburl ?? page.imageinfo?.[0]?.url;

        if (thumb)
            thumbs.set((spelled.get(page.title) ?? page.title).replace(/^File:/, ''), thumb);

    }

    return thumbs;
}

/**
 * A picture of each version of a figure: the infobox tabs, with their links from fileThumbs(),
 * and the repaint pages.
 */
function looksOf(
    files: Map<Look, string>,
    thumbs: Map<string, string>,
    portrait: string,
    repaints: { id: VariantId; thumb: string }[],
): Looks
{
    const looks: Looks = {};

    for (const [look, file] of files)
    {
        const thumb = thumbs.get(file);

        if (thumb)
            looks[look] = thumb;

    }

    // Figures from a single series have one plain picture, which is the page's own.
    looks.normal ??= portrait || undefined;

    for (const { id, thumb } of repaints)
    {
        if (thumb)
            looks[id] = thumb;

    }

    // Firestore refuses fields set to undefined.
    return Object.fromEntries(Object.entries(looks).filter(([, thumb]) => thumb)) as Looks;
}

/**
 * Which version of lookup() saved a figure's details. Raised whenever the lookup finds something
 * new for figures it already knew, like more editions, so useCollection.ts looks saved figures up
 * again once.
 */
export const detailsVersion = 3;

/** Lookups made this visit, by name, so cancelling a figure and picking it again is instant. */
const lookups = new Map<string, Promise<SkylanderDetails>>();

/**
 * Looks a figure up on the wiki by its page title, see CatalogEntry. Unknown names still come
 * back, just without the extras.
 */
export function lookup(name: string): Promise<SkylanderDetails>
{
    let details = lookups.get(name);

    if (!details)
    {
        details = fetchDetails(name);
        lookups.set(name, details);
        // A failed lookup is asked again next time rather than kept.
        details.catch(() => lookups.delete(name));
    }

    return details;
}

async function fetchDetails(name: string): Promise<SkylanderDetails>
{
    const data = (await call({
        action: 'query',
        titles: name,
        prop: 'pageimages|categories|revisions',
        piprop: 'thumbnail',
        pithumbsize: lookSize,
        cllimit: '100',
        // Only the top of the page, where the infobox with the version pictures is.
        rvprop: 'content',
        rvslots: 'main',
        rvsection: '0',
        redirects: '1',
    })) as { query: { pages: Record<string, WikiPage> } };

    const page = Object.values(data.query.pages)[0];

    if (!page || page.missing !== undefined)
    {
        return {
            name: displayName(name),
            title: name,
            image: '',
            element: '',
            giant: false,
            game: '',
            url: '',
            versions: [],
            looks: {},
            catchphrase: '',
            voice: '',
            editions: [],
            detailsVersion,
        };
    }

    const categories = new Set((page.categories ?? []).map((category) => category.title));
    const image = page.thumbnail?.source ?? '';
    const wikitext = page.revisions?.[0]?.slots.main['*'] ?? '';
    const pictures = infoboxFiles(wikitext);
    const catchphrase = catchphraseOf(wikitext);
    // The version pictures and the recording in one request.
    // A lookup without the editions still adds the figure, it just offers none.
    const [repaints, links, editions] = await Promise.all([
        repaintsOf(page.title),
        fileThumbs([...pictures.values(), catchphrase.file].filter(Boolean)),
        editionsOf(page.title).catch(() => []),
    ]);
    const looks = looksOf(pictures, links, image, repaints);
    const item = itemOf(categories);
    const found = new Set([
        ...categoryVersions
            .filter(({ category }) => categories.has(category))
            .map(({ id }) => id),
        ...repaints.map(({ id }) => id),
    ]);

    return {
        name: displayName(page.title),
        title: page.title,
        image,
        element: elementOf(categories),
        giant: categories.has(giantCategory),
        // Left off Skylanders, because Firestore refuses fields set to undefined.
        ...(item && { item }),
        // Every figure is in the plain game category, only some also in the "Characters" one.
        game:
            games.find(
                (game) =>
                    categories.has(`Category:Skylanders: ${game}`) ||
                    categories.has(`Category:Skylanders: ${game} Characters`),
            ) ?? '',
        url: wikiPage(page.title),
        // In the order of content/variants.ts, so the dialog lists them the same way every time.
        versions: variants.map(({ id }) => id).filter((id) => found.has(id)),
        looks,
        catchphrase: catchphrase.line,
        voice: links.get(catchphrase.file) ?? '',
        editions,
        detailsVersion,
    };
}
