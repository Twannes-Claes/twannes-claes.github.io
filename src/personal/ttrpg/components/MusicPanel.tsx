import {
    faBackwardStep,
    faCheck,
    faLink,
    faMap,
    faMusic,
    faPause,
    faPen,
    faPlay,
    faPlus,
    faRepeat,
    faRotateRight,
    faSignature,
    faStop,
    faTrash,
    faUpload,
    faVolumeHigh,
    faVolumeXmark,
} from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
    useEffect,
    useRef,
    useState,
    type ChangeEvent,
    type CSSProperties,
    type FormEvent,
} from 'react';

import type { MusicControls, Scenario, Sound, Track } from '../types';

import { defaultVolume, pickForFight, trackToPlay, videoId } from '../content/music';
import { maxSoundSeconds, soundTypes } from '../content/limits';
import { confirmAction } from '../services/confirm';
import { fail, notify } from '../services/notify';
import { playSound } from '../services/sounds';

import { Failsafe } from './Failsafe';
import { Spinner } from './Feedback';
import { Slider } from './FogPanel';
import { Fold } from './Fold';
import { Popover } from './Popover';
import { SettingRow } from './SettingGroup';
import { typesAtOnce } from './useKeys';
import { useStored } from './useStored';
import { YouTube } from './YouTube';

/** Each map whose music the GM paused, with that track. */
type Quiet = Record<string, string | undefined>;

const noQuiet: Quiet = {};

interface MusicPanelProps {
    controls: MusicControls;
    /** The map the table plays, whose track plays by itself, or null without a live table. */
    map: Scenario | null;
    /** How loud the map's own track plays: every step of its slider, and when it is let go. */
    mapVolume: number;
    onMapVolume: (volume: number) => void;
    onMapVolumeDone: () => void;
    mapMuted: boolean;
    onMapMuted: (muted: boolean) => void;
    /** The track the fight was started with, or null for none and outside a fight. */
    fightTrack: Track | null;
    /**
     * Unseen rather than gone while closed or in Edit, so the music plays on, see MapEditor.tsx.
     */
    shown: boolean;
    onClose: () => void;
}

/**
 * The GM's music above the play dock: YouTube links with a name each, for all their sessions, and
 * the player that plays one in this tab, see Music in PLAN.md. The map being played has its own
 * track on whenever the GM has not picked another, see trackToPlay in content/music.ts. The player
 * shows only the GM's picks, with the map's track in a small row under it. The GM's own quick
 * sounds play over it all. When it breaks, only the music is lost.
 */
export function MusicPanel(props: MusicPanelProps) {
    const broken = (error: unknown, retry: () => void) =>
        props.shown && (
            <Popover title="Music" className="ttrpg-dock-panel" onClose={props.onClose}>
                <div className="ttrpg-popover__body">
                    <p className="ttrpg-empty">The music stopped working.</p>
                    {/* The real error, to go by if it ever comes back. */}
                    {import.meta.env.DEV && <p className="ttrpg-empty">{String(error)}</p>}
                    <button
                        type="button"
                        className="ttrpg-segment ttrpg-segment--block"
                        onClick={retry}
                    >
                        <FontAwesomeIcon icon={faRotateRight} />
                        Try again
                    </button>
                </div>
            </Popover>
        );

    return (
        <Failsafe fallback={broken}>
            <Music {...props} />
        </Failsafe>
    );
}

