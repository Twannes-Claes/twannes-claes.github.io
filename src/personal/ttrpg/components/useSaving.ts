import { useEffect, useEffectEvent, useState, type RefObject } from 'react';

import type { Scenario, Store } from '../types';

import type { Undoable } from './useHistory';

/** How long the editor waits after the last change before it saves. */
const saveDelay = 1000;

/** Saves the editor's maps a moment after each change, where the store can, see SaveState.tsx. */
export function useSaving(store: Store, history: Undoable<Scenario[]>, initial: Scenario[], doorsHeard: RefObject<number>)
{
    const scenarios = history.present;
    // What the server has, to tell what changed. An empty session saves its blank map at once.
    const [saved, setSaved] = useState(initial);
    const [failed, setFailed] = useState(false);
    const unsaved = Boolean(store.save) && scenarios !== saved;

    // Sends only the scenarios that changed. Undo and every edit make new objects, so comparing them
    // by identity is enough. Also run at once before the session is copied, opened or closed.
    const save = (): Promise<void> =>
    {
        if (!store.save || !unsaved)
            return Promise.resolve();

        const changed = scenarios.filter((scenario) => !saved.includes(scenario));
        // The backgrounds undo and redo can still bring back, so the save keeps their pictures.
        const held = [...new Set(history.states.flatMap((state) => state.flatMap((scenario) => scenario.background ?? [])))];

        return store.save(scenarios, changed, held, doorsHeard.current).then(
            () =>
            {
                setSaved(scenarios);
                setFailed(false);
            },
            () =>
            {
                setFailed(true);

                throw new Error('Your last changes did not save. Check the connection and try again.');
            },
        );
    };

    // SaveState says when it failed. An effect event, so a render alone never delays it.
    const autosave = useEffectEvent(() => void save().catch(() => undefined));

    // Saves a moment after the last change.
    useEffect(() =>
    {
        if (!store.save || scenarios === saved)
            return;

        const timer = window.setTimeout(() => autosave(), saveDelay);

        return () => window.clearTimeout(timer);
    }, [scenarios, saved, store]);

    // Leaving the editor drops its undo, so the map pictures only undo still held are freed now, see
    // release in convex/sessions.ts. A failure only leaves them for the next save.
    useEffect(() => () => void store.release?.().catch(() => undefined), [store]);

    // Closing the tab with changes still waiting asks first.
    useEffect(() =>
    {
        if (!unsaved)
            return;

        const leaving = (event: BeforeUnloadEvent) => event.preventDefault();

        window.addEventListener('beforeunload', leaving);

        return () => window.removeEventListener('beforeunload', leaving);
    }, [unsaved]);

    return { saved, unsaved, failed, save };
}
