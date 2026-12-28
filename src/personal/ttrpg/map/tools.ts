import type { Drawing, GameSystem, Grid, Mark, Mist, Point, Prop, PropPicture, Scenario, Token, Wall } from '../types';

import { danger, door as doorColour, faded, glass, ground, highlight, ink } from './colours.ts';
import { nextDoor, toggleDoor, withoutLock } from './doors.ts';
import { drawingsAt, drawLine, extendLine, maxDrawingPoints, penWidths } from './drawings.ts';
import { boxOf, closestOnSegment, distance, distanceToSegment, lerp, onMap, segmentsTouch, type Area } from './geometry.ts';
import type { MistLook } from './fog.ts';
import { cellAt, cellCenter, cellLine, nearestCorner, snapPoint } from './grid.ts';
import { lineFeet, pathFeet, withRise } from './path.ts';
import { fromLocal, newProp, propAt, propCorners, propHandles, snapCenter, snapSize } from './props.ts';
import { drawDoorBadge, drawDoorIcon, doorSpot, drawPill, drawRoute, paintArea, tokenRadius, wallParts } from './render.ts';
import { anchorAt, cellsAcross, footprint } from './size.ts';
import { regridSpawn } from './spawn.ts';
import { insidePolygon, sightSegments, visibilityPolygon } from './visibility.ts';

import { pictureSrc } from '../services/config.ts';
import { confirmAction } from '../services/confirm.ts';

/*
 * The editor's tools. Each one gets the pointer in world pixels and hands back a changed
 * scenario through `change`, so the page that owns the scenario decides what happens to it:
 * history, saving, showing it. Without a tool, or when a tool turns a press down, the map pans
 * and tokens drag as usual, see map/view.ts.
 */

export type ToolId =
    | 'select'
    | 'pick'
    | 'walls'
    | 'rings'
    | 'erase'
    | 'doors'
    | 'windows'
    | 'spawn'
    | 'align'
    | 'line-up'
    | 'props'
    | 'monsters'
    | 'open-doors'
    | 'try-doors'
    | 'measure'
    | 'line'
    | 'area'
    | 'cone'
    | 'reveal'
    | 'reveal-circle'
    | 'hide'
    | 'hide-circle'
    | 'mist'
    | 'mist-circle'
    | 'notes'
    | 'draw'
    | 'rub-out';

/** The tools that need no panel. */
const bare: ToolId[] = ['select', 'erase', 'spawn'];

/** What stands above the bar on a phone: the map list, the open tool's panel or the tray. */
export type Sheet = 'map' | 'tool' | 'tray';

/** The sheet in sight, none for a tool without a panel. */
export function sheetFor(sheet: Sheet | null, tool: ToolId): Sheet | null
{
    return sheet === 'tool' && bare.includes(tool) ? null : sheet;
}

/**
 * Hands a changed scenario back. A drag passes final false while it moves, which only shows
 * the change, and final true once on release, which keeps it as one step to undo.
 */
export type Change = (next: Scenario, final?: boolean) => void;

/**
 * Hears what Reveal uncovers, a polygon or a circle, as a polygon in world pixels, and whether it hides
 * it again instead. The mist tool draws with Reveal's, and adds the shape to the scenario.
 */
export type Reveal = (polygon: Point[], hide: boolean, scenario: Scenario) => void;

/**
 * Hears a ruler or an area as it is dragged, to show on every screen, and null once let go, with
 * the mark as it was let go, which a spell effect can be cast in, see onDrawn in map/view.ts.
 */
export type ShareMark = (mark: Mark | null, left?: Mark) => void;

/** What the draw tool and its eraser work with, see map/drawings.ts, and the ruler's colour. */
export interface Sketching
{
    /** Hears this screen's line by its key as it grows, and once more with final when let go, which may say it failed. */
    share: (key: string, points: Point[], final: boolean) => Promise<void> | void;
    erase: (ids: string[]) => void;
    /** Every line on the map now, read at each move. */
    drawings: () => Drawing[];
    /** How this screen's own line looks while it is drawn: its pen, or its player's ring or the GM's colour. */
    look: () => { colour: string; width: number };
    /** This screen's own colour, its player's ring or the GM's, for its ruler. */
    ring: () => string;
}

const noSketching: Sketching = { share: () => {}, erase: () => {}, drawings: () => [], look: () => ({ colour: ink, width: penWidths.start }), ring: () => ink };

/** Hands on the doors in play: which are in reach, all of them for the GM, and a player trying one. */
export interface DoorTrying
{
    reaches: (door: Wall) => boolean;
    go: (door: Wall) => void;
}

/** One pointer event, as a tool sees it. */
export interface ToolPointer
{
    world: Point;
    /** Alt is held, or a finger was still before it dragged: place freely rather than on the grid. */
    free: boolean;
    /** Shift is held: keep a line at 0, 45 or 90 degrees. */
    straight?: boolean;
    /** Screen pixels per world pixel, so hit areas feel the same size at any zoom. */
    zoom: number;
    scenario: Scenario;
    /** Whether the players see a spot or have seen it, or the GM is peeking. True without fog. */
    seen: (point: Point) => boolean;
    /** The screen shows what the players see, so a hidden door is a plain wall. */
    asPlayers?: boolean;
    /** The monsters on this screen, which the erase tool takes too. */
    monsters?: Token[];
    /** The session's game, which shapes a cone, see drawMark. */
    system: GameSystem;
    /** A finger rather than a mouse, which hides what is under it. */
    touch?: boolean;
    /** A token is under the pointer, which a press drags before a prop under it. */
    onToken?: boolean;
    /** That token's height, which the ruler counts, see withRise. */
    elevation?: number;
}

/** What finding the wall under a pointer needs. */
type WallPointer = Pick<ToolPointer, 'world' | 'zoom' | 'scenario' | 'seen' | 'asPlayers' | 'touch' | 'onToken'>;

/** Hears the monsters the erase tool took, once the GM said yes, see eraseTool. */
export type EraseMonsters = (ids: string[]) => void;

export interface MapTool
{
    /**
     * Read again after every move, so it can follow what is under the pointer. Empty leaves the
     * stylesheet's open hand, for where a press pans, see .ttrpg-map in styles/ttrpg.css.
     */
    readonly cursor: string;
    /** True when the tool takes this press; otherwise it pans or drags a token. */
    down: (pointer: ToolPointer) => boolean;
    /** While pressed, and while hovering with a mouse. */
    move: (pointer: ToolPointer, pressed: boolean) => void;
    up?: (pointer: ToolPointer) => void;
    /** True when the tool used the key. */
    key?: (key: string, scenario: Scenario) => boolean;
    /**
     * A right click: drops what is half done, like a chain of walls or a box being dragged, and
     * true when there was something. False, or no cancel at all, leaves the page to put the tool
     * away, see map/view.ts.
     */
    cancel?: () => boolean;
    /** Works by clicks alone, so a finger that drags pans the map instead. */
    readonly taps?: boolean;
    /** A finger dragging it needs to see what it covers, so the magnifier shows, see map/view.ts. */
    readonly precise?: boolean;
    /** The exact point the magnifier marks. Without one, or null, it is the finger's own spot. */
    spot?: (scenario: Scenario, zoom: number) => Point | null;
    /** A finger held still and then aimed lets go here: a circle's middle, whose edge comes next. */
    pin?: (pointer: ToolPointer) => void;
    /** A finger that showed where it would land is gone, so its preview goes too. */
    leave?: () => void;
    /** How many corners a wall chain or a shape half drawn has, 0 for none, see ShapeBar.tsx. */
    busy?: () => number;
    /** The ruler or area being dragged, whose tokens map/view.ts rings. */
    mark?: () => Mark | null;
    /** Previews over the map, in world pixels. */
    draw: (ctx: CanvasRenderingContext2D, zoom: number, scenario: Scenario) => void;
}

/** How close a click has to be to a wall to hit it, in screen pixels. */
const reach = 10;

/** A box or a line being dragged, from where the press started to the pointer. */
interface Drag
{
    start: Point;
    end: Point;
}

/**
 * The end of a wall near the pointer, or, placing freely, the nearest spot on a wall, so a new
 * wall joins the old ones exactly, with no gap for light to slip through. Snapped to the grid, a
 * spot along a wall would pull the click off its grid point, so only the ends count there.
 */
function wallJoint({ world, zoom, scenario }: ToolPointer, exact: boolean): Point | null
{
    let joint: Point | null = null;
    let gap = reach / zoom;
    const consider = (spot: Point) =>
    {
        if (distance(world, spot) > gap)
            return;

        joint = spot;
        gap = distance(world, spot);
    };

    for (const wall of scenario.walls)
    {
        consider({ x: wall.x1, y: wall.y1 });
        consider({ x: wall.x2, y: wall.y2 });
    }

    if (exact && !joint)
    {
        for (const wall of scenario.walls)
            consider(closestOnSegment(world, { x: wall.x1, y: wall.y1 }, { x: wall.x2, y: wall.y2 }));

    }

    return joint;
}

/**
 * Where a click lands: on a wall it joins, else the nearest snap point, steps per cell side, see
 * snapPoint in map/grid.ts. The exact spot with Alt, with snapping off (0) or without a grid.
 * Pulled inside the map, so no wall ends beyond its edge.
 */
