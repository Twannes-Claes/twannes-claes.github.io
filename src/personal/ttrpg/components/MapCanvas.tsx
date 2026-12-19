import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react';

import type { BloodSettings, Decal, Draft, Drawing, FogSettings, GameSystem, Mark, Pen, Ping, Point, PropPicture, Scenario, SharedFog, SharedHit, SharedMark, Spell, SpellElement, Token } from '../types';

import { useMediaQuery } from '../../../shared/hooks/useMediaQuery';
import { demoCredit, demoScenario } from '../content/scenarios';
import { cleanIntensity, cleanSky } from '../content/weather';
import { penWidths } from '../map/drawings';
import { defaultFogSettings, type MistLook } from '../map/fog';
import { defaultBlood } from '../map/health';
import { newProp } from '../map/props';
import type { ToolId } from '../map/tools';
import { createMapView, type FrameStats, type MapView, type PendingMove } from '../map/view';
import { createWeather, type WeatherView } from '../map/weather';

import { carrying } from './carry';
import { SpellPicker } from './SpellPicker';

/** One empty list for screens without drafts, so its effect does not run on every render. */
const noDrafts: Draft[] = [];
const noMarks: SharedMark[] = [];
const noDrawings: Drawing[] = [];
const defaultPen: Pen = { width: penWidths.start };
const noDecals: Decal[] = [];

