import {
    faChevronDown,
    faCloudRain,
    faCloudSun,
    faCopy,
    faFile,
    faFileImport,
    faGauge,
    faImage,
    faLayerGroup,
    faLocationDot,
    faMusic,
    faPalette,
    faPen,
    faPlus,
    faSmog,
    faTrashCan,
    faUsers,
    faXmark,
} from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useRef, useState, useSyncExternalStore, type ChangeEvent } from 'react';

import type { Scenario, Track, Weather } from '../types';

import { cleanIntensity, cleanSky, leastIntensity } from '../content/weather';
import { defaultOutside, outsideColours } from '../map/colours';
import { confirmAction } from '../services/confirm';
import { fileSize } from '../services/images';

import { Dropdown } from './Dropdown';
import { Slider } from './FogPanel';
import { Fold } from './Fold';
import { RingPicker } from './RingPicker';
import { RowLabel, SettingRow, SwitchRow } from './SettingGroup';

interface ScenarioListProps
{
    /** On a phone, where the bar opens it and it never folds. */
    sheet: boolean;
    scenarios: Scenario[];
    activeId: string;
    /** The map the players are on, null while the session is not live. */
    playersOn: string | null;
    onPlayers: (id: string) => void;
    onSelect: (id: string) => void;
    /** Puts the map at index in the list, the order the session keeps. */
    onMove: (id: string, index: number) => void;
    onRename: (id: string, name: string) => void;
    onDuplicate: (id: string) => void;
    onDelete: (id: string) => void;
    onNew: () => void;
    onImport: (file: File) => void;
    /** A new map from a plain picture. */
    onPicture: (file: File) => void;
    /** Opens and shuts Add maps. Not in the demo, which has no other sessions. */
    onAddMaps?: () => void;
    addingMaps: boolean;
    /** A picture behind the open map, or a new one in place of its old one. */
    onBackground: (file: File) => void;
    /** Takes the open map's picture away; the map keeps its size. */
    onRemoveBackground: () => void;
    /** The colour around the open map, on every screen. */
    onOutside: (colour: string) => void;
    /** Switches the open map's fog of war off, or back on. */
    onFogOff: (off: boolean) => void;
    /** Takes the open map's spawn point away, or brings it back, see noSpawn in types.ts. */
    onNoSpawn: (none: boolean) => void;
    /** Sets the light over the open map, see Scenario in types.ts. merge as onIntensity. */
    onSky: (sky: number, merge: boolean) => void;
    /** Sets the open map's weather, or none. */
    onWeather: (weather: Weather | undefined) => void;
    /** Sets how intense it is. merge is true after the first step of a drag, so it undoes as one. */
    onIntensity: (intensity: number, merge: boolean) => void;
    /** The GM's music, to pick the open map's own from. */
    tracks: Track[];
    /** Sets the open map's own track by its id, or none. */
    onMusic: (trackId: string | undefined) => void;
    /** The open map's picture's file size, for the tip of its button. Missing when unknown. */
    backgroundBytes?: number;
}

const weathers: { value: Weather | ''; label: string }[] = [
    { value: '', label: 'None' },
    { value: 'rain', label: 'Rain' },
    { value: 'snow', label: 'Snow' },
    { value: 'ash', label: 'Ash' },
    { value: 'sand', label: 'Sand' },
    { value: 'breeze', label: 'Breeze' },
    { value: 'gale', label: 'Gale' },
    { value: 'fireflies', label: 'Fireflies' },
];

/** Where the map panel remembers being folded, in this browser only. */
const foldedKey = 'ttrpg-map-folded';

function readFolded(): boolean
{
    try
    {
        return localStorage.getItem(foldedKey) === 'yes';
    }
    catch
    {
        // Blocked storage: the panel opens unfolded, as it would the first time.
        return false;
    }
}

function fold(folded: boolean)
{
    try
    {
        localStorage.setItem(foldedKey, folded ? 'yes' : 'no');
    }
    catch
    {
        // Blocked storage: the fold still holds until the page reloads.
    }
}

/**
 * Nothing to subscribe to: the details element keeps its own open state, and a later render reads
 * back the fold it just saved, so the open prop always agrees with it.
 */
const noChange = () => () => undefined;