function cornerPoint(pointer: ToolPointer, steps: number): Point
{
    const { world, free, scenario } = pointer;
    const exact = free || steps === 0 || scenario.grid.type === 'none';

    return onMap(scenario, wallJoint(pointer, exact) ?? (exact ? world : snapPoint(scenario.grid, world, steps)));
}

/** The middle of the cell under the pointer, or the exact spot with Alt or without a grid. */
function cellPoint({ world, free, scenario }: ToolPointer): Point
{
    const { grid } = scenario;

    return free || grid.type === 'none' ? world : cellCenter(grid, cellAt(grid, world));
}

function wallNear(pointer: WallPointer, only: (wall: Wall) => boolean = () => true, within = reach)
{
    let nearest: Wall | undefined;
    let best = within / pointer.zoom;

    for (const wall of pointer.scenario.walls)
    {
        const gap = distanceToSegment(
            pointer.world,
            { x: wall.x1, y: wall.y1 },
            { x: wall.x2, y: wall.y2 },
        );

        if (only(wall) && gap <= best)
        {
            nearest = wall;
            best = gap;
        }
    }

    return nearest;
}

function replaceWall(scenario: Scenario, wall: Wall): Scenario
{
    return { ...scenario, walls: scenario.walls.map((other) => (other.id === wall.id ? wall : other)) };
}

function strokeWall(ctx: CanvasRenderingContext2D, wall: Pick<Wall, 'x1' | 'y1' | 'x2' | 'y2'>, colour: string, width: number)
{
    ctx.beginPath();
    ctx.moveTo(wall.x1, wall.y1);
    ctx.lineTo(wall.x2, wall.y2);
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.stroke();
}

/** A prop's outline, turned with it, with a faint fill so a big one reads as one thing. */
function strokeProp(ctx: CanvasRenderingContext2D, prop: Prop, colour: string, width: number)
{
    ctx.beginPath();
    propCorners(prop).forEach((corner, index) =>
        index === 0 ? ctx.moveTo(corner.x, corner.y) : ctx.lineTo(corner.x, corner.y),
    );
    ctx.closePath();
    ctx.fillStyle = faded(colour, 0.2);
    ctx.fill();
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.stroke();
}

/**
 * A prop about to land, faded, in its dashed outline: placed with clicks, see propTool, or dragged
 * from the library, see setPropGhost in map/view.ts. The outline alone until its picture loads.
 */
export function drawPropGhost(ctx: CanvasRenderingContext2D, prop: Prop, picture: CanvasImageSource | null, zoom: number)
{
    const { x, y, width, height } = prop;

    if (picture)
    {
        ctx.globalAlpha = 0.6;
        ctx.drawImage(picture, x - width / 2, y - height / 2, width, height);
        ctx.globalAlpha = 1;
    }

    ctx.setLineDash([6 / zoom, 4 / zoom]);
    ctx.strokeStyle = highlight;
    ctx.lineWidth = 1.5 / zoom;
    ctx.strokeRect(x - width / 2, y - height / 2, width, height);
    ctx.setLineDash([]);
}

function dot(ctx: CanvasRenderingContext2D, at: Point, radius: number, colour: string)
{
    ctx.beginPath();
    ctx.arc(at.x, at.y, radius, 0, Math.PI * 2);
    ctx.fillStyle = colour;
    ctx.fill();
}

/** The dashed outline of a dragged box, with a faint fill when it marks an area. */
export function drawBox(ctx: CanvasRenderingContext2D, { start, end }: Drag, zoom: number, colour: string, fill = false)
{
    if (fill)
    {
        ctx.fillStyle = faded(colour, 0.14);
        ctx.fillRect(start.x, start.y, end.x - start.x, end.y - start.y);
    }

    ctx.setLineDash([6 / zoom, 4 / zoom]);
    ctx.strokeStyle = colour;
    ctx.lineWidth = 2 / zoom;
    ctx.strokeRect(start.x, start.y, end.x - start.x, end.y - start.y);
    ctx.setLineDash([]);
}

/**
 * Click, click, click for a chain of walls on the snap points.
 * Clicking the last point again, a double click or Esc ends the chain. By finger Done does too, and Cancel takes it away, see ShapeBar.tsx.
 */
function wallTool(change: Change, snap: number): MapTool
{
    let last: Point | null = null;
    let hover: Point | null = null;
    /** The walls of this chain. */
    let chain: string[] = [];

    return {
        taps: true,
        cursor: 'crosshair',
        down: (pointer) =>
        {
            const point = cornerPoint(pointer, snap);

            // Off the grid a finger never lands on the same spot twice. On it, near could be the next point.
            const exact = pointer.free || snap === 0 || pointer.scenario.grid.type === 'none';

            if (last && distance(last, point) * pointer.zoom < (pointer.touch && exact ? reach : 4))
            {
                last = null;

                return true;
            }

            if (last)
            {
                const wall: Wall = {
                    id: crypto.randomUUID(),
                    x1: last.x,
                    y1: last.y,
                    x2: point.x,
                    y2: point.y,
                    blocksSight: true,
                    blocksMove: true,
                };

                chain.push(wall.id);
                change({ ...pointer.scenario, walls: [...pointer.scenario.walls, wall] });
            }
            else
                chain = [];

            last = point;

            return true;
        },
        move: (pointer) =>
        {
            hover = cornerPoint(pointer, snap);
        },
        spot: () => hover,
        leave: () =>
        {
            hover = null;
        },
        busy: () => (last ? 1 : 0),
        key: (key, scenario) =>
        {
            if (!['Escape', 'Done', 'Cancel'].includes(key) || !last)
                return false;

            if (key === 'Cancel' && chain.length > 0)
                change({ ...scenario, walls: scenario.walls.filter((wall) => !chain.includes(wall.id)) });

            last = null;

            return true;
        },
        cancel: () =>
        {
            if (!last)
                return false;

            last = null;

            return true;
        },
        draw: (ctx, zoom) =>
        {
            if (last && hover)
            {
                ctx.setLineDash([8 / zoom, 6 / zoom]);
                strokeWall(
                    ctx,
                    { x1: last.x, y1: last.y, x2: hover.x, y2: hover.y },
                    highlight,
                    3 / zoom,
                );
                ctx.setLineDash([]);
            }

            if (last)
                dot(ctx, last, 5 / zoom, highlight);

            if (hover)
                dot(ctx, hover, 4 / zoom, ink);

        },
    };
}

/**
 * A ring's middle: the middle of the cell under the pointer or the nearest snap point, whichever
 * is closer, so a tree sits in its cell or between four. The exact spot with Alt, with snapping
 * off (0) or without a grid.
 */
function ringCenter(pointer: ToolPointer, steps: number): Point
{
    const { world, free, scenario } = pointer;
    const { grid } = scenario;

    if (free || steps === 0 || grid.type === 'none')
        return onMap(scenario, world);

    const middle = cellCenter(grid, cellAt(grid, world));
    const corner = snapPoint(grid, world, steps);

    return onMap(scenario, distance(middle, world) < distance(corner, world) ? middle : corner);
}

/** Evenly spaced points round a circle, the corners of the polygon that stands in for it. */
function circlePoints(center: Point, radius: number, count: number): Point[]
{
    return Array.from({ length: count }, (_, index) =>
    {
        const angle = (index / count) * Math.PI * 2;

        return { x: center.x + Math.cos(angle) * radius, y: center.y + Math.sin(angle) * radius };
    });
}

/** A ring's walls, short enough that it reads as round: 12 for a small tree, up to 32. */
function ringWalls(center: Point, radius: number, cell: number): Wall[]
{
    const ring = crypto.randomUUID();
    const points = circlePoints(center, radius, Math.min(32, Math.max(12, Math.ceil((radius / cell) * 16))));

    return points.map((a, index) =>
    {
        const b = points[(index + 1) % points.length];

        return { id: crypto.randomUUID(), x1: a.x, y1: a.y, x2: b.x, y2: b.y, blocksSight: true, blocksMove: true, ring };
    });
}

interface Circle
{
    center: Point;
    radius: number;
}

interface CircleShape
{
    centerAt: (pointer: ToolPointer) => Point;
    radiusAt: (pointer: ToolPointer, center: Point) => number;
    done: (circle: Circle, pointer: ToolPointer) => void;
    draw: (ctx: CanvasRenderingContext2D, circle: Circle, zoom: number, scenario: Scenario) => void;
    /** Its middle snaps, so a mouse sees where it would land. */
    snaps?: boolean;
}

/**
 * A circle dragged from its middle out to its edge. A finger that is held still first aims the
 * middle, off the grid, and pins it on letting go. The next drag sets the edge.
 */
