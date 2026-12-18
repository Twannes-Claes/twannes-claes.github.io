/*
 * When a big title plays over every screen, see components/TitleMoment.tsx: the table going to
 * another map, and the GM starting initiative.
 */

/** What a screen knows of the table, as far as the moments go. */
export interface TableNow
{
    /** The map being played, null before it is known and while none is. */
    map: string | null;
    /** Whether the players are being asked to roll initiative. */
    rolling: boolean;
}

/**
 * The moment a change at the table calls for, or null for none. A screen that only now hears of the
 * map, by opening, reloading or joining, has no map from before, so nothing plays there.
 */
export function momentFor(was: TableNow, now: TableNow): 'map' | 'fight' | null
{
    if (was.map === null || now.map === null)
        return null;

    if (was.map !== now.map)
        return 'map';

    return now.rolling && !was.rolling ? 'fight' : null;
}
