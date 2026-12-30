import { startTransition, useEffect, useOptimistic, useState, useTransition } from 'react';

import type { CatalogEntry, Db, Skylander, SkylanderDetails, Wanted } from '../types';

import { elementFor, elements, giant, magicItem, wantedFilter } from '../content/elements';
import { addedMessage } from '../content/messages';
import { offeredVersions, slug, type VersionId, type WantedVersion } from '../content/variants';
import { fetchCatalog } from '../services/catalog';
import { arrange, type Sort } from '../services/search';
import { mayPlay } from '../services/sound';
import { playVoice, readyVoice } from '../services/voice';
import { lookup } from '../services/wiki';
import { showWorld } from '../services/world';

import { ChooseVersion } from './ChooseVersion';
import { CollectionStats } from './CollectionStats';
import { ConfirmRemove } from './ConfirmRemove';
import { ElementFilter } from './ElementFilter';
import { FindBar } from './FindBar';
import { SkylanderGrid } from './SkylanderGrid';
import { SkylanderSearch } from './SkylanderSearch';
import { Stage } from './Stage';
import { useCollection } from './useCollection';
import { VariantsDialog } from './VariantsDialog';

/** The list with a version of a figure on or off it. Says which, as it runs again when the server's news comes in. */
function withWanted(list: Wanted[], { details, version, on }: { details: SkylanderDetails; version: WantedVersion; on: boolean }): Wanted[]
{
    const id = slug(details.title);
    const { wants, ...item } = list.find((other) => other.id === id) ?? { ...details, id, addedAt: Date.now(), wants: [] };
    const others = wants.filter((other) => other !== version);
    const left = on ? [...others, version] : others;

    return [...list.filter((other) => other.id !== id), ...(left.length > 0 ? [{ ...item, wants: left }] : [])];
}