function circleTool({ centerAt, radiusAt, done, draw, snaps = false }: CircleShape): MapTool
{
    let drag: Circle | null = null;
    let pinned: Point | null = null;
    let hover: Point | null = null;
    /** Where the pointer drags, for the edge under it. */
    let at: Point | null = null;

    const drop = () =>
    {
        const had = drag !== null || pinned !== null;

        drag = null;
        pinned = null;

        return had;
    };

    const reached = (pointer: ToolPointer, center: Point): Circle =>
        ({ center, radius: radiusAt(pinned ? { ...pointer, free: true } : pointer, center) });

    return {
        cursor: 'crosshair',
        precise: true,
        down: (pointer) =>
        {
            drag = reached(pointer, pinned ?? centerAt(pointer));

            return true;
        },
        move: (pointer, pressed) =>
        {
            hover = snaps || pointer.touch ? centerAt(pointer) : null;
            at = pointer.world;

            if (pressed && drag)
                drag = reached(pointer, drag.center);

        },
        up: (pointer) =>
        {
            if (drag)
                done(drag, pointer);

            drop();
        },
        pin: (pointer) =>
        {
            pinned = centerAt(pointer);
        },
        spot: () =>
        {
            if (!drag || !at)
                return hover;

            const { center, radius } = drag;
            const far = distance(center, at);

            return far > 0 ? { x: center.x + ((at.x - center.x) * radius) / far, y: center.y + ((at.y - center.y) * radius) / far } : center;
        },
        leave: () =>
        {
            hover = null;
        },
        // Two while its middle waits for an edge, see ShapeBar.tsx.
        busy: () => (drag ? 1 : pinned ? 2 : 0),
        key: (key) => ['Escape', 'Cancel'].includes(key) && pinned !== null && drop(),
        cancel: () =>
        {
            // A second finger that drops the edge leaves the middle where it was pinned.
            if (!drag)
                return drop();

            drag = null;

            return true;
        },
        draw: (ctx, zoom, scenario) =>
        {
            if (drag)
                draw(ctx, drag, zoom, scenario);
            else if (hover)
                dot(ctx, hover, 4 / zoom, ink);

            if (pinned && !drag)
                dot(ctx, pinned, 5 / zoom, highlight);

        },
    };
}

/**
 * Round walls, for trees and pillars: press on the middle and drag out to the edge. The edge
 * snaps to steps of half a cell side divided by the snap, so a one cell tree is one drag.
 */
function ringTool(change: Change, snap: number): MapTool
{
    return circleTool({
        snaps: true,
        centerAt: (pointer) => ringCenter(pointer, snap),
        radiusAt: ({ world, free, scenario }, center) =>
        {
            const raw = distance(center, world);

            if (free || snap === 0 || scenario.grid.type === 'none')
                return raw;

            const step = scenario.grid.size / (2 * snap);

            return Math.max(step, Math.round(raw / step) * step);
        },
        done: ({ center, radius }, { scenario, zoom }) =>
        {
            // A ring too small to see on screen was a slip, not a tree.
            if (radius * zoom < 4)
                return;

            const walls = ringWalls(center, radius, scenario.grid.size);

            change({ ...scenario, walls: [...scenario.walls, ...walls] });
        },
        draw: (ctx, { center, radius }, zoom) =>
        {
            ctx.beginPath();
            ctx.arc(center.x, center.y, radius, 0, Math.PI * 2);
            ctx.setLineDash([8 / zoom, 6 / zoom]);
            ctx.strokeStyle = highlight;
            ctx.lineWidth = 3 / zoom;
            ctx.stroke();
            ctx.setLineDash([]);
            dot(ctx, center, 5 / zoom, highlight);
        },
    });
}

/** The walls a wall goes with: its whole ring, or only itself. */
function withRing(walls: Wall[], wall: Wall): Wall[]
{
    return wall.ring ? walls.filter((other) => other.ring === wall.ring) : [wall];
}

/**
 * Whether the players see a wall, or saw it. Tested just off either side, as sight stops right at
 * a closed door, so the door itself sits on the edge of what is seen, and at three spots along it, as
 * a corner may hide its middle.
 */
export function wallSeen(seen: ToolPointer['seen'], wall: Wall): boolean
{
    const length = Math.hypot(wall.x2 - wall.x1, wall.y2 - wall.y1) || 1;
    const side = { x: ((wall.y1 - wall.y2) / length) * 4, y: ((wall.x2 - wall.x1) / length) * 4 };

    return [0.5, 0.2, 0.8].some((part) =>
    {
        const spot = lerp({ x: wall.x1, y: wall.y1 }, { x: wall.x2, y: wall.y2 }, part);

        return [1, -1].some((sign) => seen({ x: spot.x + side.x * sign, y: spot.y + side.y * sign }));
    });
}

/** Whether a press is on the icon of a door or window. */
export function onDoorIcon({ world, zoom, scenario }: Pick<WallPointer, 'world' | 'zoom' | 'scenario'>, wall: Wall): boolean
{
    const { at, radius } = doorSpot(wall, scenario.grid.size, zoom);

    return wall.door !== undefined && distance(world, at) <= radius;
}

/**
 * The wall a press means. A finger is far less exact, but on a token beside a door it means the token,
 * unless it is right on the door's icon.
 */
function wallUnder(pointer: WallPointer, only: (wall: Wall) => boolean): Wall | undefined
{
    const pressable = (wall: Wall) => only(wall) && !(pointer.asPlayers && wall.door?.hidden) && wallSeen(pointer.seen, wall);

    return pointer.scenario.walls.find((wall) => onDoorIcon(pointer, wall) && pressable(wall)) ?? wallNear(pointer, pressable, pointer.touch && !pointer.onToken ? 24 : reach);
}

/** The door or window a press means, whose menu a right click or a long press opens, see map/view.ts. */
export function doorUnder(pointer: WallPointer): Wall | undefined
{
    return wallUnder(pointer, (wall) => wall.door !== undefined);
}

/**
 * Tools that act on the wall under the pointer and show which one that is. A press away from
 * any wall pans as usual.
 */
function wallClickTool(
    only: (wall: Wall) => boolean,
    act: (wall: Wall) => Wall,
    label: (wall: Wall) => string,
    change: Change,
): MapTool
{
    let hover: Wall | undefined;
    /** Where the pointer is, so the label sits beside it rather than under the finger. */
    let at: Point | null = null;
    /** Players have an icon and no line, see drawDoorIcon. */
    let asPlayers = false;
    /** The wall pressed last, until the pointer leaves it: only then a player is told it is locked. */
    let tried: string | undefined;

    return {
        taps: true,
        get cursor()
        {
            return hover ? 'var(--ttrpg-pointer)' : '';
        },
        down: (pointer) =>
        {
            const wall = wallUnder(pointer, only);

            if (!wall)
                return false;

            // Stays on the wall as it is now, so the label already says what the next click does.
            hover = act(wall);
            tried = wall.id;

            if (hover !== wall)
                change(replaceWall(pointer.scenario, hover));

            return true;
        },
        move: (pointer) =>
        {
            // A door in the fog stays out of reach, or a hover would give away where it is.
            hover = wallUnder(pointer, only);
            at = pointer.world;
            asPlayers = pointer.asPlayers ?? false;

            if (hover?.id !== tried)
                tried = undefined;
        },
        leave: () =>
        {
            hover = undefined;
            tried = undefined;
        },
        draw: (ctx, zoom, { grid, walls }) =>
        {
            if (!hover || !at)
                return;

            // A soft glow under a crisp line, a dot at each end, and what a click does.
            const colour = hover.door?.window ? glass : doorColour;

            for (const [from, to] of asPlayers ? [] : wallParts(hover))
            {
                const part = { x1: from.x, y1: from.y, x2: to.x, y2: to.y };

                ctx.save();
                ctx.shadowColor = colour;
                ctx.shadowBlur = 16 / zoom;
                strokeWall(ctx, part, faded(colour, 0.35), 14 / zoom);
                ctx.restore();
                strokeWall(ctx, part, colour, 4 / zoom);
                // Smaller on a short end, or its two dots would run into each other.
                const size = Math.min(4.5 / zoom, distance(from, to) * 0.3);

                dot(ctx, from, size, ink);
                dot(ctx, to, size, ink);
            }

            const marked = walls.find((wall) => wall.id === hover?.id && wall.door);

            // Again, as the glow went over it.
            if (marked && asPlayers)
                drawDoorIcon(ctx, withoutLock(marked), grid.size, zoom, true);
            else if (marked)
                drawDoorBadge(ctx, marked, grid.size, zoom, true);

            drawPill(ctx, label(asPlayers && hover.id !== tried ? withoutLock(hover) : hover), at, zoom, faded(ground, 0.9));
        },
    };
}

/** What keeps a door or window shut for a click. Undefined for one that opens. */
function shutLabel({ door }: Wall): string | undefined
{
    if (!door?.locked && !door?.hidden)
        return undefined;

    return `${door.hidden ? 'Hidden' : 'Locked'} ${door.window ? 'window' : 'door'}`;
}

/** What a click with the editor's Doors or Windows tool turns a wall into, see nextDoor. */
function nextDoorLabel({ door }: Wall, window: boolean): string
{
    if (!door || Boolean(door.window) !== window)
        return window ? 'Make it a window' : 'Make it a door';

    return door.open ? 'Make it a wall' : window ? 'Open the window' : 'Open the door';
}

/** What a click in play does to a door or window, see toggleDoor. */
function toggleLabel({ door }: Wall): string
{
    return `${door?.open ? 'Close' : 'Open'} ${door?.window ? 'window' : 'door'}`;
}