function Music({
    controls,
    map,
    mapVolume,
    onMapVolume,
    onMapVolumeDone,
    mapMuted,
    onMapMuted,
    fightTrack,
    shown,
    onClose,
}: MusicPanelProps) {
    /** The GM's own pick, which switching maps leaves alone, and whether it plays or is on hold. */
    const [picked, setPicked] = useState<Track | null>(null);
    const [pickOn, setPickOn] = useState(false);
    /**
     * The maps whose own track the GM paused, until they play it or the map gets another. Kept in the
     * browser, so paused music stays so when they come back.
     */
    const [quiet, setQuiet] = useStored('ttrpg-music-paused', noQuiet);
    const [pickRestarts, setPickRestarts] = useState(0);
    const [mapRestarts, setMapRestarts] = useState(0);
    const [loop, setLoop] = useState(true);
    /** How loud the GM's own picks play. */
    const [pickVolume, setPickVolume] = useState(defaultVolume);
    const [pickMuted, setPickMuted] = useState(false);
    /** How loud the quick sounds play. */
    const [soundVolume, setSoundVolume] = useState(defaultVolume);
    const [name, setName] = useState('');
    const [link, setLink] = useState('');
    // The links, the form to add one or the quick sounds, one at a time under the player.
    const [tab, setTab] = useState<'links' | 'add' | 'sounds'>('links');
    const adding = tab === 'add';
    const [uploading, setUploading] = useState(false);
    const nameField = useRef<HTMLInputElement>(null);
    /** The link being changed in the form, or null while it adds one. */
    const [editing, setEditing] = useState<string | null>(null);
    /** The fight's track as last heard of, to notice a fight starting or ending. */
    const [wasFightTrack, setWasFightTrack] = useState<Track | null>(null);

    if (wasFightTrack !== fightTrack) {
        const next = pickForFight(picked, wasFightTrack, fightTrack);

        setWasFightTrack(fightTrack);
        setPicked(next);
        setPickOn(fightTrack !== null || (pickOn && next !== null));
    }

    const mapTrack = trackToPlay(controls.tracks, map, null, null);
    // The map's own track plays whenever the GM's pick does not.
    const current = trackToPlay(
        controls.tracks,
        map,
        pickOn ? picked : null,
        map && { id: map.id, music: quiet[map.id] },
    );
    const mapOn = current !== null && !pickOn;

    const play = (track: Track) => {
        setPicked(track);
        setPickOn(true);
    };

    const restart = () => {
        setPickOn(true);
        setPickRestarts(pickRestarts + 1);
    };

    const stop = () => {
        setPicked(null);
        setPickOn(false);
    };

    // On in place of the GM's pick.
    const playMap = () => {
        if (map) setQuiet({ ...quiet, [map.id]: undefined });

        setPickOn(false);
    };

    const restartMap = () => {
        playMap();
        setMapRestarts(mapRestarts + 1);
    };

    // Off until the GM plays it again.
    const pauseMap = () => map && setQuiet({ ...quiet, [map.id]: map.music });

    // Moving the slider unmutes.
    const turn = (next: number) => {
        setPickVolume(next);
        setPickMuted(false);
    };

    // Away from the form, emptied for the next link.
    const leaveForm = (next: 'links' | 'sounds') => {
        setTab(next);
        setEditing(null);
        setName('');
        setLink('');
    };

    const add = (event: FormEvent) => {
        event.preventDefault();

        if (!videoId(link)) {
            notify('That is not a YouTube video link.');

            return;
        }

        controls
            .saveTrack({ name, link }, editing ?? undefined)
            .then(() => leaveForm('links'))
            .catch(fail('That link did not save.'));
    };

    const edit = (track: Track) => {
        setEditing(track.id);
        setName(track.name);
        setLink(`https://www.youtube.com/watch?v=${track.videoId}`);
        setTab('add');
    };

    const addSounds = (event: ChangeEvent<HTMLInputElement>) => {
        const files = [...(event.target.files ?? [])];

        // Cleared, so picking the same files again still adds them.
        event.target.value = '';
        setUploading(true);
        void Promise.all(
            files.map((file) => controls.addSound(file).catch(fail('That sound did not upload.'))),
        ).finally(() => setUploading(false));
    };

    const removeSound = (sound: Sound) =>
        void confirmAction(`Delete ${sound.name} from your sounds?`, 'Delete').then((yes) => {
            if (yes) controls.removeSound(sound.id).catch(fail('That sound was not deleted.'));
        });

    const remove = (track: Track) =>
        controls.removeTrack(track.id).catch(fail('That link was not removed.'));

    // Add keeps its form on the page, so autoFocus would only fire once, while Links shows.
    useEffect(() => {
        if (adding && typesAtOnce) nameField.current?.focus({ preventScroll: true });
    }, [adding]);

    return (
        <Popover
            title="Music"
            className={`ttrpg-dock-panel ttrpg-music${shown ? '' : ' ttrpg-away'}`}
            onClose={onClose}
        >
            <div className="ttrpg-popover__body">
                <div className="ttrpg-music__stage">
                    {/* Two players, so a pick on hold stays on screen while the map's track plays. */}
                    <YouTube
                        video={picked?.videoId ?? null}
                        on={pickOn}
                        loop={loop}
                        restarts={pickRestarts}
                        volume={pickVolume}
                        muted={pickMuted}
                        onPlaying={(playing) => setPickOn(playing && picked !== null)}
                        className="ttrpg-music__screen"
                    />
                    {map && (
                        <YouTube
                            video={mapTrack?.videoId ?? null}
                            keepsPlace
                            on={mapOn}
                            loop
                            restarts={mapRestarts}
                            volume={mapVolume}
                            muted={mapMuted}
                            className="ttrpg-music__behind"
                        />
                    )}
                    {!picked && (
                        <div className="ttrpg-music__idle">
                            <span className="ttrpg-music__disc">
                                <FontAwesomeIcon icon={faMusic} />
                            </span>
                            <span>Nothing playing</span>
                            <span className="ttrpg-music__hint">Pick a link to play it here.</span>
                        </div>
                    )}
                </div>
                <div className="ttrpg-music__controls">
                    <button
                        type="button"
                        className="ttrpg-segment"
                        disabled={!picked}
                        aria-label={pickOn ? 'Pause' : 'Play'}
                        title={pickOn ? 'Pause' : 'Play'}
                        onClick={() => setPickOn(!pickOn)}
                    >
                        <FontAwesomeIcon icon={pickOn ? faPause : faPlay} fixedWidth />
                    </button>
                    <button
                        type="button"
                        className="ttrpg-segment"
                        disabled={!picked}
                        aria-label="Restart"
                        title="Start from the beginning"
                        onClick={restart}
                    >
                        <FontAwesomeIcon icon={faBackwardStep} fixedWidth />
                    </button>
                    <button
                        type="button"
                        className="ttrpg-segment"
                        disabled={!picked}
                        aria-label="Stop"
                        title="Stop"
                        onClick={stop}
                    >
                        <FontAwesomeIcon icon={faStop} />
                    </button>
                    <button
                        type="button"
                        className="ttrpg-segment"
                        aria-pressed={loop}
                        aria-label="Loop"
                        title="Start again at the end"
                        onClick={() => setLoop(!loop)}
                    >
                        <FontAwesomeIcon icon={faRepeat} />
                    </button>
                    <button
                        type="button"
                        className="ttrpg-segment"
                        aria-pressed={pickMuted}
                        aria-label="Mute"
                        title={pickMuted ? 'Unmute' : 'Mute'}
                        onClick={() => setPickMuted(!pickMuted)}
                    >
                        <FontAwesomeIcon
                            icon={pickMuted ? faVolumeXmark : faVolumeHigh}
                            fixedWidth
                        />
                    </button>
                    <label className="ttrpg-music__volume" title="Volume">
                        <input
                            type="range"
                            min={0}
                            max={100}
                            value={pickVolume}
                            aria-label="Volume"
                            style={{ '--fill': `${pickVolume}%` } as CSSProperties}
                            onChange={(event) => turn(event.target.valueAsNumber)}
                        />
                    </label>
                </div>
                <Fold open={mapTrack !== null}>
                    <div className="ttrpg-group__card ttrpg-music__map">
                        <SettingRow
                            label={mapTrack?.name ?? ''}
                            icon={faMap}
                            hint="This map's music"
                            stacked
                        >
                            <span
                                className="ttrpg-music__controls"
                                onPointerUp={onMapVolumeDone}
                                onKeyUp={onMapVolumeDone}
                            >
                                <button
                                    type="button"
                                    className="ttrpg-icon-button ttrpg-icon-button--small"
                                    aria-label={mapOn ? 'Pause map music' : 'Play map music'}
                                    title={mapOn ? 'Pause' : 'Play'}
                                    onClick={mapOn ? pauseMap : playMap}
                                >
                                    <FontAwesomeIcon icon={mapOn ? faPause : faPlay} fixedWidth />
                                </button>
                                <button
                                    type="button"
                                    className="ttrpg-icon-button ttrpg-icon-button--small"
                                    aria-label="Restart map music"
                                    title="Start from the beginning"
                                    onClick={restartMap}
                                >
                                    <FontAwesomeIcon icon={faBackwardStep} fixedWidth />
                                </button>
                                <button
                                    type="button"
                                    className="ttrpg-icon-button ttrpg-icon-button--small"
                                    aria-pressed={mapMuted}
                                    aria-label="Mute map music"
                                    title={mapMuted ? 'Unmute' : 'Mute'}
                                    onClick={() => onMapMuted(!mapMuted)}
                                >
                                    <FontAwesomeIcon
                                        icon={mapMuted ? faVolumeXmark : faVolumeHigh}
                                        fixedWidth
                                    />
                                </button>
                                <input
                                    type="range"
                                    min={0}
                                    max={100}
                                    value={mapVolume}
                                    aria-label="Map music volume"
                                    title="Volume"
                                    style={{ '--fill': `${mapVolume}%` } as CSSProperties}
                                    onChange={(event) => onMapVolume(event.target.valueAsNumber)}
                                />
                            </span>
                        </SettingRow>
                    </div>
                </Fold>
            </div>
            <div className="ttrpg-tabs" role="group">
                <button
                    type="button"
                    className="ttrpg-tabs__tab"
                    aria-pressed={tab === 'links'}
                    onClick={() => leaveForm('links')}
                >
                    Links
                </button>
                <button
                    type="button"
                    className="ttrpg-tabs__tab"
                    aria-pressed={adding}
                    onClick={() => setTab('add')}
                >
                    {editing ? 'Edit' : 'Add'}
                </button>
                <button
                    type="button"
                    className="ttrpg-tabs__tab"
                    aria-pressed={tab === 'sounds'}
                    onClick={() => leaveForm('sounds')}
                >
                    Quick sounds
                </button>
            </div>
            <Fold open={tab === 'links'}>
                <div className="ttrpg-popover__body">
                    {controls.tracks.length === 0 && <p className="ttrpg-empty">No music yet.</p>}
                    <ul className="ttrpg-rows">
                        {controls.tracks.map((track) => (
                            <li key={track.id} className="ttrpg-row">
                                <button
                                    type="button"
                                    className="ttrpg-row__main"
                                    aria-pressed={picked?.id === track.id}
                                    title="Play this"
                                    onClick={() => play(track)}
                                >
                                    <span className="ttrpg-row__name">{track.name}</span>
                                </button>
                                <button
                                    type="button"
                                    className="ttrpg-icon-button ttrpg-icon-button--small"
                                    aria-label="Edit"
                                    title="Change name or link"
                                    onClick={() => edit(track)}
                                >
                                    <FontAwesomeIcon icon={faPen} />
                                </button>
                                <button
                                    type="button"
                                    className="ttrpg-icon-button ttrpg-icon-button--small"
                                    aria-label="Remove"
                                    title="Remove"
                                    onClick={() => void remove(track)}
                                >
                                    <FontAwesomeIcon icon={faTrash} />
                                </button>
                            </li>
                        ))}
                    </ul>
                </div>
            </Fold>
            <Fold open={adding}>
                <form className="ttrpg-popover__body ttrpg-check-form" onSubmit={add}>
                    <div className="ttrpg-group__card">
                        <SettingRow label="Name" icon={faSignature} field>
                            <input
                                ref={nameField}
                                value={name}
                                maxLength={60}
                                placeholder="Tavern"
                                onChange={(event) => setName(event.target.value)}
                            />
                        </SettingRow>
                        <SettingRow label="Link" icon={faLink} field>
                            <input
                                value={link}
                                placeholder="YouTube link"
                                onChange={(event) => setLink(event.target.value)}
                            />
                        </SettingRow>
                        <button
                            type="submit"
                            className="ttrpg-segment ttrpg-segment--block ttrpg-segment--confirm"
                            disabled={!name.trim() || !link.trim()}
                        >
                            <FontAwesomeIcon icon={editing ? faCheck : faPlus} />
                            {editing ? 'Save' : 'Add'}
                        </button>
                    </div>
                </form>
            </Fold>
            <Fold open={tab === 'sounds'}>
                <div className="ttrpg-popover__body">
                    {controls.sounds.length > 0 && (
                        <div className="ttrpg-group__card">
                            <Slider
                                label="Volume"
                                icon={faVolumeHigh}
                                shown={`${soundVolume}%`}
                                value={soundVolume}
                                min={0}
                                max={100}
                                step={1}
                                onChange={setSoundVolume}
                            />
                        </div>
                    )}
                    {controls.sounds.length > 0 && (
                        <ul className="ttrpg-rows">
                            {controls.sounds.map((sound) => (
                                <li key={sound.id} className="ttrpg-row">
                                    <button
                                        type="button"
                                        className="ttrpg-row__main"
                                        title="Play this"
                                        onClick={() =>
                                            void playSound(sound, soundVolume).catch(
                                                fail('That sound did not play.'),
                                            )
                                        }
                                    >
                                        <span className="ttrpg-row__name">{sound.name}</span>
                                    </button>
                                    <button
                                        type="button"
                                        className="ttrpg-icon-button ttrpg-icon-button--small"
                                        aria-label={`Delete ${sound.name}`}
                                        title="Delete"
                                        onClick={() => removeSound(sound)}
                                    >
                                        <FontAwesomeIcon icon={faTrash} />
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}
                    <p className="ttrpg-empty">{`Up to ${maxSoundSeconds} seconds and 2 MB.`}</p>
                    <label className="ttrpg-segment ttrpg-segment--block">
                        {uploading ? <Spinner /> : <FontAwesomeIcon icon={faUpload} />}
                        Upload sounds
                        <input
                            type="file"
                            accept={soundTypes.join()}
                            multiple
                            disabled={uploading}
                            className="ttrpg-hidden-input"
                            onChange={addSounds}
                        />
                    </label>
                </div>
            </Fold>
        </Popover>
    );
}
