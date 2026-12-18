import type { Scenario, Track } from '../types';

/*
 * The GM's music links, see Music in PLAN.md, shared with the server, which stores only the video
 * id a link names, see convex/music.ts.
 */

/** Out of 100, for the GM's own pick and for a map's music until it is changed. */
export const defaultVolume = 50;

const idPattern = /^[\w-]{11}$/;
const hosts = ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtube-nocookie.com', 'www.youtube-nocookie.com'];

/**
 * The id of the YouTube video a link points at, or null for anything else. Takes a bare id too,
 * so a saved one can be sent back as it is.
 */
export function videoId(link: string): string | null
{
    const text = link.trim();

    if (idPattern.test(text))
        return text;

    if (!URL.canParse(text))
        return null;

    const url = new URL(text);
    const [first, second] = url.pathname.split('/').filter(Boolean);
    let id: string | null | undefined;

    if (url.hostname === 'youtu.be')
        id = first;
    else if (hosts.includes(url.hostname))
        id = first === 'watch' ? url.searchParams.get('v') : ['embed', 'shorts', 'live'].includes(first ?? '') ? second : undefined;

    return id && idPattern.test(id) ? id : null;
}


/** A map and its own track, as much of it as the music needs. */
export type MapMusic = Pick<Scenario, 'id' | 'music'>;

/** Whether both are the same map with the same track. */
export function sameMusic(a: MapMusic | null, b: MapMusic | null): boolean
{
    return a?.id === b?.id && a?.music === b?.music;
}

/**
 * What the music player should have on: the track the GM picked, else the one of the map the table
 * plays. map is null without a live table, and quiet is the map and its track as the GM stopped it,
 * so another map, or another pick for this one, plays again.
 */
export function trackToPlay(tracks: Track[], map: MapMusic | null, picked: Track | null, quiet: MapMusic | null): Track | null
{
    if (picked)
        return picked;

    return (map && !sameMusic(map, quiet) && tracks.find((track) => track.id === map.music)) || null;
}

/**
 * The GM's pick once the fight's track goes from one to the other, null outside a fight or for one
 * without music. A fight's track takes over as the pick, and goes with the fight, so the map's own
 * comes back. One the GM picked by hand since stays.
 */
export function pickForFight(picked: Track | null, was: Track | null, now: Track | null): Track | null
{
    if (now)
        return now;

    return picked?.id === was?.id ? null : picked;
}