/** The same for a player, who has to stand next to it. */
function tryLabel(wall: Wall, near: boolean): string
{
    return near ? toggleLabel(wall) : `Walk up to the ${wall.door?.window ? 'window' : 'door'}`;
}

function spawnTool(change: Change): MapTool
{
    let hover: Point | null = null;

    return {
        taps: true,
        cursor: 'crosshair',
        down: (pointer) =>
        {
            change({ ...pointer.scenario, spawn: cellPoint(pointer), noSpawn: undefined });

            return true;
        },
        move: (pointer) =>
        {
            hover = cellPoint(pointer);
        },
        spot: () => hover,
        leave: () =>
        {
            hover = null;
        },
        draw: (ctx, zoom) =>
        {
            if (hover)
                dot(ctx, hover, 8 / zoom, faded(highlight, 0.6));

        },
    };
}

/**
 * The notes tool: a press on the ground hands the spot to the page, which asks for the note's
 * title and text before it adds one, see NotePins.tsx. A press on a token still drags it.
 */
function noteTool(place: (at: Point) => void): MapTool
{
    return {
        taps: true,
        cursor: 'crosshair',
        down: (pointer) =>
        {
            if (pointer.onToken)
                return false;

            place(pointer.world);

            return true;
        },
        move: () => {},
        draw: () => {},
    };
}

/**
 * What a straight line from a to b costs: through the cells it crosses, counted like a path,
 * or as a plain length without a grid.
 */
export function measure(scenario: Scenario, a: Point, b: Point): { points: Point[]; feet: number }
{
    const { grid } = scenario;

    if (grid.type === 'none')
        return { points: [a, b], feet: Math.round(lineFeet(grid, [a, b])) };

    const cells = cellLine(grid, cellAt(grid, a), cellAt(grid, b));

    return { points: cells.map((cell) => cellCenter(grid, cell)), feet: pathFeet(grid, cells) };
}

/** Feet from one token to another, as the ruler measures it from token to token, heights included. */
export function tokenFeet(scenario: Scenario, from: Token, to: Token): number
{
    return withRise(scenario.grid, measure(scenario, from, to).feet, Math.abs((from.elevation ?? 0) - (to.elevation ?? 0)));
}

/** How far above a finger its feet show while it drags a ruler or a path, in screen pixels. */
export const fingerGap = 50;

/** How far a cone opens to each side: a quarter turn in all in Pathfinder, as wide as it is long in 5e. */
export const coneSpread = (system: GameSystem) => (system === 'pf2e' ? Math.PI / 4 : Math.atan(0.5));

/**
 * A ruler or an area of effect, in its colour: the route through the cells with its feet, or the
 * line, circle or cone with its reach in feet. A cone has a rounded end and follows the system: as
 * wide as it is long in 5e, a quarter circle in Pathfinder 2e. A circle's feet sit in its middle.
 * Given the finger dragging it, the feet sit just above it and follow it between cells, clear of the
 * thumb.
 */
export function drawMark(ctx: CanvasRenderingContext2D, mark: Mark, zoom: number, scenario: Scenario, colour: string, system: GameSystem, finger?: Point)
{
    const label = (text: string, at: Point) =>
        (finger ? drawPill(ctx, text, { x: finger.x, y: finger.y - fingerGap / zoom }, zoom, faded(ground, 0.9), 1, true) : drawPill(ctx, text, at, zoom, faded(ground, 0.9)));

    if (mark.kind === 'ruler')
    {
        const grid: Grid = mark.free ? { ...scenario.grid, type: 'none' } : scenario.grid;
        const { points, feet } = measure({ ...scenario, grid }, mark.from, mark.to);

        drawRoute(ctx, points, zoom, colour);
        label(`${withRise(grid, feet, mark.rise ?? 0)} ft`, mark.to);

        return;
    }

    const { grid } = scenario;
    const { from, to } = mark;
    const reach = distance(from, to);

    ctx.beginPath();

    if (mark.kind === 'area')
        ctx.arc(from.x, from.y, reach, 0, Math.PI * 2);
    else if (mark.kind === 'line')
    {
        const aside = { x: ((to.y - from.y) / reach) * (grid.size / 2), y: ((from.x - to.x) / reach) * (grid.size / 2) };

        ctx.moveTo(from.x + aside.x, from.y + aside.y);
        ctx.lineTo(to.x + aside.x, to.y + aside.y);
        ctx.lineTo(to.x - aside.x, to.y - aside.y);
        ctx.lineTo(from.x - aside.x, from.y - aside.y);
        ctx.closePath();
    }
    else
    {
        const angle = Math.atan2(to.y - from.y, to.x - from.x);
        const spread = coneSpread(system);

        ctx.moveTo(from.x, from.y);
        ctx.arc(from.x, from.y, reach, angle - spread, angle + spread);
        ctx.closePath();
    }

    paintArea(ctx, colour, zoom);
    const feet = `${Math.round((reach / grid.size) * grid.feetPerCell)} ft`;

    if (mark.kind === 'area' && !finger)
        drawPill(ctx, feet, from, zoom, faded(ground, 0.9), 1, true);
    else
        label(feet, to);
}

/**
 * Whether an area, as drawMark draws it, covers a token: the middle of any cell it stands on, or of
 * the token itself without a grid. One exactly on the edge counts, as a circle round a cell's
 * middle reaches whole cells. A cone never covers the spot it comes from, nor a line whoever stands
 * there. A ruler covers nobody.
 */
export function markCovers({ kind, from, to }: Mark, grid: Grid, token: Pick<Token, 'x' | 'y' | 'size'>, system: GameSystem): boolean
{
    const reach = distance(from, to);
    const slack = 1e-6;

    if (kind === 'ruler' || (kind === 'line' && distance(from, token) <= (grid.size * cellsAcross(token.size)) / 2))
        return false;

    const middles = grid.type === 'none' ? [token] : footprint(grid, anchorAt(grid, token, token.size), token.size).map((cell) => cellCenter(grid, cell));

    return middles.some((middle) =>
    {
        if (kind === 'line')
            return distanceToSegment(middle, from, to) <= (grid.size / 2) * (1 + slack);

        const away = distance(from, middle);

        if (away > reach * (1 + slack))
            return false;

        if (kind === 'area')
            return true;

        const along = ((middle.x - from.x) * (to.x - from.x) + (middle.y - from.y) * (to.y - from.y)) / (away * reach);

        return away > reach * slack && along >= Math.cos(coneSpread(system)) - slack;
    });
}

/**
 * A drag that shares itself while it lasts, for the ruler and the area tool: start makes the mark
 * from the press, update follows the pointer. Every screen at the table sees it until let go.
 */
function markTool(share: ShareMark, ring: () => string, start: (pointer: ToolPointer) => Mark, update: (mark: Mark, pointer: ToolPointer) => Mark): MapTool
{
    let mark: Mark | null = null;
    // The last pointer's, for drawing, which gets no pointer.
    let system: GameSystem = '5e';
    // Where a finger dragging it is now, which the feet follow; none with a mouse.
    let finger: Point | undefined;

    const drop = (left?: Mark) =>
    {
        const had = mark !== null;

        mark = null;

        if (had)
            share(null, left);

        return had;
    };

    return {
        cursor: 'crosshair',
        down: (pointer) =>
        {
            mark = start(pointer);
            system = pointer.system;
            finger = pointer.touch ? pointer.world : undefined;

            return true;
        },
        move: (pointer, pressed) =>
        {
            if (!pressed || !mark)
                return;

            const next = update(mark, pointer);

            system = pointer.system;
            finger = pointer.touch ? pointer.world : undefined;

            // Only a real change goes out: an area moves in whole cells, so most moves are none.
            if (next.to.x !== mark.to.x || next.to.y !== mark.to.y)
                share(next);

            mark = next;
        },
        up: () => void drop(mark ?? undefined),
        cancel: () => drop(),
        mark: () => mark,
        draw: (ctx, zoom, scenario) =>
        {
            if (mark)
                drawMark(ctx, mark, zoom, scenario, ring(), system, finger);

        },
    };
}

/**
 * The ruler: drag from one spot to another to see how far it is, through the air from or to a
 * token off the ground. Alt measures straight rather than in cells.
 */
function measureTool(share: ShareMark, ring: () => string): MapTool
{
    // The height of the token it started on.
    let base = 0;

    return markTool(
        share,
        ring,
        ({ world, elevation = 0 }) =>
        {
            base = elevation;

            return { kind: 'ruler', from: world, to: world };
        },
        (mark, { world, free, elevation = 0 }) => ({ ...mark, to: world, rise: Math.abs(elevation - base) || undefined, free: free || undefined }),
    );
}

/**
 * Where an area or a cone starts: on a grid, whichever is nearer, a grid corner as spells are
 * placed at the table or a cell's middle for an aura around a token; Alt places it freely.
 */
function areaStart({ world, free, scenario: { grid } }: ToolPointer): Point
{
    if (free || grid.type === 'none')
        return world;

    const corner = nearestCorner(grid, world);
    const middle = cellCenter(grid, cellAt(grid, world));

    return distance(corner, world) <= distance(middle, world) ? corner : middle;
}