/**
 * The scenarios of the session in the top right corner, one battle map each: a list to open one,
 * dragged or moved with Alt+Up and Alt+Down to reorder, rename, duplicate and delete for the open
 * one under it. While the session is live, a button on each map moves the players there, whichever
 * map is open here. Then its background, its colour around, its fog of war switch, its sky, its weather and its
 * music. Rename swaps the dropdown for the name, saved on Enter or a click away, and Esc keeps the old one. The last
 * map cannot be deleted. New map below folds open to its ways: blank, imported from Dungeondraft or
 * Dungeon Alchemist, from a picture, or copied from another session. The title folds it to the open
 * map's name, remembered in this browser. On a phone it is a sheet that the bar opens and shuts
 * instead, see ToolRail.tsx.
 */
export function ScenarioList({
    scenarios,
    activeId,
    playersOn,
    onPlayers,
    onSelect,
    onMove,
    onRename,
    onDuplicate,
    onDelete,
    onNew,
    onImport,
    onPicture,
    onAddMaps,
    addingMaps,
    onBackground,
    onRemoveBackground,
    onOutside,
    onFogOff,
    onNoSpawn,
    onSky,
    onWeather,
    onIntensity,
    tracks,
    onMusic,
    backgroundBytes,
    sheet,
}: ScenarioListProps)
{
    const active = scenarios.find((scenario) => scenario.id === activeId) ?? scenarios[0];
    const [renaming, setRenaming] = useState(false);
    const [making, setMaking] = useState(false);
    // The map being dragged and the row it hovers, which shows where it lands.
    const [dragged, setDragged] = useState<string | null>(null);
    const [over, setOver] = useState<string | null>(null);
    // Whether the sky or intensity slider already moved since it was last let go.
    const sliding = useRef(false);
    const intensity = cleanIntensity(active.weatherIntensity);
    const sky = cleanSky(active.sky);
    const folded = useSyncExternalStore(noChange, readFolded, () => false);

    const letGo = () =>
    {
        sliding.current = false;
    };

    // Shuts New map once a map is on its way.
    const make = (start: () => void) =>
    {
        setMaking(false);
        start();
    };

    const picked = (handle: (file: File) => void) => (event: ChangeEvent<HTMLInputElement>) =>
    {
        const file = event.target.files?.[0];

        if (file)
            handle(file);

        // Cleared, so picking the same file again still imports it.
        event.target.value = '';
    };

    return (
        <aside className="ttrpg-panel ttrpg-scenarios" aria-label="Scenarios">
            {/* Folds to its title and the open map's name, to give the map more room. */}
            <details open={sheet || !folded} onToggle={(event) => !sheet && fold(!event.currentTarget.open)}>
                <summary inert={sheet}>
                    <h2>Map</h2>
                    <span className="ttrpg-scenarios__current">{active.name}</span>
                    <FontAwesomeIcon icon={faChevronDown} className="ttrpg-scenarios__chevron" />
                </summary>
                <div className="ttrpg-groups ttrpg-scenarios__body">
                    <section className="ttrpg-group" aria-label="Maps">
                        <h3 className="ttrpg-group__title">Maps</h3>

                        {/* The open map, or its name while renaming, then what can be done to it, like the grid's
                choices in GridPanel.tsx. */}
                        {renaming ? (
                            <input
                                defaultValue={active.name}
                                aria-label="Map name"
                                autoFocus
                                onFocus={(event) => event.currentTarget.select()}
                                onBlur={(event) =>
                                {
                                    const name = event.target.value.trim();

                                    if (name && name !== active.name)
                                        onRename(active.id, name);

                                    setRenaming(false);
                                }}
                                onKeyDown={(event) =>
                                {
                                    if (event.key === 'Enter')
                                        event.currentTarget.blur();

                                    // Back to the old name: set it before the blur saves the field.
                                    if (event.key === 'Escape')
                                    {
                                        event.currentTarget.value = active.name;
                                        event.currentTarget.blur();
                                    }
                                }}
                            />
                        ) : (
                            <ol className="ttrpg-scenarios__maps" aria-label="Maps">
                                {scenarios.map((scenario, index) => (
                                    <li key={scenario.id}>
                                        <button
                                            type="button"
                                            className="ttrpg-scenarios__map"
                                            aria-current={scenario.id === active.id}
                                            data-over={over === scenario.id && dragged !== scenario.id ? true : undefined}
                                            title="Open, or drag to reorder"
                                            draggable
                                            onClick={() => onSelect(scenario.id)}
                                            onKeyDown={(event) =>
                                            {
                                                const step = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;

                                                if (!event.altKey || !step || !scenarios[index + step])
                                                    return;

                                                event.preventDefault();
                                                onMove(scenario.id, index + step);
                                            }}
                                            onDragStart={(event) =>
                                            {
                                                event.dataTransfer.effectAllowed = 'move';
                                                setDragged(scenario.id);
                                            }}
                                            onDragEnd={() =>
                                            {
                                                setDragged(null);
                                                setOver(null);
                                            }}
                                            onDragOver={(event) =>
                                            {
                                                if (!dragged)
                                                    return;

                                                event.preventDefault();
                                                setOver(scenario.id);
                                            }}
                                            onDrop={(event) =>
                                            {
                                                if (!dragged)
                                                    return;

                                                // Not a file for the editor to open, see dropped in MapEditor.tsx.
                                                event.preventDefault();
                                                event.stopPropagation();

                                                if (dragged !== scenario.id)
                                                    onMove(dragged, index);

                                            }}
                                        >
                                            {scenario.name}
                                        </button>
                                        {playersOn !== null && (
                                            <button
                                                type="button"
                                                className="ttrpg-icon-button ttrpg-icon-button--small"
                                                aria-label={`Players on ${scenario.name}`}
                                                aria-pressed={scenario.id === playersOn}
                                                title={scenario.id === playersOn ? 'The players are here' : 'Move the players here'}
                                                // Not again where they are, which would put them back at the spawn point.
                                                onClick={() => scenario.id !== playersOn && onPlayers(scenario.id)}
                                            >
                                                <FontAwesomeIcon icon={faUsers} />
                                            </button>
                                        )}
                                    </li>
                                ))}
                            </ol>
                        )}
                        <div className="ttrpg-scenarios__new" role="group" aria-label="New map">
                            <button type="button" className="ttrpg-fold-title" aria-expanded={making} onClick={() => setMaking(!making)}>
                                <FontAwesomeIcon icon={faPlus} />
                                New map
                                <FontAwesomeIcon icon={faChevronDown} className="ttrpg-fold-title__chevron" />
                            </button>
                            <Fold open={making}>
                                <div className="ttrpg-group__card">
                                    <button type="button" className="ttrpg-group__row ttrpg-group__row--action" onClick={() => make(onNew)}>
                                        <RowLabel label="Blank" icon={faFile} hint="An empty map" />
                                    </button>
                                    <label className="ttrpg-group__row ttrpg-group__row--action">
                                        <RowLabel label="Import" icon={faFileImport} hint="From Dungeondraft or Dungeon Alchemist" />
                                        <input
                                            type="file"
                                            accept=".dd2vtt,.uvtt,.json"
                                            className="ttrpg-hidden-input"
                                            onChange={picked((file) => make(() => onImport(file)))}
                                        />
                                    </label>
                                    <label className="ttrpg-group__row ttrpg-group__row--action">
                                        <RowLabel label="Picture" icon={faImage} hint="Any image as the map" />
                                        <input
                                            type="file"
                                            accept="image/png,image/webp,image/jpeg"
                                            className="ttrpg-hidden-input"
                                            onChange={picked((file) => make(() => onPicture(file)))}
                                        />
                                    </label>
                                    {onAddMaps && (
                                        <button type="button" className="ttrpg-group__row ttrpg-group__row--action" aria-expanded={addingMaps} onClick={onAddMaps}>
                                            <RowLabel label="From a session" icon={faLayerGroup} hint="Copy maps you made before" />
                                        </button>
                                    )}
                                </div>
                            </Fold>
                        </div>
                    </section>
                    {/* Its own actions beside the heading, so the card holds only its settings. */}
                    <section className="ttrpg-group" aria-label="This map">
                        <div className="ttrpg-scenarios__head">
                            <h3 className="ttrpg-group__title">This map</h3>
                            <span className="ttrpg-scenarios__actions" role="group" aria-label="This map">
                                <button
                                    type="button"
                                    className="ttrpg-icon-button ttrpg-icon-button--small"
                                    aria-label="Rename"
                                    aria-pressed={renaming}
                                    title="Rename"
                                    // The field keeps focus on the press; the click then saves it by letting go of it,
                                    // as a click away would, rather than closing it unsaved.
                                    onPointerDown={(event) => event.preventDefault()}
                                    onClick={() =>
                                    {
                                        if (!renaming)
                                            setRenaming(true);
                                        else if (document.activeElement instanceof HTMLInputElement)
                                            document.activeElement.blur();

                                    }}
                                >
                                    <FontAwesomeIcon icon={faPen} />
                                </button>
                                <button
                                    type="button"
                                    className="ttrpg-icon-button ttrpg-icon-button--small"
                                    aria-label="Duplicate"
                                    title="Duplicate"
                                    onClick={() => onDuplicate(active.id)}
                                >
                                    <FontAwesomeIcon icon={faCopy} />
                                </button>
                                <button
                                    type="button"
                                    className="ttrpg-icon-button ttrpg-icon-button--small"
                                    aria-label="Delete"
                                    title="Delete"
                                    disabled={scenarios.length === 1}
                                    onClick={() =>
                                        void confirmAction(`Delete ${active.name}? Its walls, props and fog of war go with it.`, 'Delete').then(
                                            (yes) => yes && onDelete(active.id),
                                        )}
                                >
                                    <FontAwesomeIcon icon={faTrashCan} />
                                </button>
                            </span>
                        </div>
                        <div className="ttrpg-group__card" onPointerUp={letGo} onKeyUp={letGo}>
                            <SettingRow label="Background" icon={faImage}>
                                <span className="ttrpg-scenarios__background">
                                    <label
                                        className="ttrpg-segment"
                                        title={backgroundBytes === undefined ? 'Map picture' : `This map's picture, ${fileSize(backgroundBytes)}`}
                                    >
                                        {active.background ? 'Change' : 'Add'}
                                        <input
                                            type="file"
                                            accept="image/png,image/webp,image/jpeg"
                                            className="ttrpg-hidden-input"
                                            onChange={picked(onBackground)}
                                        />
                                    </label>
                                    {active.background && (
                                        <button
                                            type="button"
                                            className="ttrpg-icon-button ttrpg-icon-button--small"
                                            aria-label="Remove background"
                                            title="Remove background"
                                            onClick={onRemoveBackground}
                                        >
                                            <FontAwesomeIcon icon={faXmark} />
                                        </button>
                                    )}
                                </span>
                            </SettingRow>
                            <SettingRow label="Around the map" icon={faPalette} hint="Also the colour of the fog of war" stacked>
                                <RingPicker value={active.outside ?? defaultOutside} onChange={onOutside} label="Around the map" colours={outsideColours} />
                            </SettingRow>
                            <SwitchRow label="Spawn point" icon={faLocationDot} hint="Off shows just the map, without tokens" on={active.noSpawn !== true} onChange={(on) => onNoSpawn(!on)} />
                            <Fold open={active.noSpawn !== true}>
                                <SwitchRow label="Fog of war" icon={faSmog} hint="Players see what their tokens see" on={active.fogOff !== true} onChange={(on) => onFogOff(!on)} />
                            </Fold>
                            <Slider
                                label="Sky"
                                icon={faCloudSun}
                                hint="Grey to the left, sunny to the right"
                                shown={`${Math.round(sky * 100)}%`}
                                value={sky}
                                min={-1}
                                max={1}
                                step={0.05}
                                onChange={(next) =>
                                {
                                    onSky(next, sliding.current);
                                    sliding.current = true;
                                }}
                            />
                            <SettingRow label="Weather" icon={faCloudRain} stacked>
                                <Dropdown label="Weather" value={active.weather ?? ''} options={weathers} onChange={(value) => onWeather(weathers.find((weather) => weather.value === value)?.value || undefined)} />
                            </SettingRow>
                            <Fold open={active.weather !== undefined}>
                                <Slider
                                    label="Intensity"
                                    icon={faGauge}
                                    shown={`${Math.round(intensity * 100)}%`}
                                    value={intensity}
                                    min={leastIntensity}
                                    max={1}
                                    step={0.05}
                                    onChange={(next) =>
                                    {
                                        onIntensity(next, sliding.current);
                                        sliding.current = true;
                                    }}
                                />
                            </Fold>
                            <SettingRow label="Music" icon={faMusic} hint={tracks.length > 0 ? 'Plays while this map is played' : 'Add links in the GM view, under Music'} stacked>
                                <Dropdown
                                    label="Music"
                                    // A track removed since is none.
                                    value={tracks.find((track) => track.id === active.music)?.id ?? ''}
                                    options={[{ value: '', label: 'None' }, ...tracks.map((track) => ({ value: track.id, label: track.name }))]}
                                    onChange={(id) => onMusic(id || undefined)}
                                />
                            </SettingRow>
                        </div>
                    </section>
                </div>
            </details>
        </aside>
    );
}
