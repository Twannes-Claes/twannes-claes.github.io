import type { FogSettings, Mist, Point, Scenario, Wall } from '../types';

import { defaultOutside, ground, ink, mix } from './colours.ts';
import { inSight, visibilityPolygon, type Segment } from './visibility.ts';

/*
 * The fog of war, see Fog of war in PLAN.md. Never seen is the colour around the map with smoke in
 * it, opaque, so the map's edge melts away. Seen before is dimmed, seen now is clear with a light
 * haze far away. The fog is painted in world space on its own small canvas, only when what is
 * seen changes, so panning and zooming just draw that canvas again, stretched and smoothed. The
 * smoke drifts on top every frame, cut to the fog's shape.
 */

/**
 * Fog canvas pixels per grid cell. The fog is blurred over half a cell anyway, so more would
 * look the same and only cost time: the blur is most of the work, and at 2048 pixels across it
 * took about 100 ms, too slow to redo while a token walks.
 */
const fogCellPixels = 24;
/** And never more than this across, for a map with tiny cells. */
const maxFogSide = 2048;
/** Cells around a token that stay fully clear before the haze starts. */
const clearCells = 6;
/** The smoke tile's side in pixels. */
const tileSize = 256;

/**
 * The fog as it looks until the game master changes it, see FogSettings.
 *
 * - fade: newly lit areas fade rather than pop, and a walking token's fog, redrawn every quarter
 *   cell, keeps chasing the newest one, so it trails the token and thins out like fog clearing.
 * - softness: a player sees from a small lamp rather than a point, their middle and four points
 *   around it, and a light blur smooths the steps between those views, see lampOf. Each view stops
 *   exactly at walls, so light ends crisply there, while past a wall's corner the views reach a
 *   little apart and the shadow fades, wider further away, like a real one.
 * - memory: how much of the shadow seen-before areas lose, so they show dimmed.
 */
export const defaultFogSettings: FogSettings = { fade: 600, softness: 0.5, memory: 0.55, haze: 0.25, smoke: 1 };

/** How far the lamp's points stand from the middle, and how much blur smooths them, in cells. */
function lampOf({ softness }: FogSettings): { spread: number; blur: number }
{
    return { spread: softness * 0.4, blur: softness * 0.4 };
}

/** What the party has seen, one flag per sample, two samples per grid cell across. */
export interface Explored
{
    columns: number;
    rows: number;
    /** Width of one sample in world pixels. */
    sample: number;
    seen: Uint8Array;
}

/** The canvases the fog is drawn with, sized for one scenario. */
export interface FogLayers
{
    /** World pixels to fog canvas pixels. */
    scale: number;
    fog: HTMLCanvasElement;
    /** The fog before the last change, blended out while the new one blends in. */
    previous: HTMLCanvasElement;
    /** The two blended, while a change fades in. */
    blend: HTMLCanvasElement;
    smoke: HTMLCanvasElement;
    /** Opaque along the map's border, so the smoke thins out there rather than stop at a line. */
    edge: HTMLCanvasElement;
    /** The explored flags as pixels, one per sample, stretched and blurred onto the fog. */
    memory: HTMLCanvasElement;
    /**
     * The same as explored, drawn exactly: everything this screen lit, soft along shadows and
     * crisp at walls, see drawSight. The blurred memory is cut to it, so seen before never shows
     * past a wall. What only came as samples, from the server, is filled in as their squares.
     */
    shape: HTMLCanvasElement;
    /** The blurred memory cut to the shape, put together for each change of the fog. */
    remembered: HTMLCanvasElement;
    /** What every player sees now, soft, and one player's alone while it is drawn, see drawSight. */
    light: HTMLCanvasElement;
    sight: HTMLCanvasElement;
    pattern: CanvasPattern | null;
    /** The colour the pattern's smoke was tinted, see smokeColour. */
    tint: string;
    /** When the fog last changed, on the clock frames are drawn with. */
    changedAt: number;
    /** Whether the last frame showed blend, halfway through a change, rather than fog itself. */
    blended: boolean;
}