/** How far an area or a cone reaches from where it starts: in whole cells on a grid. */
function reachAt({ world, free, scenario: { grid } }: ToolPointer, from: Point): number
{
    const raw = distance(from, world);

    return free || grid.type === 'none' ? raw : Math.max(1, Math.round(raw / grid.size)) * grid.size;
}

/** An area of effect, like a fireball: drag from where it lands out to how far it reaches. */
function areaTool(share: ShareMark, ring: () => string): MapTool
{
    // The radius goes as a point straight right of the middle, see Mark.
    const reaching = (center: Point, radius: number): Mark => ({ kind: 'area', from: center, to: { x: center.x + radius, y: center.y } });

    return markTool(
        share,
        ring,
        (pointer) =>
        {
            const center = areaStart(pointer);

            return reaching(center, reachAt(pointer, center));
        },
        (mark, pointer) => reaching(mark.from, reachAt(pointer, mark.from)),
    );
}

/**
 * A cone, like a dragon's breath, or a line, like a lightning bolt: drag from where it starts the
 * way it points, out to how far it reaches. In Pathfinder 2e a cone points straight or diagonally on
 * a grid, the ways its cones are counted in cells. A line starts in a cell's middle, as from a corner it would be two cells wide.
 */
function pointedTool(kind: 'line' | 'cone', share: ShareMark, ring: () => string): MapTool
{
    const eighth = Math.PI / 4;

    const reaching = (from: Point, pointer: ToolPointer): Mark =>
    {
        const { world, free, scenario, system } = pointer;
        const raw = Math.atan2(world.y - from.y, world.x - from.x);
        const angle = kind === 'cone' && system === 'pf2e' && !free && scenario.grid.type !== 'none' ? Math.round(raw / eighth) * eighth : raw;
        const reach = reachAt(pointer, from);

        return { kind, from, to: { x: from.x + Math.cos(angle) * reach, y: from.y + Math.sin(angle) * reach } };
    };

    const startAt = (pointer: ToolPointer) =>
    {
        const { world, free, scenario: { grid } } = pointer;

        if (kind === 'cone')
            return areaStart(pointer);

        return free || grid.type === 'none' ? world : cellCenter(grid, cellAt(grid, world));
    };

    return markTool(share, ring, (pointer) => reaching(startAt(pointer), pointer), (mark, pointer) => reaching(mark.from, pointer));
}

/** The draw tool: drag to draw a line every screen sees, see Drawing. */
function drawTool({ share, look, drawings }: Sketching): MapTool
{
    let key = '';
    let points: Point[] = [];
    // Where the pointer is now. The line only takes a point every few pixels, so without it the
    // end would trail behind the finger.
    let tip: Point | null = null;
    // Lines let go of that the server has not sent back whole yet, still drawn here so they never
    // blink out in between.
    let settling: { points: Point[]; colour: string; width: number }[] = [];

    const back = (line: Point[]) =>
        drawings().some(({ points: other }) => other.length === line.length && other[other.length - 1].x === line[line.length - 1].x && other[other.length - 1].y === line[line.length - 1].y);

    return {
        cursor: 'crosshair',
        down: ({ world }) =>
        {
            key = crypto.randomUUID();
            points = [world];
            tip = world;
            share(key, points, false);

            return true;
        },
        move: ({ world, zoom }, pressed) =>
        {
            if (!pressed || points.length === 0)
                return;

            const next = extendLine(points, world, zoom);

            tip = world;

            if (next === points)
                return;

            points = next;
            share(key, points, false);
        },
        up: () =>
        {
            // The line ends where it was let go, not at its last point.
            const last = points[points.length - 1];

            if (tip && last && points.length < maxDrawingPoints && (tip.x !== last.x || tip.y !== last.y))
                points = [...points, tip];

            if (points.length > 0)
            {
                const line = { points, ...look() };

                settling.push(line);
                // A line the server refused goes from this screen too, as it never reached the others.
                void Promise.resolve(share(key, points, true)).catch(() => (settling = settling.filter((other) => other !== line)));
            }

            points = [];
            tip = null;
        },
        draw: (ctx, zoom) =>
        {
            // Checked here, since every new set of lines from the server redraws the map.
            settling = settling.filter((line) => !back(line.points));

            for (const line of settling)
                drawLine(ctx, line.points, zoom, line.colour, line.width);

            if (points.length > 0)
                drawLine(ctx, tip ? [...points, tip] : points, zoom, look().colour, look().width);
        },
    };
}

/**
 * The draw tool's eraser: drag over lines and let go to erase them, only those this screen may.
 * They get a red outline first, under a resting mouse too, so a finger sees what it takes before it does.
 */
function rubOutTool({ erase, drawings }: Sketching): MapTool
{
    // Asked for once each, while the server takes them away.
    const gone = new Set<string>();
    // Under a resting mouse, or gathered by the drag.
    let marked = new Set<string>();
    let pressing = false;

    const under = ({ world, zoom }: ToolPointer) => drawingsAt(drawings(), world, reach / zoom).filter((id) => !gone.has(id));

    const drop = () =>
    {
        const had = pressing && marked.size > 0;

        pressing = false;
        marked = new Set();

        return had;
    };

    return {
        cursor: 'crosshair',
        down: (pointer) =>
        {
            pressing = true;
            marked = new Set(under(pointer));

            return true;
        },
        move: (pointer, pressed) =>
        {
            if (!pressed)
                marked = new Set(under(pointer));
            else if (pressing)
            {
                for (const id of under(pointer))
                    marked.add(id);
            }
        },
        up: () =>
        {
            const ids = pressing ? [...marked] : [];

            drop();

            if (ids.length === 0)
                return;

            for (const id of ids)
                gone.add(id);

            erase(ids);
        },
        cancel: drop,
        draw: (ctx, zoom) =>
        {
            for (const line of drawings())
            {
                // Still outlined once let go, until the server takes it away, so it never flashes back.
                if (!marked.has(line.id) && !gone.has(line.id))
                    continue;

                drawLine(ctx, line.points, zoom, danger, line.width + 6);
                // A dark hairline between the two, so the outline reads around a red line too.
                drawLine(ctx, line.points, zoom, ground, line.width + 2);
                drawLine(ctx, line.points, zoom, line.color ?? highlight, line.width);
            }
        },
    };
}

/**
 * The point at from's nearest 0, 45 or 90 degrees towards to, for Shift held. A diagonal takes
 * the longer side, so a corner on the grid leads to another one.
 */
export function straighten(from: Point, to: Point): Point
{
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    // Within 22.5 degrees of flat or upright, the line lies flat or stands up.
    const slack = Math.tan(Math.PI / 8);

    if (Math.abs(dy) <= Math.abs(dx) * slack)
        return { x: to.x, y: from.y };

    if (Math.abs(dx) <= Math.abs(dy) * slack)
        return { x: from.x, y: to.y };

    const side = Math.max(Math.abs(dx), Math.abs(dy));

    return { x: from.x + Math.sign(dx) * side, y: from.y + Math.sign(dy) * side };
}

/**
 * The game master's Reveal area: click its corners, which snap like walls do, and clicking the
 * first one again, or Done by finger, closes it. Everything inside counts as seen before, or, hiding, as never seen,
 * red while it is drawn. Shift keeps each side at 0, 45 or 90 degrees, for clean boxes.
 */
function revealTool(reveal: Reveal, hide: boolean, snap: number): MapTool
{
    let corners: Point[] = [];
    let hover: Point | null = null;

    const cornerAt = (pointer: ToolPointer) =>
    {
        const point = cornerPoint(pointer, snap);
        const last = corners.at(-1);

        return pointer.straight && last ? straighten(last, point) : point;
    };

    // Close enough to the first corner, in screen pixels, to close the shape on a click.
    const closes = (point: Point, zoom: number) => corners.length > 2 && distance(corners[0], point) * zoom < reach;

    const drop = () =>
    {
        const had = corners.length > 0;

        corners = [];

        return had;
    };

    return {
        taps: true,
        cursor: 'crosshair',
        down: (pointer) =>
        {
            const point = cornerAt(pointer);
            const last = corners.at(-1);

            if (closes(pointer.world, pointer.zoom) || closes(point, pointer.zoom))
            {
                reveal(corners, hide, pointer.scenario);
                corners = [];
            }
            else if (!last || distance(last, point) * pointer.zoom >= 4)
                corners.push(point);

            return true;
        },
        move: (pointer) =>
        {
            hover = cornerAt(pointer);

            if (closes(pointer.world, pointer.zoom) || closes(hover, pointer.zoom))
                hover = corners[0];

        },
        spot: () => hover,
        leave: () =>
        {
            hover = null;
        },
        busy: () => corners.length,
        key: (key, scenario) =>
        {
            if (key === 'Done' && corners.length > 2)
                reveal(corners, hide, scenario);
            else if (key !== 'Escape' && key !== 'Cancel')
                return false;

            return drop();
        },
        cancel: drop,
        draw: (ctx, zoom) =>
        {
            const colour = hide ? danger : highlight;
            const outline = hover && corners.length > 0 ? [...corners, hover] : corners;

            if (outline.length > 1)
            {
                ctx.beginPath();
                outline.forEach((corner, index) => (index === 0 ? ctx.moveTo(corner.x, corner.y) : ctx.lineTo(corner.x, corner.y)));
                ctx.closePath();
                ctx.fillStyle = faded(colour, 0.14);
                ctx.fill();
                ctx.setLineDash([6 / zoom, 4 / zoom]);
                ctx.strokeStyle = colour;
                ctx.lineWidth = 2 / zoom;
                ctx.stroke();
                ctx.setLineDash([]);
            }

            for (const corner of corners)
                dot(ctx, corner, 4 / zoom, colour);

            // The first corner grows when the next click would close the shape.
            if (corners.length > 0)
                dot(ctx, corners[0], (hover === corners[0] ? 7 : 5) / zoom, colour);

            if (hover && hover !== corners[0])
                dot(ctx, hover, 4 / zoom, ink);

        },
    };
}