interface MapCanvasProps
{
    scenario: Scenario;
    tokens: Token[];
    /** Edit shows walls and the spawn point, play shows the fog. */
    mode: 'edit' | 'play';
    tool: ToolId;
    /** The library picture the props tool places with each click. */
    placing: PropPicture | null;
    /** Snap points per cell side for the walls tool, 0 for none. */
    wallSnap?: number;
    /** How the mist tool's next area looks. */
    mist?: MistLook | null;
    /** Bump to forget everything seen before. */
    fogEpoch: number;
    /** The drawn path waiting for Move or Cancel. */
    pending: PendingMove | null;
    /** Players cannot draw paths while frozen. */
    frozen: boolean;
    /** The game master sees through the fog while this is on. */
    peek: boolean;
    /** On a player's phone, their token, the only one they can move, see setOwn in map/view.ts. */
    own?: string | null;
    /** Hears where a token dragged freely lands: anything in edit mode, monsters in play. */
    onTokenMove?: (id: string, to: Point) => void;
    /** Hears the monsters the erase tool took, already asked about. */
    onMonstersErase?: (ids: string[]) => void;
    /** Hears a path a player let go of; true when it took it, see onPathEnd in map/view.ts. */
    onPathEnd?: (move: PendingMove) => boolean | void;
    /** Hears which token is being dragged or walked, and null once it is let go. */
    onCarry?: (id: string | null) => void;
    /** Hears every change a tool makes to the scenario. */
    onScenarioChange?: (scenario: Scenario) => void;
    /** Hears how the drawing keeps up, for the ?debug display. */
    onStats?: (stats: FrameStats) => void;
    /** Hears the world point in the middle of the screen, every frame. */
    onView?: (center: Point) => void;
    /** Hears a right click with nothing half done, to put the tool away. */
    onToolCancel?: () => void;
    /** Hears the path waiting for its Move or Cancel being dropped. */
    onPathCancel?: () => void;
    /** What the party has seen, from the server, see SharedFog. */
    shared?: SharedFog | null;
    /**
     * Hears what this screen has seen, to share, with forget when the game master hid some. Only
     * the GM view and the Player view on the table screen listen, never a phone.
     */
    onExplored?: (fog: SharedFog, forget?: boolean) => void;
    /**
     * The last ping on this map. Each new one flashes; undefined while it loads, so the one already
     * there when the page opens never does.
     */
    ping?: Ping | null;
    /** A long press on an empty spot in play mode, to ping it. */
    onPing?: (at: Point) => void;
    /**
     * The same press held longer, to call everyone there. Only the GM's own screen has it, where
     * the ping waits for letting go.
     */
    onCall?: (at: Point) => void;
    /** The GM's colour, for the glow of that press and their ruler. */
    gmColor?: string;
    /** Whether this screen moves to a spot the GM calls everyone to: every one but the GM view. */
    follow?: boolean;
    /** Other screens' paths, see Draft. */
    drafts?: Draft[];
    /** Hears this screen's path as it is drawn, to share, see onDraft in map/view.ts. */
    onDraft?: (id: string, points: Point[] | null, feet: number) => void;
    /** Other screens' rulers and areas, see Mark. */
    marks?: SharedMark[];
    /** Hears this screen's ruler or area as it is dragged, to share, see onMark in map/view.ts. */
    onMark?: (mark: Mark | null) => void;
    /** The last spell effect on this map. Each new one plays, like a ping, see Spell. */
    spell?: Spell | null;
    /** A spell effect picked for this screen's area once let go, see SpellPicker.tsx. */
    onCast?: (mark: Mark, element: SpellElement) => void;
    /** Hears Hit on this screen's area, with the tokens in it that this screen shows. */
    onHit?: (ids: string[], area: Mark) => void;
    /** The lines drawn on the map, see Drawing. */
    drawings?: Drawing[];
    /** Hears this screen's line as it is drawn, see onDrawLine in map/view.ts. */
    onDrawLine?: (key: string, points: Point[], pen: Pen) => Promise<void> | void;
    /** How this screen's next line looks, see Pen. */
    pen?: Pen;
    /** Hears the lines the eraser went over. */
    onEraseDrawings?: (ids: string[]) => void;
    /** How the fog looks, see FogSettings. */
    fogSettings?: FogSettings;
    /** Whose fog this is, see setFogSource in map/view.ts. A phone is always live. */
    fogSource?: 'preview' | 'live';
    /** Credits the demo map's maker when it shows. Only the public demo does, see demoCredit. */
    credit?: boolean;
    /** The last attack or heal. Each new one plays, like a ping, see SharedHit. */
    hit?: SharedHit | null;
    /** The tokens picked for an attack or a heal, or null when not picking, see setTargets. */
    targets?: string[] | null;
    /** Who attacks while picking targets, to show each target's feet from, see setTargets. */
    attacker?: string | null;
    /** Hears a token pressed while picking targets. */
    onTarget?: (id: string) => void;
    /** The tokens picked with the Select tool in Edit, or null without it, see setSelection. */
    selection?: string[] | null;
    /** Hears what the Select tool picks now. */
    onSelect?: (ids: string[]) => void;
    /** What killed monsters left on the map, see Decal. */
    decals?: Decal[];
    /** Which blood shows, see BloodSettings. */
    blood?: BloodSettings;
    /** The session's game, which shapes a cone. */
    system?: GameSystem;
    /** The token whose turn it is in a fight, ringed, see Initiative. */
    turn?: string | null;
    /** Hears a right click on a token in play mode, with where on the page, to open its menu. */
    onTokenMenu?: (id: string, client: Point) => void;
    /** The same for a prop. */
    onPropMenu?: (id: string, client: Point) => void;
    /**
     * Hears a preset dragged from the library and let go over the map, see PresetLibrary.tsx, and
     * whether Alt was held to let it land on someone.
     */
    onPresetDrop?: (presetId: string, at: Point, stack: boolean) => void;
    /** Hears a monster dragged off the tray and let go over the map, see Tray.tsx, Alt as above. */
    onTrayDrop?: (tokenId: string, at: Point, stack: boolean) => void;
    /** Hears a prop picture dragged from the library and let go over the map, and whether Alt was held to place it freely. */
    onPropDrop?: (pictureId: string, at: Point, free: boolean) => void;
    /** Hears a press with the notes tool, where a note would be pinned. */
    onNote?: (at: Point) => void;
    /** What lies over the map and moves with it, like the note pins, see .ttrpg-pins. */
    overlay?: ReactNode;
}

/** What a preset tile carries while it is dragged, its id. */
export const presetDragType = 'application/x-ttrpg-preset';
/** What a monster on the tray carries while it is dragged, its id. */
export const trayDragType = 'application/x-ttrpg-tray';
/** What a prop picture carries while it is dragged from the library, its id. */
export const propDragType = 'application/x-ttrpg-prop';

/**
 * The map, filling the screen. Drawing, gestures and tools live in map/; this only mounts the
 * view and passes the props on. Created in an effect, because a canvas only exists in the
 * browser and the page is prerendered.
 */
