import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

import type { Db, Skylander } from '../types';

import { detailsVersion, lookup } from '../services/wiki';

/**
 * Runs a list update as a view transition, so new cards pop in, removed ones pop out and the
 * rest glide into place, with the animations in styles/collection.css. flushSync makes React
 * render inside the callback, where the browser takes its after snapshot. Browsers without view
 * transitions, and people who reduce motion, just get the update.
 */
function withTransition(update: () => void)
{
    if (
        !('startViewTransition' in document) ||
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
    )
    {
        update();

        return;
    }

    document.startViewTransition(() => flushSync(update));
}

/**
 * The collection as it is now, null until it has loaded. Also looks up again what an older lookup
 * left incomplete.
 */
export function useCollection(db: Db, onError: (message: string) => void): Skylander[] | null
{
    const [items, setItems] = useState<Skylander[] | null>(null);

    useEffect(() =>
    {
        // The ids on screen, to tell a Skylander arriving or leaving from a count changing.
        let onScreen: Set<string> | null = null;

        return db.watchCollection(
            (next) =>
            {
                const ids = new Set(next.map((item) => item.id));
                const previous = onScreen;

                onScreen = ids;

                // Counts skip the transition, which would freeze the cards as snapshots and
                // hide the badge bump. The first load skips it too, the grid has an entrance.
                if (
                    previous &&
                    (previous.size !== ids.size || next.some((item) => !previous.has(item.id)))
                )
                    withTransition(() => setItems(next));
                else
                    setItems(next);

            },
            (error) => onError(error.message),
        );
    }, [db, onError]);

    // Ids already looked up again, so a figure the wiki still has no game for is asked once.
    const repaired = useRef(new Set<string>());

    useEffect(() =>
    {
        // Figures saved by an older lookup, or missing a game or element it did not find, get
        // looked up again once and patched, see detailsVersion in services/wiki.ts. Failures
        // are left for the next visit to retry.
        for (const item of items ?? [])
        {
            // Items have no element to find.
            const complete =
                item.game && (item.element || item.item) && item.detailsVersion === detailsVersion;

            if (complete || !item.url || repaired.current.has(item.id))
                continue;

            repaired.current.add(item.id);
            lookup(item.title)
                .then((details) =>
                {
                    // A page the wiki moved or took away comes back empty, which would wipe
                    // what was saved.
                    if (!details.url)
                        return;

                    return db.updateDetails(item.id, {
                        ...details,
                        game: details.game || item.game,
                        element: details.element || item.element,
                    });
                })
                .catch(() => undefined);
        }
    }, [items, db]);

    return items;
}