/** How a frame shows the fog. */
export interface FogLook
{
    /** Blend changes in over settings.fade, off for people who reduce motion. */
    fade: boolean;
    /** 1 normally; lower while the game master peeks through it. */
    opacity: number;
    settings: FogSettings;
}

/** One token's sight. */
export interface Viewer
{
    origin: Point;
    polygon: Point[];
}

/** Whether a map shows whole: its fog of war is switched off, or it is just to look at, see noSpawn. */
export function fogIsOff({ fogOff, noSpawn }: Pick<Scenario, 'fogOff' | 'noSpawn'>): boolean
{
    return fogOff === true || noSpawn === true;
}

export function createExplored(scenario: Scenario): Explored
{
    const sample = scenario.grid.size / 2;
    const columns = Math.ceil(scenario.width / sample);
    const rows = Math.ceil(scenario.height / sample);

    return { columns, rows, sample, seen: new Uint8Array(columns * rows) };
}

/** The explored mask as it is shared, eight samples to a byte, see SharedFog. */
export function packSeen(seen: Uint8Array): ArrayBuffer
{
    const packed = new Uint8Array(Math.ceil(seen.length / 8));

    seen.forEach((flag, index) =>
    {
        if (flag)
            packed[index >> 3] |= 1 << (index & 7);

    });

    return packed.buffer;
}

/** Whether a sample is set in a shared mask, see packSeen. */
export function packedFlag(packed: Uint8Array, index: number): boolean
{
    return (packed[index >> 3] & (1 << (index & 7))) !== 0;
}

/** Whether the party has seen a point, by the sample it falls in. Off the map counts as unseen. */
export function wasSeen({ columns, rows, sample, seen }: Explored, { x, y }: Point): boolean
{
    const column = Math.floor(x / sample);
    const row = Math.floor(y / sample);

    return column >= 0 && column < columns && row >= 0 && row < rows && seen[row * columns + column] === 1;
}

/**
 * Marks every sample whose centre lies in the polygon as seen, or as unseen again when the game
 * master hides it. True when any changed.
 */