export function MapCanvas({
    scenario,
    tokens,
    mode,
    tool,
    placing,
    wallSnap = 1,
    mist = null,
    fogEpoch,
    pending,
    frozen,
    peek,
    own = null,
    onTokenMove,
    onMonstersErase,
    onPathEnd,
    onCarry,
    onScenarioChange,
    onStats,
    onView,
    onToolCancel,
    onPathCancel,
    shared = null,
    onExplored,
    ping,
    onPing,
    onCall,
    gmColor,
    follow = false,
    drafts = noDrafts,
    onDraft,
    marks = noMarks,
    onMark,
    spell,
    onCast,
    onHit,
    drawings = noDrawings,
    onDrawLine,
    pen = defaultPen,
    onEraseDrawings,
    fogSettings = defaultFogSettings,
    fogSource = 'live',
    credit = false,
    hit,
    targets = null,
    attacker = null,
    onTarget,
    selection = null,
    onSelect,
    decals = noDecals,
    blood = defaultBlood,
    system = '5e',
    turn = null,
    onPresetDrop,
    onTrayDrop,
    onPropDrop,
    onTokenMenu,
    onPropMenu,
    onNote,
    overlay,
}: MapCanvasProps)
{
    const canvas = useRef<HTMLCanvasElement>(null);
    const view = useRef<MapView | null>(null);
    const layer = useRef<HTMLDivElement>(null);
    const weatherCanvas = useRef<HTMLCanvasElement>(null);
    const weatherView = useRef<WeatherView | null>(null);
    // Nothing but motion, so with reduced motion it is left out.
    const calm = useMediaQuery('(prefers-reduced-motion: reduce)');
    const weather = calm ? undefined : scenario.weather;
    const sky = calm ? 0 : cleanSky(scenario.sky);
    const hasWeather = weather !== undefined || sky !== 0;
    const intensity = cleanIntensity(scenario.weatherIntensity);
    // The view is made once, so it calls the latest handlers through these rather than the first.
    const tokenMoved = useEffectEvent((id: string, to: Point) => onTokenMove?.(id, to));
    const monstersErased = useEffectEvent((ids: string[]) => onMonstersErase?.(ids));
    const scenarioChanged = useEffectEvent((next: Scenario) => onScenarioChange?.(next));
    const pathEnded = useEffectEvent((move: PendingMove) => onPathEnd?.(move));
    const carryChanged = useEffectEvent((id: string | null) => onCarry?.(id));
    const measured = useEffectEvent((stats: FrameStats) => onStats?.(stats));
    const viewed = useEffectEvent((center: Point) => onView?.(center));
    const noted = useEffectEvent((at: Point) => onNote?.(at));
    const toolCancelled = useEffectEvent(() => onToolCancel?.());
    const pathCancelled = useEffectEvent(() => onPathCancel?.());
    const explored = useEffectEvent((fog: SharedFog, forget?: boolean) => onExplored?.(fog, forget));
    const pinged = useEffectEvent((at: Point) => onPing?.(at));
    const callColor = useEffectEvent(() => (onCall && gmColor) || null);
    const gmRing = useEffectEvent(() => gmColor);
    const called = useEffectEvent((at: Point) => onCall?.(at));
    const flashed = useEffectEvent((next: Ping) =>
    {
        if (follow && next.call)
            view.current?.follow(next, next.color);
        else
            view.current?.ping(next, next.color);

    });
    const drafted = useEffectEvent((id: string, points: Point[] | null, feet: number) => onDraft?.(id, points, feet));
    const markedOut = useEffectEvent((mark: Mark | null) => onMark?.(mark));
    const lineDrawn = useEffectEvent((key: string, points: Point[], used: Pen) => onDrawLine?.(key, points, used));
    const drawingsErased = useEffectEvent((ids: string[]) => onEraseDrawings?.(ids));
    const targeted = useEffectEvent((id: string) => onTarget?.(id));
    const selected = useEffectEvent((ids: string[]) => onSelect?.(ids));
    const menuOpened = useEffectEvent((id: string, client: Point) =>
    {
        onTokenMenu?.(id, client);

        return Boolean(onTokenMenu);
    });
    const propMenuOpened = useEffectEvent((id: string, client: Point) =>
    {
        onPropMenu?.(id, client);

        return Boolean(onPropMenu);
    });
    // The last ping and hit seen, to tell a new one from the one already there.
    const lastPing = useRef<Ping | null | undefined>(undefined);
    const lastHit = useRef<SharedHit | null | undefined>(undefined);
    const lastSpell = useRef<Spell | null | undefined>(undefined);
    // This screen's ruler or area kept once let go, which the spell picker sits on, see onDrawn in map/view.ts.
    const [drawn, setDrawn] = useState<Mark | null>(null);

    useEffect(() =>
    {
        if (!canvas.current)
            return;

        const created = createMapView(canvas.current, {
            onTokenMove: (id, to) => tokenMoved(id, to),
            onMonstersErase: (ids) => monstersErased(ids),
            onScenarioChange: (next) => scenarioChanged(next),
            onPathEnd: (move) => pathEnded(move),
            onCarry: (id) => carryChanged(id),
            onStats: (stats) => measured(stats),
            onView: (center) => viewed(center),
            // Straight onto the layer, as a render every frame would be far too slow.
            onCamera: (camera) =>
            {
                layer.current?.style.setProperty('--map-x', `${camera.x}px`);
                layer.current?.style.setProperty('--map-y', `${camera.y}px`);
                layer.current?.style.setProperty('--map-zoom', String(camera.zoom));
                weatherView.current?.follow(camera);
            },
            onNote: (at) => noted(at),
            onToolCancel: () => toolCancelled(),
            onPathCancel: () => pathCancelled(),
            onExplored: (fog, forget) => explored(fog, forget),
            onPing: (at) => pinged(at),
            callColor: () => callColor(),
            gmColor: () => gmRing(),
            onCall: (at) => called(at),
            onDraft: (id, points, feet) => drafted(id, points, feet),
            onMark: (mark) => markedOut(mark),
            onDrawn: (mark) => setDrawn(mark),
            onDrawLine: (key, points, used) => lineDrawn(key, points, used),
            onEraseDrawings: (ids) => drawingsErased(ids),
            onTarget: (id) => targeted(id),
            onSelect: (ids) => selected(ids),
            onTokenMenu: (id, client) => menuOpened(id, client),
            onPropMenu: (id, client) => propMenuOpened(id, client),
        });

        view.current = created;

        return () =>
        {
            created.destroy();
            view.current = null;
        };
    }, []);

    // The effects below run after the one above on mount, so the view is there to take them.
    useEffect(() =>
    {
        view.current?.setScenario(scenario);
    }, [scenario]);

    useEffect(() =>
    {
        if (!weatherCanvas.current || !hasWeather)
            return;

        const created = createWeather(weatherCanvas.current, weather);

        weatherView.current = created;

        return () =>
        {
            created?.destroy();
            weatherView.current = null;
        };
    }, [scenario.id, weather, hasWeather]);

    // Apart from the effect above, so moving a slider never restarts it.
    useEffect(() =>
    {
        weatherView.current?.setAmounts(intensity, sky);
    }, [scenario.id, weather, hasWeather, sky, intensity]);

    // Another map: the server keeps only the last ping and hit, and sends them while their map is
    // played, so coming back would bring an old one back as if new. What is there then is old
    // news. Before the ping and hit effects, which may take a new value in the same render.
    useEffect(() =>
    {
        lastPing.current = undefined;
        lastHit.current = undefined;
        lastSpell.current = undefined;
    }, [scenario.id]);

    // Another map fades in rather than cutting, timed like a screen, see the motion in
    // styles/ttrpg.css. Only a fade, so it stays with reduced motion.
    const shownMap = useRef(scenario.id);

    useEffect(() =>
    {
        if (!canvas.current || shownMap.current === scenario.id)
            return;

        const style = getComputedStyle(canvas.current);

        shownMap.current = scenario.id;
        canvas.current.animate({ opacity: [0, 1] }, { duration: parseFloat(style.getPropertyValue('--ttrpg-slow')), easing: style.getPropertyValue('--ttrpg-ease') });
    }, [scenario.id]);

    useEffect(() =>
    {
        view.current?.setTokens(tokens);
    }, [tokens]);

    useEffect(() =>
    {
        view.current?.setMode(mode);
    }, [mode]);

    useEffect(() =>
    {
        view.current?.setTool(tool, placing, wallSnap, mist);
    }, [tool, placing, wallSnap, mist]);

    useEffect(() =>
    {
        view.current?.setPending(pending);
    }, [pending]);

    useEffect(() =>
    {
        view.current?.setFrozen(frozen);
    }, [frozen]);

    useEffect(() =>
    {
        view.current?.setPeek(peek);
    }, [peek]);

    useEffect(() =>
    {
        view.current?.setOwn(own);
    }, [own]);

    // Before the shared fog: a switch to live forgets the preview first, then takes the party's.
    // The ping and hit there then are old news too, so the next ones seen are where counting starts.
    useEffect(() =>
    {
        view.current?.setFogSource(fogSource);
        lastPing.current = undefined;
        lastHit.current = undefined;
        lastSpell.current = undefined;
    }, [fogSource]);

    useEffect(() =>
    {
        view.current?.setShared(shared);
    }, [shared]);

    useEffect(() =>
    {
        if (ping === undefined)
            return;

        if (lastPing.current !== undefined && ping && ping.at !== lastPing.current?.at)
            flashed(ping);

        lastPing.current = ping;
    }, [ping]);

    useEffect(() =>
    {
        if (hit === undefined)
            return;

        if (lastHit.current !== undefined && hit && hit.at !== lastHit.current?.at)
            view.current?.hit(hit);

        lastHit.current = hit;
    }, [hit]);

    useEffect(() =>
    {
        if (spell === undefined)
            return;

        if (lastSpell.current !== undefined && spell && spell.at !== lastSpell.current?.at)
            view.current?.cast(spell);

        lastSpell.current = spell;
    }, [spell]);

    useEffect(() =>
    {
        view.current?.setTargets(targets, attacker);
    }, [targets, attacker]);

    useEffect(() =>
    {
        view.current?.setSelection(selection);
    }, [selection]);

    useEffect(() =>
    {
        view.current?.setBlood(blood);
    }, [blood]);

    useEffect(() =>
    {
        view.current?.setSystem(system);
    }, [system]);

    useEffect(() =>
    {
        view.current?.setTurn(turn);
    }, [turn]);

    // Again for another map, which drops the old map's decals, see setScenario in map/view.ts.
    useEffect(() =>
    {
        view.current?.setDecals(decals);
    }, [decals, scenario.id]);

    useEffect(() =>
    {
        view.current?.setDrafts(drafts);
    }, [drafts]);

    useEffect(() =>
    {
        view.current?.setMarks(marks);
    }, [marks]);

    useEffect(() =>
    {
        view.current?.setDrawings(drawings);
    }, [drawings]);

    useEffect(() =>
    {
        view.current?.setPen(pen);
    }, [pen]);

    useEffect(() =>
    {
        view.current?.setFogSettings(fogSettings);
    }, [fogSettings]);

    useEffect(() =>
    {
        if (fogEpoch > 0)
            view.current?.resetFog();

    }, [fogEpoch]);

    return (
        <>
            <canvas
                ref={canvas}
                className="ttrpg-map"
                aria-label={`Battle map: ${scenario.name}`}
                onDragOver={(event) =>
                {
                    const { types } = event.dataTransfer;
                    const carried = carrying();

                    const takes = (onPresetDrop && types.includes(presetDragType)) || (onTrayDrop && types.includes(trayDragType)) || (onPropDrop && types.includes(propDragType));

                    if (!takes)
                        return;

                    event.preventDefault();

                    if (!carried || !view.current)
                        return;

                    const at = view.current.worldAt({ x: event.clientX, y: event.clientY });

                    // What it carries as it would land, under the pointer, see map/view.ts.
                    if ('src' in carried)
                        view.current.setPropGhost(newProp(carried, scenario.grid, at, event.altKey));
                    else
                        view.current.setGhost({ monster: carried, at, stack: event.altKey });

                }}
                onDragLeave={() =>
                {
                    view.current?.setGhost(null);
                    view.current?.setPropGhost(null);
                }}
                onDrop={(event) =>
                {
                    view.current?.setGhost(null);
                    view.current?.setPropGhost(null);

                    const presetId = event.dataTransfer.getData(presetDragType);
                    const tokenId = event.dataTransfer.getData(trayDragType);
                    const pictureId = event.dataTransfer.getData(propDragType);
                    const at = view.current?.worldAt({ x: event.clientX, y: event.clientY });

                    if (!at)
                        return;

                    if (onPresetDrop && presetId)
                    {
                        event.preventDefault();
                        onPresetDrop(presetId, at, event.altKey);
                    }
                    else if (onTrayDrop && tokenId)
                    {
                        event.preventDefault();
                        onTrayDrop(tokenId, at, event.altKey);
                    }
                    else if (onPropDrop && pictureId)
                    {
                        event.preventDefault();
                        onPropDrop(pictureId, at, event.altKey);
                    }
                }}
            />
            {/* Keyed on the map too, so each map's weather fades out and in with it, see useLeaving in
                Shell.tsx. */}
            {hasWeather && <canvas key={`${scenario.id} ${weather}`} ref={weatherCanvas} className="ttrpg-weather" aria-hidden="true" />}
            <div ref={layer} className="ttrpg-pins">
                {overlay}
                {onCast && drawn && drawn.kind !== 'ruler' && (
                    <SpellPicker
                        mark={drawn}
                        onCast={(element) =>
                        {
                            onCast(drawn, element);
                            view.current?.forgetDrawn();
                        }}
                        onHit={
                            onHit
                                ? () =>
                                {
                                    onHit(view.current?.tokensIn(drawn) ?? [], drawn);
                                    view.current?.forgetDrawn();
                                }
                                : undefined
                        }
                    />
                )}
            </div>
            {/* The demo's picture is free to use with attribution, so the public demo credits its
                maker. Sessions are played in private, so the example session and its copies
                show the map alone. */}
            {credit && scenario.background === demoScenario.background && (
                <a href={demoCredit.url} className="ttrpg-credit" target="_blank" rel="noreferrer">
                    {demoCredit.text}
                </a>
            )}
        </>
    );
}
