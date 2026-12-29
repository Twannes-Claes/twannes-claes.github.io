import { useEffect, useState, useTransition } from 'react';

import type { CatalogEntry, Db, Skylander, SkylanderDetails } from '../types';

import { elementFor, elements, giant, magicItem } from '../content/elements';
import { addedMessage } from '../content/messages';
import { offeredVersions, type VersionId } from '../content/variants';
import { fetchCatalog } from '../services/catalog';
import { mayPlay } from '../services/sound';
import { playVoice, readyVoice } from '../services/voice';
import { lookup } from '../services/wiki';
import { showWorld } from '../services/world';

import { ChooseVersion } from './ChooseVersion';
import { CollectionStats } from './CollectionStats';
import { ConfirmRemove } from './ConfirmRemove';
import { ElementFilter } from './ElementFilter';
import { SkylanderGrid } from './SkylanderGrid';
import { SkylanderSearch } from './SkylanderSearch';
import { Stage } from './Stage';
import { useCollection } from './useCollection';
import { VariantsDialog } from './VariantsDialog';

/** The add form, the element filters and the grid, shown once signed in. */
export function Collection({ db }: { db: Db })
{
    const [catalog, setCatalog] = useState<CatalogEntry[]>([]);
    /** The catalog is still on its way, so the search shows a spinner instead of nothing. */
    const [catalogLoading, setCatalogLoading] = useState(true);
    const [name, setName] = useState('');
    const [message, setMessage] = useState('');
    const items = useCollection(db, setMessage);
    const [busy, startAdding] = useTransition();
    const [filter, setFilter] = useState<string | null>(null);
    /** Id of the Skylander shown big, or null for the cards. */
    const [staged, setStaged] = useState<string | null>(null);
    /** The Skylander the remove dialog is asking about. */
    const [pending, setPending] = useState<Skylander | null>(null);
    /** Id of the Skylander in the versions dialog, looked up in items so its counts stay live. */
    const [versionsOf, setVersionsOf] = useState<string | null>(null);
    /** A figure being added, shown in ChooseVersion.tsx until it is confirmed or cancelled. */
    const [choosing, setChoosing] = useState<SkylanderDetails | null>(null);

    useEffect(() =>
    {
        // Feeds the suggestions and the check that a typed name is real. If it fails to load,
        // adding falls back to asking the wiki about each name.
        fetchCatalog()
            .then(setCatalog)
            .catch(() => undefined)
            .finally(() => setCatalogLoading(false));
    }, []);

    /** How many of each figure we have, by name, so the search can say "owned". */
    const owned = new Map(items?.map((item) => [item.name, item.count]));

    /**
     * Only the elements someone owns get a chip, with how many of each, and Giants and Items a
     * chip after them once there is one.
     */
    const tally = new Map<string, number>();
    const bump = (name: string) => tally.set(name, (tally.get(name) ?? 0) + 1);

    for (const item of items ?? [])
    {
        if (item.item)
            bump(magicItem.name);
        else
            bump(item.element);

        if (item.giant)
            bump(giant.name);

    }

    const counts = [...elements, giant, magicItem]
        .filter((element) => tally.has(element.name))
        .map((element) => ({ element, count: tally.get(element.name) ?? 0 }));

    // A filter whose last figure was just removed falls back to showing everything.
    const activeFilter = counts.some(({ element }) => element.name === filter) ? filter : null;

    const shown =
        items?.filter((item) =>
        {
            if (activeFilter === magicItem.name)
                return item.item !== undefined;

            if (activeFilter === giant.name)
                return item.giant;

            return !activeFilter || item.element === activeFilter;
        }) ?? [];

    /** The Skylanders and the items apart, so the items get a shelf of their own below. */
    const figures = shown.filter((item) => !item.item);
    const things = shown.filter((item) => item.item);

    const stagedItem = shown.find((item) => item.id === staged);
    /** The background follows the figure shown big, and otherwise the filter. */
    const world = stagedItem
        ? elementFor(stagedItem.element, stagedItem.item).name
        : (activeFilter ?? '');

    useEffect(() => showWorld(world), [world]);

    /** Stores a looked up figure, as a plain copy or one of a special version. */
    const save = async (details: SkylanderDetails, variant?: VersionId) =>
    {
        const count = await db.addSkylander(details, variant);
        const version = offeredVersions({ ...details, variants: {} }).find(
            ({ id }) => id === variant,
        );
        // "Series 2 Spyro", or an edition's own page name, like "Springtime Trigger Happy".
        const name = version ? (version.title ?? `${version.name} ${details.name}`) : details.name;

        // A copy of one already owned is counted by the figure, whichever version it is.
        setMessage(addedMessage(count > 1 ? details.name : name, count));
        setName('');
    };

    const addByName = (input: string) =>
    {
        const typed = input.trim();

        // With no button to disable, a second Enter mid-add is ignored here instead, so it
        // does not count the figure twice.
        if (!typed || busy)
            return;

        const unknown = `There is no Skylander or item called "${typed}". Pick one from the list.`;

        // Only real Skylanders get in. Matching here also fixes the capitals, because wiki
        // titles are case sensitive.
        // Looked up by its wiki title, which can differ from the name shown, see catalog.ts.
        const known = catalog.find(
            (entry) =>
                entry.name.toLowerCase() === typed.toLowerCase() ||
                entry.title.toLowerCase() === typed.toLowerCase(),
        )?.title;

        if (catalog.length > 0 && !known)
        {
            setMessage(unknown);

            return;
        }

        setMessage('');
        startAdding(async () =>
        {
            const details = await lookup(known ?? typed).catch((error: unknown) =>
            {
                setMessage(error instanceof Error ? error.message : 'Adding failed.');
            });

            // Shows the figure first, to check the picture and pick a version, see save below.
            // Without the catalog the wiki itself is the check: no page, no Skylander.
            if (details?.url)
                setChoosing(details);
            else if (details)
                setMessage(unknown);

        });
    };

    const choose = (details: SkylanderDetails, variant?: VersionId) =>
    {
        setChoosing(null);
        // Straight away, while the click still counts as the reason for the sound, rather
        // than after saving, which browsers could treat as a page playing on its own.
        if (mayPlay())
            playVoice(details.voice);

        save(details, variant).catch((error: Error) => setMessage(error.message));
    };

    // The search is left as it was, still open behind the dialog, see holdOpen in
    // SkylanderSearch.tsx.
    const cancelChoosing = () => setChoosing(null);

    const submit = () => addByName(name);

    // Leaves the typed text alone, so the list behind the dialog keeps its place for a cancel.
    const pick = (picked: string) => addByName(picked);

    const confirmRemove = (item: Skylander) =>
    {
        setPending(null);
        db.removeSkylander(item.id).catch((error: Error) => setMessage(error.message));
    };

    const cancelRemove = () => setPending(null);

    const changeCount = (item: Skylander, delta: number, variant?: VersionId) =>
    {
        // Taking away the last copy removes the figure, so that goes through the dialog.
        if (item.count + delta < 1)
        {
            setPending(item);

            return;
        }

        db.changeCount(item.id, delta, variant).catch((error: Error) =>
            setMessage(error.message),
        );
    };

    const open = (item: Skylander) =>
    {
        // Its voice follows once it has landed.
        readyVoice();
        setStaged(item.id);
    };

    const show = (item: Skylander) => setStaged(item.id);
    const closeStage = () => setStaged(null);

    const openVersions = (item: Skylander) => setVersionsOf(item.id);
    const closeVersions = () => setVersionsOf(null);
    const versionsItem = items?.find((item) => item.id === versionsOf) ?? null;

    return (
        <>
            <form action={submit} className="sky-toolbar">
                <SkylanderSearch
                    value={name}
                    onChange={setName}
                    catalog={catalog}
                    loading={catalogLoading}
                    owned={owned}
                    onPick={pick}
                    holdOpen={choosing !== null}
                />
            </form>

            <p className="sky-message" key={message} role="status">
                {message}
            </p>

            {items === null ? (
                <p className="sky-loading">Summoning the collection</p>
            ) : items.length === 0 ? (
                <p className="sky-empty">No Skylanders yet. Add your first one above!</p>
            ) : (
                <>
                    <div className="sky-stats">
                        <CollectionStats items={items} />
                        <ElementFilter counts={counts} active={activeFilter} onPick={setFilter} />
                    </div>

                    {/* Keyed on the filter, so switching replays the card entrance. */}
                    {figures.length > 0 && (
                        <SkylanderGrid
                            key={activeFilter ?? 'all'}
                            items={figures}
                            onOpen={open}
                            onRemove={setPending}
                            onVariants={openVersions}
                        />
                    )}
                    {things.length > 0 && (
                        <>
                            {/* Only needed to tell the shelves apart when both are there. */}
                            {figures.length > 0 && (
                                <h2 className="sky-shelf">Magic items & adventure packs</h2>
                            )}
                            <SkylanderGrid
                                key={`items-${activeFilter ?? 'all'}`}
                                items={things}
                                onOpen={open}
                                onRemove={setPending}
                                onVariants={openVersions}
                            />
                        </>
                    )}
                </>
            )}

            {stagedItem && (
                <Stage
                    item={stagedItem}
                    items={[...figures, ...things]}
                    onShow={show}
                    onVersions={openVersions}
                    onClose={closeStage}
                />
            )}
            <ConfirmRemove item={pending} onConfirm={confirmRemove} onCancel={cancelRemove} />
            <VariantsDialog item={versionsItem} onChange={changeCount} onClose={closeVersions} />
            <ChooseVersion details={choosing} onChoose={choose} onCancel={cancelChoosing} />
        </>
    );
}
