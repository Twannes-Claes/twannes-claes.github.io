import { useState } from 'react';

import type { Scenario, Track } from '../types';

import { defaultVolume } from '../content/music';

/**
 * The music at the table, for MusicPanel.tsx: the played map's, with its volume, and what this tab
 * started the fight with.
 */
export function useTableMusic(map: Scenario | undefined, tracks: Track[], inFight: boolean, updateScenario: (id: string, update: (scenario: Scenario) => Scenario) => void)
{
    // The panel stays once opened, or once a map with music is played, so it plays on in Edit
    // and while closed.
    const [opened, setOpened] = useState(false);
    // The track this tab started the fight with, until it ends.
    const [fightTrack, setFightTrack] = useState<Track | null>(null);
    const [fighting, setFighting] = useState(false);
    // A map's volume while its slider is dragged, saved once it is let go, so undo takes one step.
    const [draft, setDraft] = useState<{ id: string; volume: number } | null>(null);
    const drafted = draft !== null && draft.id === map?.id;

    if (!opened && tracks.some((track) => track.id === map?.music))
        setOpened(true);

    if (fighting !== inFight)
    {
        setFighting(inFight);

        if (!inFight)
            setFightTrack(null);

    }

    // The panel plays it, so it is there from now on, unseen if it was never opened.
    const startFight = (track: Track | null) =>
    {
        setFightTrack(track);

        if (track)
            setOpened(true);

    };

    const saveVolume = () =>
    {
        if (!draft)
            return;

        updateScenario(draft.id, (scenario) => ({ ...scenario, musicVolume: draft.volume, musicMuted: undefined }));
        setDraft(null);
    };

    return {
        opened,
        open: () => setOpened(true),
        fightTrack: fighting ? fightTrack : null,
        startFight,
        volume: drafted ? draft.volume : (map?.musicVolume ?? defaultVolume),
        setVolume: (volume: number) => map && setDraft({ id: map.id, volume }),
        saveVolume,
        // Moving the slider unmutes.
        muted: map?.musicMuted === true && !drafted,
        setMuted: (muted: boolean) => map && updateScenario(map.id, (scenario) => ({ ...scenario, musicMuted: muted || undefined })),
    };
}