export function markSeen(explored: Explored, polygon: Point[], flag = 1): boolean
{
    const { columns, rows, sample, seen } = explored;
    const xs = polygon.map((point) => point.x);
    const ys = polygon.map((point) => point.y);
    const firstColumn = Math.max(0, Math.floor(Math.min(...xs) / sample));
    const lastColumn = Math.min(columns - 1, Math.floor(Math.max(...xs) / sample));
    const firstRow = Math.max(0, Math.floor(Math.min(...ys) / sample));
    const lastRow = Math.min(rows - 1, Math.floor(Math.max(...ys) / sample));
    let changed = false;

    for (let row = firstRow; row <= lastRow; row++)
    {
        // Where the outline crosses this row, once for all its samples: a sample is inside with an
        // odd number of crossings to its right, as in insidePolygon.
        const y = (row + 0.5) * sample;
        const crossings: number[] = [];

        polygon.forEach((a, index) =>
        {
            const b = polygon.at(index - 1) ?? a;

            if (a.y > y !== b.y > y)
                crossings.push(((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x);

        });
        crossings.sort((first, second) => first - second);

        let passed = 0;

        for (let column = firstColumn; column <= lastColumn; column++)
        {
            const index = row * columns + column;

            while (crossings[passed] <= (column + 0.5) * sample)
                passed++;

            if (seen[index] !== flag && (crossings.length - passed) % 2 === 1)
            {
                seen[index] = flag;
                changed = true;
            }
        }
    }

    return changed;
}

/** Draws on the sharp shape in world pixels. */
function shapeContext(layers: FogLayers): CanvasRenderingContext2D
{
    const ctx = context(layers.shape);

    ctx.setTransform(layers.scale, 0, 0, layers.scale, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.filter = 'none';
    ctx.fillStyle = '#000';

    return ctx;
}

/** The part of a polygon on the same side of a wall's line as a point. */
function keepSide(polygon: Point[], wall: Wall, point: Point): Point[]
{
    const side = (at: Point) => (wall.x2 - wall.x1) * (at.y - wall.y1) - (wall.y2 - wall.y1) * (at.x - wall.x1);
    const keep = Math.sign(side(point));

    if (keep === 0)
        return polygon;

    const kept: Point[] = [];

    polygon.forEach((current, index) =>
    {
        const next = polygon[(index + 1) % polygon.length];
        const a = side(current) * keep;
        const b = side(next) * keep;

        if (a >= 0)
            kept.push(current);

        if (a >= 0 !== b >= 0)
        {
            const t = a / (a - b);

            kept.push({ x: current.x + (next.x - current.x) * t, y: current.y + (next.y - current.y) * t });
        }
    });

    return kept;
}

/** Adds what the game master reveals, a box or a circle, to the sharp shape, or cuts it out. */
export function shapePolygon(layers: FogLayers, polygon: Point[], hide = false)
{
    const ctx = shapeContext(layers);

    ctx.globalCompositeOperation = hide ? 'destination-out' : 'source-over';

    ctx.beginPath();

    for (const point of polygon)
        ctx.lineTo(point.x, point.y);

    ctx.fill();
}

/**
 * Adds samples, by index: what was seen on another screen, or here before a reload, which only
 * comes as samples. Softened like the light, but a square near a wall is cut to the side of that
 * wall its middle is on, so seen before never reaches past a wall here either.
 * ponytail: every square is checked against every wall, once per reload. Bucket the walls by
 * cell if a huge imported map ever opens slowly.
 */
export function shapeSamples(
    layers: FogLayers,
    scenario: Scenario,
    explored: Explored,
    indices: Iterable<number>,
    settings: FogSettings,
)
{
    const ctx = shapeContext(layers);
    const { columns, sample } = explored;
    const soft = scenario.grid.size * lampOf(settings).blur;
    // How far from its middle a softened square reaches.
    const reach = sample / 2 + soft * 2;
    const walls = scenario.walls.filter((wall) => wall.blocksSight);
    const byWalls: { x: number; y: number; middle: Point; close: Wall[] }[] = [];

    ctx.filter = `blur(${soft * layers.scale}px)`;
    ctx.beginPath();

    for (const index of indices)
    {
        const x = (index % columns) * sample;
        const y = Math.floor(index / columns) * sample;
        const middle = { x: x + sample / 2, y: y + sample / 2 };
        const close = walls.filter(
            (wall) =>
                Math.max(wall.x1, wall.x2) >= middle.x - reach &&
                Math.min(wall.x1, wall.x2) <= middle.x + reach &&
                Math.max(wall.y1, wall.y2) >= middle.y - reach &&
                Math.min(wall.y1, wall.y2) <= middle.y + reach,
        );

        // Squares in the open go in one path, and one fill.
        if (close.length === 0)
            ctx.rect(x, y, sample, sample);
        else
            byWalls.push({ x, y, middle, close });

    }

    ctx.fill();

    for (const { x, y, middle, close } of byWalls)
    {
        const room = close.reduce((area, wall) => keepSide(area, wall, middle), [
            { x: middle.x - reach, y: middle.y - reach },
            { x: middle.x + reach, y: middle.y - reach },
            { x: middle.x + reach, y: middle.y + reach },
            { x: middle.x - reach, y: middle.y + reach },
        ]);

        if (room.length < 3)
            continue;

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(room[0].x, room[0].y);

        for (const point of room.slice(1))
            ctx.lineTo(point.x, point.y);

        ctx.closePath();
        ctx.clip();
        ctx.fillRect(x, y, sample, sample);
        ctx.restore();
    }

    ctx.filter = 'none';
}

/** Forgets the sharp shape, when the fog is reset. */
export function clearShape(layers: FogLayers)
{
    const ctx = context(layers.shape);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, layers.shape.width, layers.shape.height);
}

function canvas(width: number, height: number): HTMLCanvasElement
{
    const created = document.createElement('canvas');

    created.width = width;
    created.height = height;

    return created;
}

/** The 2D context of a canvas this file created, which always has one. */
function context(target: HTMLCanvasElement): CanvasRenderingContext2D
{
    return target.getContext('2d') as CanvasRenderingContext2D;
}

export function createFogLayers(scenario: Scenario, explored: Explored, settings: FogSettings): FogLayers
{
    const scale = Math.min(
        1,
        fogCellPixels / scenario.grid.size,
        maxFogSide / Math.max(scenario.width, scenario.height),
    );
    const width = Math.ceil(scenario.width * scale);
    const height = Math.ceil(scenario.height * scale);

    const layers: FogLayers = {
        scale,
        fog: canvas(width, height),
        previous: canvas(width, height),
        blend: canvas(width, height),
        smoke: canvas(width, height),
        edge: edgeOf(width, height),
        memory: canvas(explored.columns, explored.rows),
        shape: canvas(width, height),
        remembered: canvas(width, height),
        light: canvas(width, height),
        sight: canvas(width, height),
        pattern: null,
        tint: '',
        changedAt: -Infinity,
        blended: false,
    };

    // What was seen before these layers existed, like the server's fog arriving first, only
    // has its samples to go by.
    const seen: number[] = [];

    explored.seen.forEach((flag, index) =>
    {
        if (flag)
            seen.push(index);

    });
    shapeSamples(layers, scenario, explored, seen, settings);

    return layers;
}

/**
 * A canvas clear in the middle and opaque at its border, an oval fade so it shows no line or
 * corner of its own.
 */
function edgeOf(width: number, height: number): HTMLCanvasElement
{
    const edge = canvas(width, height);
    const ctx = context(edge);
    const fade = ctx.createRadialGradient(0, 0, 0.5, 0, 0, 0.95);

    fade.addColorStop(0, 'transparent');
    fade.addColorStop(1, '#000');
    ctx.setTransform(width / 2, 0, 0, height / 2, width / 2, height / 2);
    ctx.fillStyle = fade;
    ctx.fillRect(-1, -1, 2, 2);

    return edge;
}

/** Repaints the fog from what has been seen and what the tokens see now. */
export function composeFog(
    layers: FogLayers,
    scenario: Scenario,
    explored: Explored,
    viewers: Viewer[],
    segments: Segment[],
    settings: FogSettings,
)
{
    const { scale, fog, memory, previous } = layers;
    const ctx = context(fog);
    // Half a cell of soft edge between seen and unseen.
    const blur = `blur(${scenario.grid.size * 0.5 * scale}px)`;
    const previousCtx = context(previous);

    // What shows right now, kept to blend from, see drawFog. A walking token changes the fog
    // faster than a change blends in, so that is often a blend, not the last fog: starting from
    // the last fog instead made the fog jump ahead at every step.
    previousCtx.globalCompositeOperation = 'copy';
    previousCtx.drawImage(layers.blended ? layers.blend : fog, 0, 0);
    layers.changedAt = performance.now();

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.filter = 'none';
    ctx.fillStyle = scenario.outside ?? defaultOutside;
    ctx.fillRect(0, 0, fog.width, fog.height);

    const memoryCtx = context(memory);
    const pixels = memoryCtx.createImageData(explored.columns, explored.rows);

    explored.seen.forEach((seen, index) =>
    {
        pixels.data[index * 4 + 3] = seen * 255;
    });
    memoryCtx.putImageData(pixels, 0, 0);

    const near = scenario.grid.size * clearCells;
    const far = Math.max(near * 2, scenario.width, scenario.height);
    const lightCtx = context(layers.light);

    lightCtx.setTransform(1, 0, 0, 1, 0, 0);
    lightCtx.globalCompositeOperation = 'source-over';
    lightCtx.clearRect(0, 0, fog.width, fog.height);

    // Each player's light on its own, then added up.
    for (const viewer of viewers)
    {
        drawSight(layers, scenario, segments, viewer, near, far, settings);
        lightCtx.drawImage(layers.sight, 0, 0);
    }

    // What is lit now is seen from now on, soft along its shadows like the light itself.
    const shapeCtx = context(layers.shape);

    shapeCtx.setTransform(1, 0, 0, 1, 0, 0);
    shapeCtx.globalCompositeOperation = 'source-over';
    shapeCtx.drawImage(layers.light, 0, 0);

    // Seen before: the samples stretched and blurred, then cut to that shape, so the soft edge
    // of the coarse samples never reaches past a wall.
    const rememberedCtx = context(layers.remembered);

    rememberedCtx.setTransform(1, 0, 0, 1, 0, 0);
    rememberedCtx.globalCompositeOperation = 'source-over';
    rememberedCtx.clearRect(0, 0, fog.width, fog.height);
    rememberedCtx.filter = blur;
    rememberedCtx.imageSmoothingEnabled = true;
    rememberedCtx.drawImage(
        memory,
        0,
        0,
        explored.columns * explored.sample * scale,
        explored.rows * explored.sample * scale,
    );
    rememberedCtx.filter = 'none';
    rememberedCtx.globalCompositeOperation = 'destination-in';
    rememberedCtx.drawImage(layers.shape, 0, 0);
    rememberedCtx.globalCompositeOperation = 'source-over';

    // The light dims towards its own edge, blurred and cut back to itself, so it fades into the
    // fog at a wall too without ever reaching past it. Narrow, or a thin strip of light through a
    // door blurs away. The sight canvas is free again by now.
    const softCtx = context(layers.sight);
    const inner = scenario.grid.size * settings.softness * 0.25 * scale;

    softCtx.setTransform(1, 0, 0, 1, 0, 0);
    softCtx.globalCompositeOperation = 'source-over';
    softCtx.clearRect(0, 0, fog.width, fog.height);
    softCtx.filter = inner > 0 ? `blur(${inner}px)` : 'none';
    softCtx.drawImage(layers.light, 0, 0);
    softCtx.filter = 'none';
    softCtx.globalCompositeOperation = 'destination-in';
    softCtx.drawImage(layers.light, 0, 0);
    softCtx.globalCompositeOperation = 'source-over';

    // Both cut holes in the shadow rather than paint on it.
    ctx.globalCompositeOperation = 'destination-out';
    ctx.globalAlpha = settings.memory;
    ctx.drawImage(layers.remembered, 0, 0);
    ctx.globalAlpha = 1;
    ctx.drawImage(layers.sight, 0, 0);
    ctx.globalCompositeOperation = 'source-over';

    // A pixel of blur over the whole fog, so a hard edge, like the light at a wall, has no steps
    // once the small canvas is stretched over the screen. Through the free remembered canvas.
    rememberedCtx.globalCompositeOperation = 'copy';
    rememberedCtx.drawImage(fog, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, fog.width, fog.height);
    ctx.filter = 'blur(1px)';
    ctx.drawImage(layers.remembered, 0, 0);
    ctx.filter = 'none';
}

/** The same polygon, wound the same way round as every other, so a path of several unites them. */
function clockwise(polygon: Point[]): Point[]
{
    let area = 0;

    polygon.forEach((point, index) =>
    {
        const next = polygon[(index + 1) % polygon.length];

        area += (next.x - point.x) * (next.y + point.y);
    });

    return area > 0 ? polygon : [...polygon].reverse();
}

/**
 * One player's light on layers.sight: what their lamp sees, see lampOf, brightest close by.
 * The views are added up, so where all five reach it is fully lit and where only some do it is
 * partly, the soft edge of a shadow. The light blur that smooths the steps is cut off where the
 * furthest view ends, so it never crosses a wall.
 */
function drawSight(
    layers: FogLayers,
    scenario: Scenario,
    segments: Segment[],
    { origin, polygon }: Viewer,
    near: number,
    far: number,
    settings: FogSettings,
)
{
    const ctx = context(layers.sight);
    const lamp = lampOf(settings);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.filter = 'none';
    ctx.clearRect(0, 0, layers.sight.width, layers.sight.height);

    const spread = scenario.grid.size * lamp.spread;
    // A lamp point past a wall the player stands against would light the other side.
    const around = [0, 1, 2, 3]
        .map((quarter) =>
        {
            const angle = Math.PI / 4 + (quarter * Math.PI) / 2;

            return { x: origin.x + Math.cos(angle) * spread, y: origin.y + Math.sin(angle) * spread };
        })
        .filter((eye) => inSight(scenario.walls, origin, eye));
    const views = [polygon, ...around.map((eye) => visibilityPolygon(eye, segments))]
        .filter((view) => view.length >= 3)
        .map(clockwise);

    if (views.length === 0)
        return;

    const trace = (view: Point[]) =>
    {
        ctx.moveTo(view[0].x, view[0].y);

        for (const point of view.slice(1))
            ctx.lineTo(point.x, point.y);

        ctx.closePath();
    };

    const light = ctx.createRadialGradient(origin.x, origin.y, near, origin.x, origin.y, far);

    light.addColorStop(0, 'rgb(0 0 0 / 1)');
    light.addColorStop(1, `rgb(0 0 0 / ${1 - settings.haze})`);
    ctx.setTransform(layers.scale, 0, 0, layers.scale, 0, 0);
    ctx.save();
    ctx.beginPath();
    views.forEach(trace);
    ctx.clip();
    ctx.filter = lamp.blur > 0 ? `blur(${scenario.grid.size * lamp.blur * layers.scale}px)` : 'none';
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 1 / views.length;
    ctx.fillStyle = light;

    for (const view of views)
    {
        ctx.beginPath();
        trace(view);
        ctx.fill();
    }

    ctx.restore();
}

/**
 * Smooth 0 to 1 noise in a square that tiles, so the smoke repeats without a seam. Only its alpha
 * counts: the fog and every mist give it their own colour.
 */
function smokeTile(): HTMLCanvasElement
{
    const size = tileSize;
    const tile = canvas(size, size);
    const ctx = context(tile);
    const pixels = ctx.createImageData(size, size);
    /** Coarse to fine: lattice cells across the tile, and how much each layer adds. */
    const octaves = [
        { cells: 4, weight: 0.55 },
        { cells: 8, weight: 0.3 },
        { cells: 16, weight: 0.15 },
    ].map((octave) => ({
        ...octave,
        values: Array.from({ length: octave.cells * octave.cells }, () => Math.random()),
    }));
    const smooth = (t: number) => t * t * (3 - 2 * t);

    for (let y = 0; y < size; y++)
    {
        for (let x = 0; x < size; x++)
        {
            let noise = 0;

            for (const { cells, weight, values } of octaves)
            {
                const fx = (x / size) * cells;
                const fy = (y / size) * cells;
                const x0 = Math.floor(fx);
                const y0 = Math.floor(fy);
                // Wrapping the lattice at the edge is what makes the tile seamless.
                const x1 = (x0 + 1) % cells;
                const y1 = (y0 + 1) % cells;
                const tx = smooth(fx - x0);
                const ty = smooth(fy - y0);
                const top = values[y0 * cells + x0] * (1 - tx) + values[y0 * cells + x1] * tx;
                const bottom = values[y1 * cells + x0] * (1 - tx) + values[y1 * cells + x1] * tx;

                noise += (top * (1 - ty) + bottom * ty) * weight;
            }

            const index = (y * size + x) * 4;

            pixels.data[index + 3] = Math.round(noise ** 1.5 * 255);
        }
    }

    ctx.putImageData(pixels, 0, 0);

    return tile;
}

let sharedTile: HTMLCanvasElement | null = null;

/** Smoke a shade off the fog's colour, lighter on a dark one and darker on a light one. */
function smokeColour(fog: string): string
{
    const light = [1, 3, 5].reduce((sum, at) => sum + parseInt(fog.slice(at, at + 2), 16), 0) > 3 * 128;

    return mix(fog, light ? ground : ink, 0.22);
}

/** The smoke tile in one colour, its shape kept. */
function tinted(tile: HTMLCanvasElement, colour: string): HTMLCanvasElement
{
    const copy = canvas(tile.width, tile.height);
    const ctx = context(copy);

    ctx.fillStyle = colour;
    ctx.fillRect(0, 0, copy.width, copy.height);
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(tile, 0, 0);

    return copy;
}

/**
 * In cells, so the smoke looks the same whatever the canvas's resolution: how wide one tile of
 * smoke is, and how many cells a second it drifts.
 */
const drift = [
    { across: 14, x: 0.18, y: 0.07, alpha: 0.35 },
    { across: 26, x: -0.12, y: 0.15, alpha: 0.3 },
];

/** Fills a canvas with the two drifting layers of smoke, cell being one grid cell in its pixels. */
function fillSmoke(ctx: CanvasRenderingContext2D, pattern: CanvasPattern, cell: number, time: number, strength: number)
{
    const seconds = time / 1000;

    ctx.fillStyle = pattern;

    for (const layer of drift)
    {
        pattern.setTransform(
            new DOMMatrix()
                .translate(seconds * layer.x * cell, seconds * layer.y * cell)
                .scale((layer.across * cell) / tileSize),
        );
        ctx.globalAlpha = Math.min(1, layer.alpha * strength);
        ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    }

    ctx.globalAlpha = 1;
}

/**
 * Draws the fog over the map, under the world transform the caller set. Two layers of the smoke
 * tile at different sizes drift in different directions, then are cut to the fog's shape, so
 * the smoke is thick in the shadow, faint where it was seen before and gone where it is lit.
 * Fog and smoke are put together on the small canvas first, so only one picture is stretched
 * over the whole screen each frame: on a 4K screen that stretch is the slow part.
 */
export function drawFog(
    ctx: CanvasRenderingContext2D,
    layers: FogLayers,
    scenario: Scenario,
    time: number,
    look: FogLook,
)
{
    const { smoke, blend, previous } = layers;
    const smokeCtx = context(smoke);
    // Never below 0: a fog redrawn during a frame is stamped a moment after that frame's clock,
    // and the browser ignores an alpha below 0, which drew both fogs whole for one frame.
    const { fade } = look.settings;
    const progress = look.fade && fade > 0 ? Math.min(1, Math.max(0, (time - layers.changedAt) / fade)) : 1;
    let fog = layers.fog;

    // Halfway through a change, the old fog blends out under the new one.
    if (progress < 1)
    {
        const blendCtx = context(blend);

        // Added up rather than laid over each other, so the two shares always make one whole:
        // laid over, a shadow half faded out and half in came out a quarter see-through, and
        // as each fade starts from the last one, see composeFog, that grew until the map showed.
        blendCtx.globalCompositeOperation = 'copy';
        blendCtx.globalAlpha = 1 - progress;
        blendCtx.drawImage(previous, 0, 0);
        blendCtx.globalCompositeOperation = 'lighter';
        blendCtx.globalAlpha = progress;
        blendCtx.drawImage(layers.fog, 0, 0);
        blendCtx.globalCompositeOperation = 'source-over';
        blendCtx.globalAlpha = 1;
        fog = blend;
    }

    layers.blended = progress < 1;

    sharedTile ??= smokeTile();

    const tint = smokeColour(scenario.outside ?? defaultOutside);

    if (layers.tint !== tint)
    {
        layers.pattern = smokeCtx.createPattern(tinted(sharedTile, tint), 'repeat');
        layers.tint = tint;
    }

    smokeCtx.setTransform(1, 0, 0, 1, 0, 0);
    smokeCtx.globalCompositeOperation = 'source-over';
    smokeCtx.clearRect(0, 0, smoke.width, smoke.height);

    if (layers.pattern)
    {
        fillSmoke(smokeCtx, layers.pattern, scenario.grid.size * layers.scale, time, look.settings.smoke);
        smokeCtx.globalCompositeOperation = 'destination-in';
        smokeCtx.drawImage(fog, 0, 0);
        smokeCtx.globalCompositeOperation = 'destination-out';
        smokeCtx.drawImage(layers.edge, 0, 0);
    }

    // The fog goes under the smoke.
    smokeCtx.globalCompositeOperation = 'destination-over';
    smokeCtx.drawImage(fog, 0, 0);
    smokeCtx.globalCompositeOperation = 'source-over';

    // The browser's plain smoothing: its 'high' setting cost four times as much on a 4K screen
    // and looks no different on fog that is blurred anyway.
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'low';
    ctx.globalAlpha = look.opacity;

    ctx.drawImage(smoke, 0, 0, scenario.width, scenario.height);

    // Stretched, the canvas's outer pixels fade out over a pixel of their own, which let a line
    // of the map show along its border. A frame in the colour around the map covers them.
    ctx.strokeStyle = scenario.outside ?? defaultOutside;
    ctx.lineWidth = 2 * (2 / layers.scale + 1 / ctx.getTransform().a);
    ctx.strokeRect(0, 0, scenario.width, scenario.height);
    ctx.globalAlpha = 1;
}

/** How the mist tool's next area looks, see Mist in types.ts. */
export type MistLook = Pick<Mist, 'color' | 'density'>;

/** The mist tool's swatches: grey haze, green poison, purple arcane, frost, embers and blood. */
export const mistColors = ['#b4bcc6', '#7fd14f', '#a67cf4', '#7cc8f0', '#f08a4b', '#d0465a'];

/** Mist canvas pixels per grid cell: blurred over half a cell, it needs fewer than the fog. */
const mistCellPixels = 12;

/**
 * The mists' shapes, coloured and blurred, redrawn only when they change, and the canvas the
 * smoke is cut to them on every frame.
 */
interface MistLayers
{
    mists: Mist[];
    width: number;
    height: number;
    cellSize: number;
    scale: number;
    shapes: HTMLCanvasElement;
    smoke: HTMLCanvasElement;
    pattern: CanvasPattern | null;
}

// ponytail: one map's mist at a time, which is all a screen shows.
let mistLayers: MistLayers | null = null;

function mistLayersFor({ mists = [], width, height, grid }: Scenario): MistLayers
{
    if (mistLayers?.mists === mists && mistLayers.width === width && mistLayers.height === height && mistLayers.cellSize === grid.size)
        return mistLayers;

    const scale = Math.min(mistCellPixels / grid.size, maxFogSide / 2 / Math.max(width, height));
    const shapes = canvas(Math.ceil(width * scale), Math.ceil(height * scale));
    const ctx = context(shapes);

    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.filter = `blur(${grid.size * scale * 0.25}px)`;

    for (const mist of mists)
    {
        ctx.beginPath();
        mist.points.forEach((point, index) => (index === 0 ? ctx.moveTo(point.x, point.y) : ctx.lineTo(point.x, point.y)));
        ctx.closePath();
        ctx.globalAlpha = mist.density;
        ctx.fillStyle = mist.color;
        ctx.fill();
    }

    // Eaten into by the smoke, a tile three cells across, so the edges fray and the inside is
    // blotchy rather than an even wash.
    sharedTile ??= smokeTile();

    const ragged = ctx.createPattern(sharedTile, 'repeat');

    if (ragged)
    {
        ragged.setTransform(new DOMMatrix().scale((3 * grid.size) / tileSize));
        ctx.filter = 'none';
        ctx.globalAlpha = 0.8;
        ctx.globalCompositeOperation = 'destination-out';
        ctx.fillStyle = ragged;
        ctx.fillRect(0, 0, width, height);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
    }

    mistLayers = { mists, width, height, cellSize: grid.size, scale, shapes, smoke: canvas(shapes.width, shapes.height), pattern: null };

    return mistLayers;
}

/**
 * Draws the scenario's mists, over the fog and under the world transform the caller set: the
 * fog's smoke, drifting the same way, coloured by and cut to each mist's shape, over a thinner
 * even haze of it, so it reads as moving through the area. time is 0 to keep it still.
 */
export function drawMists(ctx: CanvasRenderingContext2D, scenario: Scenario, time: number)
{
    if (!scenario.mists?.length)
        return;

    const layers = mistLayersFor(scenario);
    const { smoke, shapes } = layers;
    const smokeCtx = context(smoke);

    sharedTile ??= smokeTile();
    layers.pattern ??= smokeCtx.createPattern(sharedTile, 'repeat');

    smokeCtx.globalCompositeOperation = 'source-over';
    smokeCtx.clearRect(0, 0, smoke.width, smoke.height);

    if (layers.pattern)
        fillSmoke(smokeCtx, layers.pattern, scenario.grid.size * layers.scale, time, 3);

    // The smoke's own colour goes, the mist's comes in where both are.
    smokeCtx.globalCompositeOperation = 'source-in';
    smokeCtx.drawImage(shapes, 0, 0);
    smokeCtx.globalCompositeOperation = 'destination-over';
    smokeCtx.globalAlpha = 0.85;
    smokeCtx.drawImage(shapes, 0, 0);
    smokeCtx.globalAlpha = 1;
    smokeCtx.globalCompositeOperation = 'source-over';

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'low';
    ctx.drawImage(smoke, 0, 0, scenario.width, scenario.height);
}
