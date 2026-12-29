import { useEffect, useRef, useState } from 'react';

/** How long each version shows before the next one fades in. */
const holdMs = 8000;

/**
 * Lets the versions owned of a figure take turns. Holds still while the pointer is on it, so one can
 * be looked at, and for people who reduce motion.
 */
export function useTurns(count: number, delay = 0)
{
    const [picked, pick] = useState(0);
    const [paused, setPaused] = useState(false);
    const turned = useRef(false);
    // A list that got shorter, after selling a version, starts over rather than showing nothing.
    const shown = picked < count ? picked : 0;

    useEffect(() =>
    {
        if (count < 2 || paused || window.matchMedia('(prefers-reduced-motion: reduce)').matches)
            return;

        // Starts again on every turn and every pick, so a picked version gets its full time. Only the
        // first turn is delayed, after that every figure keeps its beat.
        const timer = window.setTimeout(
            () =>
            {
                turned.current = true;
                pick((shown + 1) % count);
            },
            holdMs + (turned.current ? 0 : delay),
        );

        return () => window.clearTimeout(timer);
    }, [shown, paused, count, delay]);

    return {
        shown,
        pick,
        hold: {
            onPointerEnter: () => setPaused(true),
            onPointerLeave: () => setPaused(false),
        },
    };
}