/** The add form, the element filters and the grid, shown once signed in. */
export function Collection({ db }: { db: Db })
{
    const [catalog, setCatalog] = useState<CatalogEntry[]>([]);
    /** The catalog is still on its way, so the search shows a spinner instead of nothing. */
    const [catalogLoading, setCatalogLoading] = useState(true);
    const [name, setName] = useState('');
    const [message, setMessage] = useState('');
    const items = useCollection(db, setMessage);
    const [stored, setStored] = useState<Wanted[]>([]);
    // A heart turns at once, without waiting for the server.
    const [wanted, showWant] = useOptimistic(stored, withWanted);
    /** The list as it was when the add dialog opened, so taking a heart off there does not close the stage behind it. */
    const [listed, setListed] = useState<Wanted[]>([]);
    const [busy, startAdding] = useTransition();
    const [filter, setFilter] = useState<string | null>(null);
    /** What is typed to find a card, apart from the name being added. */
    const [query, setQuery] = useState('');
    const [sort, setSort] = useState<Sort>('name');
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

    useEffect(() => db.watchWanted(setStored, (error) => setMessage(error.message)), [db]);

    const wantsOf = (id: string) => wanted.find((item) => item.id === id)?.wants ?? [];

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
    const showWanted = filter === wantedFilter;
    const activeFilter =
        showWanted || counts.some(({ element }) => element.name === filter) ? filter : null;

    // Counted as one copy of every version wanted, so the cards show the pictures of those.
    const pool = showWanted
        ? (choosing ? listed : wanted).map(({ wants, ...item }) => ({
            ...item,
            wanted: true as const,
            count: wants.length,
            variants: Object.fromEntries(wants.filter((id) => id !== 'normal').map((id) => [id, 1])),
        }))
        : (items ?? []);

    const shown = arrange(
        pool.filter((item) =>
        {
            if (showWanted)
                return true;

            if (activeFilter === magicItem.name)
                return item.item !== undefined;

            if (activeFilter === giant.name)
                return item.giant;

            return !activeFilter || item.element === activeFilter;
        }),
        query,
        sort,
    );

    /** The Skylanders and the items apart, so the items get a shelf of their own below. */
    const figures = shown.filter((item) => !item.item);
    const things = shown.filter((item) => item.item);

    const stagedItem = shown.find((item) => item.id === staged);
    /** The background follows the figure shown big, and otherwise the filter. */
    const world = stagedItem
        ? elementFor(stagedItem.element, stagedItem.item).name
        : ((!showWanted && activeFilter) || '');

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

    /** Shows a figure first, to check the picture and pick or want a version. */
    const ask = (title: string, missing: string) =>
    {
        setMessage('');
        setListed(wanted);
        startAdding(async () =>
        {
            const details = await lookup(title).catch((error: unknown) =>
            {
                setMessage(error instanceof Error ? error.message : 'Adding failed.');
            });

            // Without the catalog the wiki itself is the check: no page, no Skylander.
            if (details?.url)
                setChoosing(details);
            else if (details)
                setMessage(missing);

        });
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

        ask(known ?? typed, unknown);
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

    const setWanted = (details: SkylanderDetails, version: WantedVersion, on: boolean) =>
        startTransition(async () =>
        {
            showWant({ details, version, on });
            await (
                on ? db.want(details, version) : db.unwant(slug(details.title), version)
            ).catch((error: Error) => setMessage(error.message));
        });

    // Leaves the dialog open, to want more than one version.
    const toggleWanted = (details: SkylanderDetails, version: WantedVersion) =>
    {
        setName('');
        setWanted(details, version, !wantsOf(slug(details.title)).includes(version));
    };

    const askAgain = (item: Skylander) => ask(item.title, `The wiki has no page for ${item.name}.`);

    const confirmRemove = (item: Skylander) =>
    {
        setPending(null);

        // From under Wanted only the wish goes, never a copy we have.
        if (item.wanted)
        {
            wantsOf(item.id).forEach((version) => setWanted(item, version, false));

            return;
        }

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
            ) : items.length === 0 && wanted.length === 0 ? (
                <p className="sky-empty">No Skylanders yet. Add your first one above!</p>
            ) : (
                <>
                    <div className="sky-stats">
                        <CollectionStats items={items} />
                        <ElementFilter
                            counts={counts}
                            wanted={wanted.length}
                            active={activeFilter}
                            onPick={setFilter}
                        />
                        <FindBar query={query} onQuery={setQuery} sort={sort} onSort={setSort} />
                    </div>

                    {shown.length === 0 && (
                        <p className="sky-empty">
                            {query.trim()
                                ? `No card here is called "${query.trim()}".`
                                : showWanted
                                    ? 'Nothing wanted yet. Look one up above and tap its heart.'
                                    : 'No Skylanders yet. Add your first one above!'}
                        </p>
                    )}

                    {/* Keyed on the filter and the sort, so switching replays the card entrance. */}
                    {figures.length > 0 && (
                        <SkylanderGrid
                            key={`${activeFilter ?? 'all'}-${sort}`}
                            items={figures}
                            onOpen={open}
                        />
                    )}
                    {things.length > 0 && (
                        <>
                            {/* Only needed to tell the shelves apart when both are there. */}
                            {figures.length > 0 && (
                                <h2 className="sky-shelf">Magic items & adventure packs</h2>
                            )}
                            <SkylanderGrid
                                key={`items-${activeFilter ?? 'all'}-${sort}`}
                                items={things}
                                onOpen={open}
                            />
                        </>
                    )}
                </>
            )}

            {stagedItem && (
                <Stage
                    item={stagedItem}
                    copies={items?.find((item) => item.id === stagedItem.id)?.count ?? 0}
                    wants={wantsOf(stagedItem.id)}
                    items={[...figures, ...things]}
                    onShow={show}
                    onVersions={openVersions}
                    onAdd={askAgain}
                    onWanted={askAgain}
                    onRemove={setPending}
                    onClose={closeStage}
                />
            )}
            <ConfirmRemove item={pending} onConfirm={confirmRemove} onCancel={cancelRemove} />
            <VariantsDialog item={versionsItem} onChange={changeCount} onClose={closeVersions} />
            <ChooseVersion
                details={choosing}
                wants={choosing ? wantsOf(slug(choosing.title)) : []}
                onChoose={choose}
                onWant={toggleWanted}
                onCancel={cancelChoosing}
            />
        </>
    );
}
