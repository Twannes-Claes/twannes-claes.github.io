import type { Skylander, SkylanderDetails, Wanted } from '../types';

import { slug, type VariantCounts, type VersionId, type WantedVersion } from '../content/variants';

import { lookup } from './wiki';

/*
 * A stand-in for services/db.ts with ?demo in the URL, see pages/Skylanders.tsx, so the page can
 * be shown to people without the password or the real collection. It keeps a sample collection in
 * memory and never touches Convex. Reloading starts over from the samples.
 */

/**
 * A mix of elements, games and name lengths, with duplicates for the blue coin, a few special
 * versions for the variant tags and frame, and two items.
 */
const samples: [name: string, count: number, variants: VariantCounts][] = [
    ['Spyro', 2, { dark: 1 }],
    ['Chop Chop', 1, {}],
    ['Dino-Rang', 3, { eonsElite: 1 }],
    ['Trigger Happy', 3, { series2: 1, 'edition-springtime': 1 }],
    ['Stealth Elf', 1, { legendary: 1 }],
    ['Eruptor', 3, { series2: 1, lightcore: 1 }],
    ['Gill Grunt', 1, {}],
    ['Hex', 1, {}],
    ['Tree Rex', 1, {}],
    ['Jet-Vac', 1, {}],
    ['Knight Light', 1, {}],
    // A magic item and an adventure pack, for the items shelf and coin.
    ['Ghost Pirate Swords', 1, {}],
    ['Pirate Seas', 1, {}],
];

/** One we have, for wanting another copy, and two we do not. */
const wantedSamples: [name: string, wants: WantedVersion[]][] = [
    ['Hex', ['lightcore']],
    ['Zap', ['normal']],
    ['Ignitor', ['series2', 'legendary']],
];

const items = new Map<string, Skylander>();
const wanted = new Map<string, Wanted>();
const listeners = new Set<(items: Skylander[]) => void>();
const wantedListeners = new Set<(wanted: Wanted[]) => void>();
const watchers = new Set<(signedIn: boolean) => void>();
let signedIn = true;
let seeded: Promise<void> | undefined;

function sorted<T extends { name: string }>(figures: Map<string, T>): T[]
{
    return [...figures.values()].sort((a, b) => a.name.localeCompare(b.name));
}

function publish()
{
    const list = sorted(items);
    const wantedList = sorted(wanted);

    for (const listener of listeners)
        listener(list);

    for (const listener of wantedListeners)
        listener(wantedList);

}

/** Fills in the samples with real wiki pictures and details, once. */
function seed(): Promise<void>
{
    seeded ??= Promise.all([
        ...samples.map(async ([name, count, variants], index) =>
        {
            const details = await lookup(name);
            const id = slug(details.title);

            items.set(id, { ...details, id, count, variants, addedAt: index });
        }),
        ...wantedSamples.map(async ([name, wants], index) =>
        {
            const details = await lookup(name);
            const id = slug(details.title);

            wanted.set(id, { ...details, id, addedAt: index, wants });
        }),
    ]).then(publish);

    return seeded;
}

function setSignedIn(value: boolean)
{
    signedIn = value;

    for (const watcher of watchers)
        watcher(value);

}

export function watchSignedIn(callback: (signedIn: boolean) => void): () => void
{
    watchers.add(callback);
    callback(signedIn);

    return () => watchers.delete(callback);
}

/** Any password opens the portal, except "wrong", which is there to try the error shake. */
export async function signIn(password: string): Promise<void>
{
    if (password === 'wrong')
        throw new Error('Wrong password');

    setSignedIn(true);
}

export async function signOut(): Promise<void>
{
    setSignedIn(false);
}

export function watchCollection(
    callback: (items: Skylander[]) => void,
    onError: (error: Error) => void,
): () => void
{
    listeners.add(callback);
    seed().catch(onError);

    if (items.size > 0)
        callback(sorted(items));

    return () => listeners.delete(callback);
}

export function watchWanted(callback: (wanted: Wanted[]) => void, onError: (error: Error) => void): () => void
{
    wantedListeners.add(callback);
    seed().catch(onError);
    callback(sorted(wanted));

    return () => wantedListeners.delete(callback);
}

export async function want(item: SkylanderDetails, version: WantedVersion): Promise<void>
{
    const id = slug(item.title);
    const existing = wanted.get(id) ?? { ...item, id, addedAt: Date.now(), wants: [] };

    wanted.set(id, { ...existing, wants: [...new Set([...existing.wants, version])] });
    publish();
}

export async function unwant(id: string, version: WantedVersion): Promise<void>
{
    dropWanted(id, version);
    publish();
}

/** Takes one version off the wanted list, and the figure with its last one. */
function dropWanted(id: string, version: WantedVersion = 'normal')
{
    const figure = wanted.get(id);
    const wants = figure?.wants.filter((other) => other !== version) ?? [];

    if (figure && wants.length > 0)
        wanted.set(id, { ...figure, wants });
    else
        wanted.delete(id);

}

export async function addSkylander(item: SkylanderDetails, variant?: VersionId): Promise<number>
{
    const id = slug(item.title);
    const existing = items.get(id);
    const count = (existing?.count ?? 0) + 1;
    const variants = { ...existing?.variants };

    if (variant)
        variants[variant] = (variants[variant] ?? 0) + 1;

    items.set(id, { ...item, id, count, variants, addedAt: existing?.addedAt ?? Date.now() });
    dropWanted(id, variant);
    publish();

    return count;
}

export async function changeCount(id: string, delta: number, variant?: VersionId): Promise<void>
{
    const item = items.get(id);

    if (item)
    {
        const variants = variant
            ? { ...item.variants, [variant]: (item.variants[variant] ?? 0) + delta }
            : item.variants;

        items.set(id, { ...item, count: item.count + delta, variants });

        if (delta > 0)
            dropWanted(id, variant);

    }

    publish();
}

export async function updateDetails(id: string, details: Partial<SkylanderDetails>): Promise<void>
{
    const item = items.get(id);

    if (item)
        items.set(id, { ...item, ...details });

    publish();
}

export async function removeSkylander(id: string): Promise<void>
{
    items.delete(id);
    publish();
}