/**
 * Reveal as a circle, for a torch thrown or a spell of light: drag from where it lands out to how
 * far it shines, in whole cells unless Alt is held. What it lights counts as seen before, stopped
 * by walls like a player's sight. Hiding forgets the whole circle, red while it is dragged.
 */
function revealCircleTool(reveal: Reveal, hide: boolean): MapTool
{
    return circleTool({
        centerAt: ({ world }) => world,
        radiusAt: ({ world, free, scenario }, center) =>
        {
            const { grid } = scenario;
            const raw = distance(center, world);

            return free || grid.type === 'none' ? raw : Math.max(1, Math.round(raw / grid.size)) * grid.size;
        },
        done: ({ center, radius }, { scenario }) =>
        {
            const points = circlePoints(center, radius, 64);
            const edge = points.map((a, index) => ({ a, b: points[(index + 1) % points.length] }));

            // A ray can slip out between two of the edge's segments and run on to a far wall,
            // a spike out of the circle, so every point is held inside it.
            const inside = (point: Point) =>
            {
                const far = distance(center, point);

                return far <= radius ? point : { x: center.x + ((point.x - center.x) * radius) / far, y: center.y + ((point.y - center.y) * radius) / far };
            };

            // Hiding forgets the whole circle, walls or not.
            reveal(hide ? points : visibilityPolygon(center, [...sightSegments(scenario), ...edge]).map(inside), hide, scenario);
        },
        draw: (ctx, { center, radius }, zoom, { grid }) =>
        {
            const feet = Math.round((radius / grid.size) * grid.feetPerCell);
            const colour = hide ? danger : highlight;

            ctx.beginPath();
            ctx.arc(center.x, center.y, radius, 0, Math.PI * 2);
            ctx.fillStyle = faded(colour, 0.14);
            ctx.fill();
            ctx.setLineDash([6 / zoom, 4 / zoom]);
            ctx.strokeStyle = colour;
            ctx.lineWidth = 2 / zoom;
            ctx.stroke();
            ctx.setLineDash([]);
            drawPill(ctx, `${feet} ft`, center, zoom, faded(ground, 0.9));
        },
    });
}

/** The smallest cell a finger drags the grid to, in world pixels. */
const smallestCell = 5;

/**
 * Lines the grid up with the picture by finger, in two steps with Done between them, so each can be
 * tried again. First every drag brings the nearest grid corner to the finger and pins it, or a tap
 * pins one as it is. Then a drag on any other corner sizes the grid from there.
 */
function lineUpTool(change: Change): MapTool
{
    let pinned: Point | null = null;
    let sizing = false;
    /** The corner being dragged, the pin it sizes from, if any, and the scenario before. */
    let drag: { corner: Point; from: Point | null; before: Scenario } | null = null;
    /** Where the dragged corner is now. */
    let at: Point | null = null;

    return {
        cursor: 'crosshair',
        precise: true,
        down: ({ world, scenario }) =>
        {
            const { grid } = scenario;
            const corner = nearestCorner(grid, world);
            // Undo or the panel may have moved the grid since.
            const pin = sizing && pinned ? nearestCorner(grid, pinned) : null;

            // The pin itself has no size to give.
            if (pin && distance(pin, corner) <= grid.size / 2)
                return false;

            drag = { corner, from: pin, before: scenario };
            pinned = pin ?? corner;
            at = corner;

            return true;
        },
        move: ({ world }, pressed) =>
        {
            if (!pressed || !drag)
                return;

            const { corner, from, before } = drag;
            const { grid } = before;
            let next = { ...grid, offsetX: grid.offsetX + world.x - corner.x, offsetY: grid.offsetY + world.y - corner.y };

            if (from)
            {
                const side = { x: corner.x - from.x, y: corner.y - from.y };
                const along = ((world.x - from.x) * side.x + (world.y - from.y) * side.y) / (side.x ** 2 + side.y ** 2);
                const size = Math.max(smallestCell, Math.round(grid.size * along * 100) / 100);
                const scale = size / grid.size;

                next = { ...grid, size, offsetX: from.x - (from.x - grid.offsetX) * scale, offsetY: from.y - (from.y - grid.offsetY) * scale };
                at = { x: from.x + side.x * scale, y: from.y + side.y * scale };
            }
            else
            {
                at = world;
                pinned = world;
            }

            // The offset is not wrapped, so the tokens keep their cells, see changeGrid.
            const lined = { ...before, grid: next };

            change({ ...lined, spawn: regridSpawn(lined, before.spawn, grid) }, false);
        },
        up: ({ scenario }) =>
        {
            if (drag && scenario !== drag.before)
                change(scenario);

            drag = null;
        },
        spot: () => at,
        busy: () => (sizing ? 2 : pinned ? 1 : 0),
        key: (key, { grid }) =>
        {
            if (key !== 'Done' || sizing)
                return false;

            // A grid that was in place already is sized from the map's top left.
            pinned ??= nearestCorner(grid, { x: 0, y: 0 });
            sizing = true;

            return true;
        },
        cancel: () =>
        {
            if (!drag)
                return false;

            change(drag.before, false);
            drag = null;

            return true;
        },
        draw: (ctx, zoom, { grid }) =>
        {
            if (pinned)
                dot(ctx, nearestCorner(grid, pinned), 6 / zoom, highlight);

            if (drag?.from && at)
                dot(ctx, at, 5 / zoom, ink);

        },
    };
}

/** Whether a wall lies in a box or crosses into it. */
export function wallInBox(wall: Wall, { left, top, right, bottom }: Area): boolean
{
    const inside = (x: number, y: number) => x >= left && x <= right && y >= top && y <= bottom;
    const corners = [
        { x: left, y: top },
        { x: right, y: top },
        { x: right, y: bottom },
        { x: left, y: bottom },
    ];
    const a = { x: wall.x1, y: wall.y1 };
    const b = { x: wall.x2, y: wall.y2 };

    return (
        inside(a.x, a.y) ||
        inside(b.x, b.y) ||
        corners.some((corner, index) => segmentsTouch(a, b, corner, corners[(index + 1) % corners.length]))
    );
}

/** "the wall", "3 walls", for the erase dialog. Empty for none. */
function counted(count: number, noun: string): string
{
    if (count === 0)
        return '';

    return count === 1 ? `the ${noun}` : `${count} ${noun}s`;
}

/** A monster's outline in red, like a wall or a prop about to go. */
function strokeMonster(ctx: CanvasRenderingContext2D, monster: Token, radius: number, zoom: number)
{
    ctx.beginPath();
    ctx.arc(monster.x, monster.y, radius + 3 / zoom, 0, Math.PI * 2);
    ctx.lineWidth = 3 / zoom;
    ctx.strokeStyle = danger;
    ctx.stroke();
}

/** The middle of a shape's points, which an eraser's box has to catch. */
function middleOf(points: Point[]): Point
{
    const sum = points.reduce((total, point) => ({ x: total.x + point.x, y: total.y + point.y }), { x: 0, y: 0 });

    return { x: sum.x / points.length, y: sum.y / points.length };
}

/** A mist's outline in red, about to go. */
function strokeMist(ctx: CanvasRenderingContext2D, mist: Mist, zoom: number)
{
    ctx.save();
    // A circle cut by walls has sharp corners, which a mitred line would stretch into spikes.
    ctx.lineJoin = 'round';
    ctx.beginPath();
    mist.points.forEach((point, index) => (index === 0 ? ctx.moveTo(point.x, point.y) : ctx.lineTo(point.x, point.y)));
    ctx.closePath();
    ctx.lineWidth = 3 / zoom;
    ctx.strokeStyle = danger;
    ctx.stroke();
    ctx.restore();
}

/**
 * The eraser: click a wall, a prop, a monster or a mist to take it away, or drag a box from the floor and
 * everything in it goes when it is let go, once confirmed. Walls and props go as one step to undo;
 * a monster lives beside the map rather than in it, so a click on one asks first, and eraseMonsters
 * takes it off for good. What is about to go shows red.
 */
function eraseTool(change: Change, eraseMonsters: EraseMonsters): MapTool
{
    let hover: { wall?: Wall; prop?: Prop; monster?: Token; mist?: Mist } = {};
    let drag: Drag | null = null;
    // The monsters the last pointer saw, for drawing, which gets no pointer.
    let monsters: Token[] = [];

    // A monster on top, then the wall near the pointer before the prop under it, as walls are thin
    // and props are big.
    const under = (pointer: ToolPointer) =>
    {
        const { grid } = pointer.scenario;
        // The last drawn is the one on top.
        const monster = [...monsters].reverse().find((token) => distance(token, pointer.world) <= Math.max(tokenRadius(grid, token.size), tokenRadius(grid)));

        if (monster)
            return { monster };

        const wall = wallNear(pointer);

        if (wall)
            return { wall };

        const prop = propAt(pointer.scenario.props, pointer.world);

        // Mist covers whole rooms, so only a press with nothing else under it takes one.
        return prop ? { prop } : { mist: [...(pointer.scenario.mists ?? [])].reverse().find((mist) => insidePolygon(pointer.world, mist.points)) };
    };

    /** The walls in the box, and the props, monsters and mists with their middle in it. */
    const inBox = (scenario: Scenario) =>
    {
        if (!drag)
            return { walls: [], props: [], caught: [], mists: [] };

        const box = boxOf(drag.start, drag.end);
        const inside = ({ x, y }: Point) => x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;

        // A ring the box touches goes whole.
        const rings = new Set(scenario.walls.filter((wall) => wall.ring && wallInBox(wall, box)).map((wall) => wall.ring));

        return {
            walls: scenario.walls.filter((wall) => wallInBox(wall, box) || rings.has(wall.ring)),
            props: scenario.props.filter(inside),
            caught: monsters.filter(inside),
            mists: (scenario.mists ?? []).filter((mist) => inside(middleOf(mist.points))),
        };
    };

    return {
        get cursor()
        {
            return hover.wall || hover.prop || hover.monster || hover.mist ? 'var(--ttrpg-pointer)' : 'crosshair';
        },
        down: (pointer) =>
        {
            const { scenario } = pointer;

            monsters = pointer.monsters ?? [];

            const { wall, prop, monster, mist } = under(pointer);

            hover = {};

            if (monster)
            {
                void confirmAction(`Remove ${monster.name} from the map?`, 'Remove').then((yes) =>
                {
                    if (yes)
                        eraseMonsters([monster.id]);

                });
            }
            else if (wall)
            {
                const gone = withRing(scenario.walls, wall);

                change({ ...scenario, walls: scenario.walls.filter((other) => !gone.includes(other)) });
            }
            else if (prop)
                change(withoutProp(scenario, prop.id));
            else if (mist)
            {
                void confirmAction('Erase this mist?', 'Erase').then((yes) =>
                {
                    if (yes)
                        change({ ...scenario, mists: scenario.mists?.filter((other) => other !== mist) });

                });
            }
            else
                drag = { start: pointer.world, end: pointer.world };

            return true;
        },
        move: (pointer, pressed) =>
        {
            monsters = pointer.monsters ?? [];

            if (pressed && drag)
                drag.end = pointer.world;

            hover = pressed ? {} : under(pointer);
        },
        up: (pointer) =>
        {
            const { scenario } = pointer;
            const { walls, props, caught, mists } = inBox(scenario);
            const doomed = new Set([...walls, ...props, ...mists].map((thing) => thing.id));
            const what = [counted(walls.length, 'wall'), counted(props.length, 'prop'), counted(mists.length, 'mist'), counted(caught.length, 'monster')]
                .filter(Boolean)
                .join(' and ');

            drag = null;

            // The dialog is modal, so nothing else changes the scenario while it asks.
            if (what)
            {
                void confirmAction(`Erase ${what} in the box?`, 'Erase').then((yes) =>
                {
                    if (!yes)
                        return;

                    if (doomed.size > 0)
                    {
                        change({
                            ...scenario,
                            walls: scenario.walls.filter((wall) => !doomed.has(wall.id)),
                            props: scenario.props.filter((prop) => !doomed.has(prop.id)),
                            mists: scenario.mists?.filter((mist) => !doomed.has(mist.id)),
                        });
                    }

                    if (caught.length > 0)
                        eraseMonsters(caught.map((monster) => monster.id));

                });
            }

        },
        cancel: () =>
        {
            const had = drag !== null;

            drag = null;

            return had;
        },
        draw: (ctx, zoom, scenario) =>
        {
            if (hover.wall)
            {
                for (const wall of withRing(scenario.walls, hover.wall))
                    strokeWall(ctx, wall, danger, 7 / zoom);
            }

            if (hover.prop)
                strokeProp(ctx, hover.prop, danger, 3 / zoom);

            if (hover.monster)
                strokeMonster(ctx, hover.monster, tokenRadius(scenario.grid, hover.monster.size), zoom);

            if (hover.mist)
                strokeMist(ctx, hover.mist, zoom);

            if (!drag)
                return;

            const { walls, props, caught, mists } = inBox(scenario);

            for (const mist of mists)
                strokeMist(ctx, mist, zoom);

            for (const wall of walls)
                strokeWall(ctx, wall, danger, 7 / zoom);

            for (const prop of props)
                strokeProp(ctx, prop, danger, 3 / zoom);

            for (const monster of caught)
                strokeMonster(ctx, monster, tokenRadius(scenario.grid, monster.size), zoom);

            drawBox(ctx, drag, zoom, danger, true);
        },
    };
}

/** How close a press has to be to a handle to grab it, in screen pixels. */
const handleReach = 12;
/** The same for a finger. */
const fingerReach = 24;

/** The handle a press grabs, if any. A finger on a small prop, nearer its middle, means the prop itself. */
function handleAt(prop: Prop, { world, zoom, touch }: ToolPointer): 'turn' | 'scale' | null
{
    const handles = propHandles(prop, zoom);
    const near = Math.min((touch ? fingerReach : handleReach) / zoom, touch ? distance(world, prop) : Infinity);

    if (distance(world, handles.turn) <= near)
        return 'turn';

    return distance(world, handles.scale) <= near ? 'scale' : null;
}

/** Takes a prop away, for the Delete key. */
function withoutProp(scenario: Scenario, id: string): Scenario
{
    return { ...scenario, props: scenario.props.filter((prop) => prop.id !== id) };
}

type PropDrag =
    | { kind: 'move'; id: string; offset: Point }
    | { kind: 'scale'; id: string; start: Prop; reach: number }
    | { kind: 'turn'; id: string };

/**
 * Places, moves, scales and turns props. With a picture picked in the library, every click
 * places one. Otherwise a click selects the prop under it: drag it to move, drag the corner
 * handle to scale, drag the handle above it to turn, Delete to remove. Everything snaps to the
 * grid unless Alt is held: moves to cells, sizes to half cells, turns to 15 degrees.
 */
function propTool(change: Change, placing: PropPicture | null): MapTool
{
    let selected: string | null = null;
    let drag: PropDrag | null = null;
    let moved = false;
    /** The scenario when the drag started, to put back if it is cancelled. */
    let before: Scenario | null = null;
    /** The last pointer, for the cursor to say what a press there would do. */
    let at: ToolPointer | null = null;
    // The picked picture, faded under the pointer. The library has shown it, so it is cached.
    const preview = placing ? Object.assign(new Image(), { src: pictureSrc(placing.src) }) : null;

    const replace = (scenario: Scenario, prop: Prop) =>
    {
        moved = true;
        change(
            { ...scenario, props: scenario.props.map((other) => (other.id === prop.id ? prop : other)) },
            false,
        );
    };

    return {
        taps: placing !== null,
        precise: true,
        spot: (scenario, zoom) =>
        {
            if (placing)
                return at && newProp(placing, scenario.grid, at.world, at.free);

            const prop = scenario.props.find((candidate) => candidate.id === drag?.id);

            if (!prop || !drag)
                return null;

            return drag.kind === 'move' ? { x: prop.x + drag.offset.x, y: prop.y + drag.offset.y } : propHandles(prop, zoom)[drag.kind];
        },
        leave: () =>
        {
            at = null;
        },
        get cursor()
        {
            if (placing)
                return 'copy';

            if (drag)
                return { move: 'move', scale: 'nwse-resize', turn: 'var(--ttrpg-grabbing)' }[drag.kind];

            if (!at)
                return '';

            const { scenario, world } = at;
            const current = scenario.props.find((prop) => prop.id === selected);
            const handle = current && handleAt(current, at);

            if (handle)
                return handle === 'turn' ? 'var(--ttrpg-grab)' : 'nwse-resize';

            return propAt(scenario.props, world) ? 'move' : '';
        },
        down: (pointer) =>
        {
            const { scenario, world } = pointer;

            if (placing)
            {
                const prop = newProp(placing, scenario.grid, world, pointer.free);

                change({ ...scenario, props: [...scenario.props, prop] });
                selected = prop.id;

                return true;
            }

            const current = scenario.props.find((prop) => prop.id === selected);

            const handle = current && handleAt(current, pointer);

            if (handle)
            {
                drag = handle === 'turn' ? { kind: 'turn', id: current.id } : { kind: 'scale', id: current.id, start: current, reach: distance(current, world) };
                before = scenario;

                return true;
            }

            const hit = propAt(scenario.props, world);

            selected = hit ? hit.id : null;

            if (!hit)
                return false;

            drag = { kind: 'move', id: hit.id, offset: { x: world.x - hit.x, y: world.y - hit.y } };
            before = scenario;

            return true;
        },
        move: (pointer, pressed) =>
        {
            const { scenario, world, free } = pointer;

            at = pointer;

            if (!pressed || !drag)
                return;

            const { id } = drag;
            const prop = scenario.props.find((candidate) => candidate.id === id);

            if (!prop)
                return;

            if (drag.kind === 'move')
            {
                const center = { x: world.x - drag.offset.x, y: world.y - drag.offset.y };

                replace(scenario, { ...prop, ...(free ? center : snapCenter(scenario.grid, prop, center)) });
            }
            else if (drag.kind === 'scale' && drag.reach > 0)
            {
                const factor = distance(prop, world) / drag.reach;
                const width = Math.max(drag.start.width * factor, scenario.grid.size * 0.25);
                const height = (width / drag.start.width) * drag.start.height;
                const snap = !free && scenario.grid.type !== 'none';

                replace(scenario, { ...prop, ...(snap ? snapSize(scenario.grid, width, height) : { width, height }) });
            }
            else if (drag.kind === 'turn')
            {
                // The handle sits above the prop, so straight up is no turn at all.
                const angle = Math.atan2(world.y - prop.y, world.x - prop.x) + Math.PI / 2;
                const step = Math.PI / 12;

                replace(scenario, { ...prop, rotation: free ? angle : Math.round(angle / step) * step });
            }
        },
        up: (pointer) =>
        {
            // One step to undo for the whole drag, and none for a click that only selected.
            if (drag && moved)
                change(pointer.scenario, true);

            drag = null;
            moved = false;
            before = null;
        },
        cancel: () =>
        {
            if (drag && before)
            {
                // Only ever shown, never handed on as final, so this is all it takes.
                change(before, false);
                drag = null;
                moved = false;
                before = null;

                return true;
            }

            // Placing, the page stops placing at once, rather than first letting go of the last one.
            if (!selected || placing)
                return false;

            selected = null;

            return true;
        },
        key: (key, scenario) =>
        {
            if (!selected)
                return false;

            if (key === 'Delete' || key === 'Backspace')
                change(withoutProp(scenario, selected));
            else if (key !== 'Escape')
                return false;

            selected = null;

            return true;
        },
        draw: (ctx, zoom, scenario) =>
        {
            const prop = scenario.props.find((candidate) => candidate.id === selected);

            if (prop)
            {
                const corners = propCorners(prop);
                const handles = propHandles(prop, zoom);
                const top = fromLocal(prop, { x: 0, y: -prop.height / 2 });

                ctx.beginPath();
                corners.forEach((corner, index) =>
                    index === 0 ? ctx.moveTo(corner.x, corner.y) : ctx.lineTo(corner.x, corner.y),
                );
                ctx.closePath();
                ctx.moveTo(top.x, top.y);
                ctx.lineTo(handles.turn.x, handles.turn.y);
                ctx.setLineDash([6 / zoom, 4 / zoom]);
                ctx.strokeStyle = highlight;
                ctx.lineWidth = 1.5 / zoom;
                ctx.stroke();
                ctx.setLineDash([]);
                dot(ctx, handles.scale, 6 / zoom, highlight);
                dot(ctx, handles.turn, 6 / zoom, highlight);
            }

            // Where a click lands it, snapped the same way unless Alt is held.
            if (placing && at)
                drawPropGhost(ctx, newProp(placing, scenario.grid, at.world, at.free), preview?.complete && preview.naturalWidth > 0 ? preview : null, zoom);

        },
    };
}

/**
 * The GM view's doors, plus dragging the props marked Movable in Edit, like a cart. Every other
 * prop stays put, so a click on a barrel never moves it by accident. A door or a token under the
 * pointer goes first. Snaps like the props tool unless Alt is held, and lands as one step to undo.
 */
function movablePropTool(doors: MapTool, change: Change): MapTool
{
    let drag: { id: string; offset: Point; before: Scenario } | null = null;
    let moved = false;
    let hover = false;

    const movableAt = ({ scenario, world, onToken }: ToolPointer) =>
        onToken ? undefined : propAt(scenario.props.filter((prop) => prop.movable), world);

    return {
        // Only for a finger on a door, see map/view.ts. A prop drags at once.
        taps: true,
        get precise()
        {
            return drag !== null;
        },
        get cursor()
        {
            return drag ? 'var(--ttrpg-grabbing)' : doors.cursor || (hover ? 'var(--ttrpg-grab)' : '');
        },
        down: (pointer) =>
        {
            if (doors.down(pointer))
                return true;

            const hit = movableAt(pointer);

            if (!hit)
                return false;

            drag = { id: hit.id, offset: { x: pointer.world.x - hit.x, y: pointer.world.y - hit.y }, before: pointer.scenario };

            return true;
        },
        leave: () =>
        {
            doors.leave?.();
            hover = false;
        },
        move: (pointer, pressed) =>
        {
            doors.move(pointer, pressed);
            hover = movableAt(pointer) !== undefined;

            const { scenario, world, free } = pointer;
            const prop = drag && scenario.props.find((candidate) => candidate.id === drag?.id);

            if (!pressed || !drag || !prop)
                return;

            const center = { x: world.x - drag.offset.x, y: world.y - drag.offset.y };
            const next = { ...prop, ...(free ? center : snapCenter(scenario.grid, prop, center)) };

            moved = true;
            change({ ...scenario, props: scenario.props.map((other) => (other.id === prop.id ? next : other)) }, false);
        },
        up: (pointer) =>
        {
            if (drag && moved)
                change(pointer.scenario, true);

            drag = null;
            moved = false;
        },
        cancel: () =>
        {
            if (!drag)
                return false;

            // Only ever shown, never handed on as final, so this is all it takes.
            change(drag.before, false);
            drag = null;
            moved = false;

            return true;
        },
        draw: doors.draw,
    };
}

/**
 * The tool for an id, or null for plain panning and token dragging. placing is the library
 * picture the props tool places with each click, null to select and edit placed props. reveal
 * hears what Reveal uncovers or hides, which changes what was seen, not the scenario. snap is
 * how many points per cell side walls snap to, 0 for none. share hears the ruler and the area
 * tool as they are dragged. mist is how the mist tool's next area looks. note hears where the notes
 * tool pins one.
 */
export function createTool(
    id: ToolId,
    change: Change,
    placing: PropPicture | null = null,
    reveal: Reveal = () => {},
    snap = 1,
    share: ShareMark = () => {},
    eraseMonsters: EraseMonsters = () => {},
    sketching: Sketching = noSketching,
    mist: MistLook | null = null,
    note: (at: Point) => void = () => {},
    trying: DoorTrying = { reaches: () => true, go: () => {} },
): MapTool | null
{
    switch (id)
    {
        case 'walls':
            return wallTool(change, snap);
        case 'rings':
            return ringTool(change, snap);
        case 'erase':
            return eraseTool(change, eraseMonsters);
        case 'line-up':
            return lineUpTool(change);
        case 'doors':
        case 'windows':
            // A ring is no door.
            return wallClickTool(
                (wall) => !wall.ring,
                (wall) => nextDoor(wall, id === 'windows'),
                (wall) => shutLabel(wall) ?? nextDoorLabel(wall, id === 'windows'),
                change,
            );
        case 'open-doors':
            // Play mode: only doors and movable props react, so a press anywhere else still pans or
            // drags a token.
            return movablePropTool(
                wallClickTool(
                    (wall) => wall.door !== undefined,
                    (wall) => (trying.reaches(wall) ? toggleDoor(wall) : wall),
                    (wall) => (trying.reaches(wall) ? (shutLabel(wall) ?? toggleLabel(wall)) : tryLabel(wall, false)),
                    change,
                ),
                change,
            );
        case 'try-doors':
            // A player's own: the server opens it, or says why not, see turnDoor in convex/play.ts.
            return wallClickTool(
                (wall) => wall.door !== undefined,
                (wall) =>
                {
                    trying.go(wall);

                    return wall;
                },
                (wall) => tryLabel(wall, trying.reaches(wall)),
                change,
            );
        case 'spawn':
            return spawnTool(change);
        case 'props':
            return propTool(change, placing);
        case 'measure':
            return measureTool(share, sketching.ring);
        case 'area':
            return areaTool(share, sketching.ring);
        case 'line':
        case 'cone':
            return pointedTool(id, share, sketching.ring);
        case 'reveal':
        case 'hide':
            return revealTool(reveal, id === 'hide', snap);
        case 'reveal-circle':
        case 'hide-circle':
            return revealCircleTool(reveal, id === 'hide-circle');
        case 'mist':
        case 'mist-circle':
        {
            // Drawn like Reveal's polygon or circle, and kept with the map as one step to undo.
            const add: Reveal = (points, _hide, scenario) =>
                mist && change({ ...scenario, mists: [...(scenario.mists ?? []), { id: crypto.randomUUID(), points, ...mist }] });

            return id === 'mist' ? revealTool(add, false, snap) : revealCircleTool(add, false);
        }

        case 'notes':
            return noteTool(note);
        case 'draw':
            return drawTool(sketching);
        case 'rub-out':
            return rubOutTool(sketching);
        // Monsters come from their panel, dragged onto the map, so the map itself only pans.
        case 'select':
        case 'pick':
        case 'align':
        case 'monsters':
            return null;
    }
}
