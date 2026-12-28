import { faArrowUp, faDoorClosed, faDoorOpen, faEyeSlash, faLock, faShield, faSkull, type IconDefinition } from '@fortawesome/free-solid-svg-icons';

import type { Cell, CreatureSize, CutOut, Decal, Grid, HealthState, Point, Scenario, Token, Wall } from '../types';
import { conditionKind, type ConditionKind } from '../content/conditions.ts';
import { closedEye, closedWindow, openWindow } from '../content/windowIcons.ts';

import { toWorld, type Camera } from './camera.ts';
import { accent, blood, bloodDark, brighten, danger, door as doorColour, faded, glass, ground, heal, highlight, ink, defaultOutside, labelGround, lift, mix, paper, paperTokens, tempHp, tokenEdge } from './colours.ts';
import { bakedCutOut, headroom, outline, placed, sideroom } from './cutOut.ts';
import { withoutLock } from './doors.ts';
import { drawFog, drawMists, type FogLayers, type FogLook } from './fog.ts';
import { distance, lerp, type Area } from './geometry.ts';
import { cellAt, cellCenter, cellCorners, hexRadius } from './grid.ts';
import { healthState, stateOf } from './health.ts';
import { drawKept } from './kept.ts';
import { auraReach, cellsAcross, ridesOn } from './size.ts';

/** The floor of a map without a picture, like the demo. */
const floor = '#3a3530';

/** The canvas in CSS pixels, and how many device pixels each one has. */
export interface Viewport
{
    width: number;
    height: number;
    dpr: number;
}

/** A token as it shows mid walk: lift is how high it is off the map, 0 to 1, see map/walk.ts. */
/** A token as drawn: lifted while it walks, and smaller riding on its carrier's ring, see perched. */
/** stuck and hiding: how far its stuck ring and hidden look are in, see withRings in map/view.ts. */
/** stands: where a rider really is, the middle of its aura, while it is drawn on its carrier's ring. */
export type Lifted = Token & { lift?: number; radius?: number; stuck?: number; hiding?: number; stands?: Point };

/**
 * A drop of blood a badly hurt token left as it walked, see map/view.ts: seed shapes it, and
 * alpha fades it out.
 */
export interface Drop extends Point
{
    radius: number;
    seed: number;
    alpha: number;
}

/** Everything one frame shows. */
export interface Scene
{
    scenario: Scenario;
    /** The background picture once it has loaded, null before that or without one. */
    background: CanvasImageSource | null;
    /** A prop's picture once it has loaded, null before that. */
    picture: (src: string) => HTMLImageElement | null;
    /** alpha is how far a token has faded in, 0 to 1, see fadeTokens in map/view.ts. */
    tokens: (Lifted & { alpha?: number })[];
    /** Edit mode: walls and the spawn point show. */
    editing: boolean;
    /** The GM view: every door is marked, as in Edit. A screen for players has doorGlows. */
    doors: boolean;
    /** The doors and windows a screen for players lights up, each with how far it has faded in. */
    doorGlows: { wall: Wall; alpha: number }[];
    /** False for people who reduce motion: what moves on its own, like the turn ring, stands still. */
    motion: boolean;
    /** Null when the fog is off, like in edit mode. */
    fog: FogLayers | null;
    fogLook: FogLook;
    /** Milliseconds, drives the drifting smoke. */
    time: number;
    /** Drawn in world pixels just before the tokens: the path one is about to walk, under them. */
    beneath?: () => void;
    /**
     * On the ground, under the fog: what killed monsters left, alpha fading them in and out, and
     * the drops of the badly hurt.
     */
    decals?: (Decal & { alpha?: number; scale?: number })[];
    drops?: Drop[];
    /** False when the GM turned off the red and the drips on hurt tokens. The skull stays. */
    wounds?: boolean;
    /** The token whose turn it is in a fight, which gets a glowing ring, see Initiative. */
    turn?: string | null;
}

/**
 * A number from 0 to 1 that a text and a salt always give, so a decal or a drip has the same
 * shape on every screen without anyone sending it. FNV-1a, stirred once more at the end, or salts
 * next to each other give numbers next to each other.
 */
function seeded(text: string, salt: number): number
{
    let hash = 2166136261 ^ salt;

    for (const char of text)
        hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);

    hash = Math.imul(hash ^ (hash >>> 15), 0x85ebca6b);
    hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35);

    return ((hash ^ (hash >>> 16)) >>> 0) / 4294967296;
}

/**
 * Adds an uneven round puddle to the path: points around it, each a little nearer or further,
 * joined by curves through the middles between them so it has no corners.
 */
function tracePuddle(ctx: CanvasRenderingContext2D, { x, y }: Point, radius: number, points: number, random: (salt: number) => number)
{
    const edge = Array.from({ length: points }, (_, index) =>
    {
        const turn = ((index + 0.5 * random(index + 100)) / points) * Math.PI * 2;
        const reach = radius * (0.68 + 0.5 * random(index + 120));

        return { x: x + Math.cos(turn) * reach, y: y + Math.sin(turn) * reach };
    });
    const start = lerp(edge[points - 1], edge[0], 0.5);

    ctx.moveTo(start.x, start.y);

    for (const [index, point] of edge.entries())
    {
        const next = lerp(point, edge[(index + 1) % points], 0.5);

        ctx.quadraticCurveTo(point.x, point.y, next.x, next.y);
    }

    ctx.closePath();
}

/** Blood dark where it lies thick, at the middle, fading out towards reach. */
function thickBlood(ctx: CanvasRenderingContext2D, { x, y }: Point, reach: number, alpha: number): CanvasGradient
{
    const fill = ctx.createRadialGradient(x, y, 0, x, y, reach);

    fill.addColorStop(0, faded(bloodDark, alpha));
    fill.addColorStop(1, faded(bloodDark, 0));

    return fill;
}

/**
 * A pool of blood about a creature's size with a few drops beside it, shaped by its id: what a
 * killed monster left, or, scale times as wide, the one a downed player lies in. A little
 * see-through, like a stain, and darker towards the middle.
 */
function drawDecal(ctx: CanvasRenderingContext2D, decal: Decal, grid: Grid, scale = 1)
{
    const radius = tokenRadius(grid, decal.size) * scale;
    const random = (salt: number) => seeded(decal.id, salt);

    // Puddles run together in the middle, then drops around them. One path, so where they overlap
    // is no darker.
    ctx.beginPath();

    for (let index = 0; index < 17; index++)
    {
        const pool = index < 6;
        const turn = random(index) * Math.PI * 2;
        const reach = radius * (pool ? 0.25 + 0.35 * random(index + 20) : 0.9 + 0.55 * random(index + 20));
        const size = radius * (pool ? 0.35 + 0.3 * random(index + 40) : 0.03 + 0.12 * random(index + 40) ** 2);

        tracePuddle(ctx, { x: decal.x + Math.cos(turn) * reach, y: decal.y + Math.sin(turn) * reach }, size, pool ? 9 : 5, (salt) => random(salt + index * 200));
    }

    // One in the very middle, so the others always meet.
    tracePuddle(ctx, decal, radius * 0.6, 9, random);

    ctx.fillStyle = faded(blood, 0.8);
    ctx.fill();
    ctx.fillStyle = thickBlood(ctx, decal, radius, 0.85);
    ctx.fill();
}

/**
 * A drop of blood a walking token left: two small puddles run together, and up to four specks
 * round them, never in a row, so a trail reads as blood rather than as footprints. Solid, so the
 * drops of a smear run together without seams.
 */
function drawDrop(ctx: CanvasRenderingContext2D, { x, y, radius, seed, alpha }: Drop)
{
    const random = (salt: number) => seeded(String(seed), salt);
    const specks = Math.floor(random(0) * 5);

    ctx.beginPath();

    for (let index = 0; index < 2 + specks; index++)
    {
        const blob = index < 2;
        const turn = random(index + 10) * Math.PI * 2;
        const reach = radius * (blob ? 0.8 * index : 1.3 + random(index + 20));
        const size = radius * (blob ? 1 - 0.35 * index * random(index + 30) : 0.12 + 0.22 * random(index + 30));

        tracePuddle(ctx, { x: x + Math.cos(turn) * reach, y: y + Math.sin(turn) * reach }, size, blob ? 7 : 5, (salt) => random(salt + index * 200));
    }

    ctx.fillStyle = faded(blood, alpha);
    ctx.fill();
}

/**
 * How much smaller than the cell's usual token a creature smaller than Medium is drawn, so it reads
 * as small. It still takes and walks whole cells, see map/size.ts.
 */
const shrink: Partial<Record<CreatureSize, number>> = { tiny: 0.55, small: 0.8 };

/** How many cells across a token is drawn, for drawing and for which goes on top. */
export function drawnAcross(size: CreatureSize): number
{
    return cellsAcross(size) * (shrink[size] ?? 1);
}

/** A token's radius, 60 percent across the cells it covers, so the grid shows around it. */
export function tokenRadius(grid: Grid, size: CreatureSize = 'medium'): number
{
    return grid.size * 0.3 * drawnAcross(size);
}

/** A drawn token's radius, a rider's own smaller one, see perched. */
export function shownRadius(grid: Grid, token: Lifted): number
{
    return token.radius ?? tokenRadius(grid, token.size);
}

/** Where on its carrier's ring a rider sits: the upper left, clear of the condition badges. */
const perchAngle = (-135 * Math.PI) / 180;

/**
 * Tokens as they show, each rider moved onto its carrier's ring at under half its size and drawn
 * over it, like a condition badge but bigger: a familiar on a shoulder, a player on their horse.
 * One walking on its own only passes through, so it stays as it is; carried, both walk.
 */
export function perched(tokens: Lifted[], grid: Grid, walking: (id: string) => boolean = () => false): Lifted[]
{
    const riders: Lifted[] = [];
    const rest = tokens.filter((token) =>
    {
        const carrier = tokens.find(
            (other) => other.id !== token.id && ridesOn(grid, token, other) && (!walking(token.id) || walking(other.id)),
        );

        if (!carrier)
            return true;

        const radius = tokenRadius(grid, carrier.size);

        riders.push({ ...token, x: carrier.x + Math.cos(perchAngle) * radius, y: carrier.y + Math.sin(perchAngle) * radius, radius: radius * 0.45, stands: { x: token.x, y: token.y } });

        return false;
    });

    return [...rest, ...riders];
}

/** Fills the current path with a light tint and a thin dashed edge, for an aura. */
function paintAura(ctx: CanvasRenderingContext2D, colour: string, zoom: number)
{
    ctx.fillStyle = faded(colour, 0.1);
    ctx.fill();
    ctx.setLineDash([6 / zoom, 4 / zoom]);
    ctx.strokeStyle = colour;
    ctx.lineWidth = 2 / zoom;
    ctx.stroke();
    ctx.setLineDash([]);
}

/** Draws the current path as a flat stroke, on a soft shadow like the labels', so it reads on a pale floor too. */
function inkTrail(ctx: CanvasRenderingContext2D, colour: string, zoom: number, dash: number[] = [])
{
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.setLineDash(dash.map((length) => length / zoom));

    ctx.shadowColor = 'rgb(0 0 0 / 0.5)';
    ctx.shadowBlur = 6;
    ctx.strokeStyle = colour;
    ctx.lineWidth = 6 / zoom;
    ctx.stroke();
    ctx.restore();
}

/** A trail's dashes, and the dots it turns into where a path should not go, in screen pixels. */
const dashes = [9, 12];
const dots = [0, 12];

/** Fills the current path with a light tint, its edge dashed like a trail: the ruler's circle and cone. */
export function paintArea(ctx: CanvasRenderingContext2D, colour: string, zoom: number)
{
    ctx.fillStyle = faded(colour, 0.18);
    ctx.fill();
    inkTrail(ctx, brighten(colour), zoom, dashes);
}

/**
 * A path through the middle of every cell walked, the way a token is about to go or is going: a
 * dashed trail in its colour, round at the corners, to an X where it ends. What lies past the
 * point at reach, further than the token's speed, is red dots. Sizes are in screen pixels, so it
 * reads the same at any zoom.
 */
export function drawRoute(ctx: CanvasRenderingContext2D, points: Point[], zoom: number, colour: string, reach = points.length - 1)
{
    if (points.length < 2)
        return;

    const end = points[points.length - 1];
    const before = points[points.length - 2];
    const own = brighten(colour);
    // Stops short of the X, so its strokes stay clear.
    const stop = lerp(end, before, Math.min(0.5, 14 / zoom / (distance(end, before) || 1)));
    const trail = [...points.slice(0, -1), stop];

    const stretch = (part: Point[]) =>
    {
        ctx.beginPath();
        ctx.moveTo(part[0].x, part[0].y);

        for (let index = 1; index < part.length - 1; index++)
        {
            const round = 0.3 * Math.min(distance(part[index - 1], part[index]), distance(part[index], part[index + 1]));

            ctx.arcTo(part[index].x, part[index].y, part[index + 1].x, part[index + 1].y, round);
        }

        ctx.lineTo(part[part.length - 1].x, part[part.length - 1].y);
    };

    const past = reach < points.length - 1;

    if (reach > 0)
    {
        stretch(trail.slice(0, reach + 1));
        inkTrail(ctx, own, zoom, dashes);
    }

    if (past)
    {
        stretch(trail.slice(reach));
        inkTrail(ctx, danger, zoom, dots);
    }

    const arm = 6 / zoom;

    ctx.beginPath();
    ctx.moveTo(end.x - arm, end.y - arm);
    ctx.lineTo(end.x + arm, end.y + arm);
    ctx.moveTo(end.x + arm, end.y - arm);
    ctx.lineTo(end.x - arm, end.y + arm);
    inkTrail(ctx, past ? danger : own, zoom);
}

/**
 * The step a path cannot take, from its end to the finger in ground nobody has seen: pale dots,
 * with a label saying why. A straight line that ignores walls, so it gives none away.
 */
export function drawUnknownStep(ctx: CanvasRenderingContext2D, from: Point, to: Point, zoom: number)
{
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    inkTrail(ctx, ink, zoom, dots);
    drawPill(ctx, 'Unknown', to, zoom, ground);
}

/** Fast at first and settling at the end, for a ring sweeping out from a spot. */
const easeOut = (step: number) => 1 - (1 - step) ** 3;

/**
 * A ping, progress 0 to 1 through its life, like sonar: a dot, a soft disc shrinking into it and
 * two crisp rings sweeping out one after the other, the same size on screen at any zoom. With
 * motion reduced, one still ring fades out instead. In the player's colour, or the app's own for
 * the GM.
 */
export function drawPing(ctx: CanvasRenderingContext2D, at: Point & { color?: string }, progress: number, zoom: number, motion: boolean)
{
    const colour = at.color ?? highlight;
    const fade = 1 - progress;
    const rings = motion ? [0, 0.25].map((delay) => (progress - delay) / 0.75) : [0.5];

    ctx.lineWidth = 2 / zoom;

    for (const ring of rings.filter((step) => step > 0 && step < 1))
    {
        ctx.beginPath();
        ctx.arc(at.x, at.y, (6 + easeOut(ring) * 50) / zoom, 0, Math.PI * 2);
        ctx.strokeStyle = faded(colour, motion ? Math.min(1, 1.1 * (1 - ring)) : fade);
        ctx.stroke();
    }

    if (motion && progress < 2 / 3)
    {
        ctx.beginPath();
        ctx.arc(at.x, at.y, (22 * (1 - easeOut(progress * 1.5))) / zoom, 0, Math.PI * 2);
        ctx.fillStyle = faded(colour, 0.25 * fade);
        ctx.fill();
    }

    ctx.beginPath();
    ctx.arc(at.x, at.y, 5 / zoom, 0, Math.PI * 2);
    ctx.fillStyle = faded(colour, fade);
    ctx.fill();
}

/**
 * A held press on its way to calling everyone, progress 0 to 1: a faint track with a crisp arc
 * going round it and a soft disc filling it, in the GM's colour, the same size on screen at any
 * zoom and wide enough to show around a finger.
 */
export function drawHold(ctx: CanvasRenderingContext2D, at: Point, progress: number, zoom: number, colour: string)
{
    const alpha = Math.min(1, progress * 5);
    const reach = 40 / zoom;
    const top = -Math.PI / 2;

    ctx.beginPath();
    ctx.arc(at.x, at.y, reach * easeOut(progress), 0, Math.PI * 2);
    ctx.fillStyle = faded(colour, 0.22 * alpha);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(at.x, at.y, reach, 0, Math.PI * 2);
    ctx.strokeStyle = faded(colour, 0.35 * alpha);
    ctx.lineWidth = 1.5 / zoom;
    ctx.stroke();
    ctx.save();
    ctx.beginPath();
    ctx.arc(at.x, at.y, reach, top, top + progress * Math.PI * 2);
    ctx.strokeStyle = faded(colour, 0.95 * alpha);
    ctx.lineWidth = 3 / zoom;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.restore();
}

/** One target's part of an attack or a heal, where it stood, see SharedHit. */
export interface HitEffect extends Point
{
    radius: number;
    /** Death is an attack that brought a monster to 0. */
    kind: 'attack' | 'heal' | 'death';
}

/**
 * An attack or a heal on a token, progress 0 to 1 through its life. An attack flashes red with
 * three claw slashes drawn across it, a death adds a skull rising from it, and a heal is a soft
 * green glow with pluses floating up. With motion reduced, only the flash or the glow, fading.
 */
export function drawHit(ctx: CanvasRenderingContext2D, hit: HitEffect, progress: number, zoom: number, motion: boolean)
{
    const { x, y, radius } = hit;
    const fade = 1 - progress;

    ctx.save();

    if (hit.kind === 'heal')
    {
        const glow = ctx.createRadialGradient(x, y, radius * 0.2, x, y, radius * (motion ? 1 + progress * 0.6 : 1.3));

        glow.addColorStop(0, faded(heal, 0.6 * fade));
        glow.addColorStop(1, faded(heal, 0));
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(x, y, radius * 1.6, 0, Math.PI * 2);
        ctx.fill();

        if (motion)
        {
            const arm = 5 / zoom;

            ctx.strokeStyle = heal;
            ctx.lineWidth = 3 / zoom;
            ctx.lineCap = 'round';

            // Each plus starts a little after the one before, and rises as it fades.
            for (const [across, delay] of [[-0.5, 0], [0.15, 0.15], [0.55, 0.3]])
            {
                const step = (progress - delay) / (1 - delay);

                if (step <= 0)
                    continue;

                const px = x + across * radius;
                const py = y + radius * 0.4 - step * radius * 1.4;

                ctx.globalAlpha = 1 - step;
                ctx.beginPath();
                ctx.moveTo(px - arm, py);
                ctx.lineTo(px + arm, py);
                ctx.moveTo(px, py - arm);
                ctx.lineTo(px, py + arm);
                ctx.stroke();
            }
        }

        ctx.restore();

        return;
    }

    ctx.beginPath();
    ctx.arc(x, y, radius * 1.1, 0, Math.PI * 2);
    ctx.fillStyle = faded(danger, 0.4 * fade);
    ctx.fill();

    if (motion)
    {
        ctx.lineCap = 'round';

        // Three slashes, each drawn across in a fifth of the life, a little after the one before.
        for (const [index, offset] of [-0.35, 0, 0.35].entries())
        {
            const drawn = Math.min(1, Math.max(0, (progress - index * 0.08) / 0.2));

            if (drawn === 0)
                continue;

            const from = { x: x - radius * 0.7 + offset * radius, y: y - radius * 0.8 };
            const to = { x: from.x + radius * 0.7 * drawn, y: from.y + radius * 1.6 * drawn };

            ctx.beginPath();
            ctx.moveTo(from.x, from.y);
            ctx.lineTo(to.x, to.y);
            ctx.lineWidth = 6 / zoom;
            ctx.strokeStyle = faded(danger, fade);
            ctx.stroke();
            ctx.lineWidth = 2 / zoom;
            ctx.strokeStyle = faded(ink, fade);
            ctx.stroke();
        }
    }

    if (hit.kind === 'death')
    {
        ctx.fillStyle = faded(ink, fade);
        drawIcon(ctx, faSkull, { x, y: y - (motion ? progress * radius : 0) }, radius);
    }

    ctx.restore();
}

/**
 * A token picked as a target for an attack or a heal: a red ring around it with four ticks, like
 * a sight, the same width on screen at any zoom.
 */
export function drawTarget(ctx: CanvasRenderingContext2D, at: Point, radius: number, zoom: number)
{
    const ring = radius + 6 / zoom;

    ctx.save();
    ctx.strokeStyle = danger;
    ctx.lineWidth = 3 / zoom;
    ctx.beginPath();
    ctx.arc(at.x, at.y, ring, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineCap = 'round';
    ctx.beginPath();

    for (const angle of [0, 0.5, 1, 1.5])
    {
        const dx = Math.cos(angle * Math.PI);
        const dy = Math.sin(angle * Math.PI);

        ctx.moveTo(at.x + dx * (ring - 4 / zoom), at.y + dy * (ring - 4 / zoom));
        ctx.lineTo(at.x + dx * (ring + 6 / zoom), at.y + dy * (ring + 6 / zoom));
    }

    ctx.stroke();
    ctx.restore();
}

/**
 * The cells a monster dragged onto the map will take, under where it would land, see setGhost in
 * map/view.ts. Without a grid, the round space it takes.
 */
export function drawFootprint(ctx: CanvasRenderingContext2D, grid: Grid, cells: Cell[], at: Point, radius: number, zoom: number)
{
    ctx.save();
    ctx.fillStyle = faded(highlight, 0.22);
    ctx.strokeStyle = faded(highlight, 0.85);
    ctx.lineWidth = 2 / zoom;
    ctx.lineJoin = 'round';

    if (cells.length === 0)
    {
        ctx.beginPath();
        ctx.arc(at.x, at.y, radius * 1.15, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
    }

    for (const cell of cells)
    {
        const corners = cellCorners(grid, cell);

        ctx.beginPath();
        corners.forEach((corner, index) => (index === 0 ? ctx.moveTo(corner.x, corner.y) : ctx.lineTo(corner.x, corner.y)));
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
    }

    ctx.restore();
}

/** A token picked with the Select tool in Edit: a ring of the app's highlight, with a soft glow. */
export function drawSelected(ctx: CanvasRenderingContext2D, at: Point, radius: number, zoom: number)
{
    const ring = radius + 5 / zoom;

    ctx.save();
    ctx.strokeStyle = faded(highlight, 0.35);
    ctx.lineWidth = 8 / zoom;
    ctx.beginPath();
    ctx.arc(at.x, at.y, ring, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = highlight;
    ctx.lineWidth = 2.5 / zoom;
    ctx.stroke();
    ctx.restore();
}

/**
 * A small rounded label, such as the feet a path costs, the same size at any zoom: above and to
 * the right of the point, or centred on it.
 */
export function drawPill(
    ctx: CanvasRenderingContext2D,
    text: string,
    at: Point,
    zoom: number,
    colour: string,
    scale = 1,
    centred = false,
)
{
    // One screen pixel, times scale, so the pill keeps its size on screen at any zoom.
    const unit = scale / zoom;

    if (centred)
    {
        drawPillAt(ctx, text, { x: at.x, y: at.y - 13 * unit }, unit, colour, { centred: true });

        return;
    }

    // Above and to the right of the point, so a finger on a phone does not cover it.
    drawPillAt(ctx, text, { x: at.x + 14 * unit, y: at.y - 14 * unit - 26 * unit }, unit, colour);
}

/** Font Awesome's icons as Path2D, made when first needed, since only the browser has one. */
const iconPaths = new Map<IconDefinition, Path2D>();

/** An icon in the current fill, its longer side size across, centred on a point. */
function drawIcon(ctx: CanvasRenderingContext2D, icon: IconDefinition, at: Point, size: number)
{
    const [width, height, , , path] = icon.icon;
    const scale = size / Math.max(width, height);
    let shape = iconPaths.get(icon);

    if (!shape)
    {
        shape = new Path2D(Array.isArray(path) ? path.join(' ') : path);
        iconPaths.set(icon, shape);
    }

    ctx.save();
    ctx.translate(at.x - (width * scale) / 2, at.y - (height * scale) / 2);
    ctx.scale(scale, scale);
    ctx.fill(shape);
    ctx.restore();
}

/**
 * A pill with its top left at a point, or its top middle with centred, and an icon before the
 * label if given. unit is one screen pixel in world pixels. The text is ink unless text says
 * otherwise. Hands back the pill's width, to set another beside it.
 */
function drawPillAt(
    ctx: CanvasRenderingContext2D,
    label: string,
    at: Point,
    unit: number,
    colour: string,
    { centred = false, text = ink, icon }: { centred?: boolean; text?: string; icon?: IconDefinition } = {},
): number
{
    const fontSize = 14 * unit;
    const height = 26 * unit;
    // The icon and the gap after it.
    const before = icon ? fontSize + 5 * unit : 0;

    ctx.font = `600 ${fontSize}px 'JetBrains Mono Variable', ui-monospace, monospace`;

    const width = ctx.measureText(label).width + before + 20 * unit;
    const left = centred ? at.x - width / 2 : at.x;
    const top = at.y;

    // The look of the page's tooltips and messages, see .ttrpg-tip in styles/ttrpg.css.
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(left, top, width, height, 8 * unit);
    ctx.shadowColor = 'rgb(0 0 0 / 0.5)';
    ctx.shadowBlur = 16 * unit;
    ctx.shadowOffsetY = 6 * unit;
    ctx.fillStyle = colour;
    ctx.fill();
    ctx.restore();
    ctx.lineWidth = unit;
    ctx.strokeStyle = faded(ink, 0.2);
    ctx.stroke();
    ctx.fillStyle = text;

    if (icon)
        drawIcon(ctx, icon, { x: left + 10 * unit + fontSize / 2, y: top + height / 2 }, fontSize);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, left + (width + before) / 2, top + height / 2 + unit);

    return width;
}

/** The colour of a token's HP bar, green when unhurt, warmer and redder the more hurt. */
const healthColour: Record<HealthState, string> = {
    unhurt: heal,
    hurt: doorColour,
    bloodied: danger,
    critical: danger,
    down: danger,
};

/** A small card for a token's numbers: rounded, or in Tavrn a slip of paper with its corners cut. */
function plate(left: number, top: number, width: number, height: number, corner: number): Path2D
{
    const path = new Path2D();

    if (!paperTokens)
    {
        path.roundRect(left, top, width, height, corner);

        return path;
    }

    const cut = corner * 0.6;
    const right = left + width;
    const bottom = top + height;

    path.moveTo(left + cut, top);
    path.lineTo(right - cut, top);
    path.lineTo(right, top + cut);
    path.lineTo(right, bottom - cut);
    path.lineTo(right - cut, bottom);
    path.lineTo(left + cut, bottom);
    path.lineTo(left, bottom - cut);
    path.lineTo(left, top + cut);
    path.closePath();

    return path;
}

/**
 * A token's numbers on a small card under it, for the screens that have them: the GM's for every
 * token, a phone for its own. In the look of the page's tooltips, see .ttrpg-tip in
 * styles/ttrpg.css: AC behind a muted shield, a hairline, then the HP over a slim bar of how much
 * is left, the only part that takes the colour of how hurt it is. Temp HP follows as a blue +4.
 * Dark in every style and theme, since the map is what it has to read on. No wider than
 * the room it gets, so zoomed out it shrinks with the map. Nothing for a token without numbers.
 */
export function drawHealth(ctx: CanvasRenderingContext2D, token: Lifted, radius: number, zoom: number, room: number)
{
    const { x, y, hp, maxHp, tempHp: temp, ac } = token;
    const top = y + radius;

    if (hp === undefined || maxHp === undefined)
        return;

    // At least as big as its numbers get, and how far its shadow reaches, which is in screen pixels.
    const unit = Math.min(1 / zoom, room / 56);
    const shade = (24 * unit) / ctx.getTransform().a;

    drawKept(
        ctx,
        `${token.id} health`,
        [x, top, room, hp, maxHp, temp, ac, paperTokens, accent, labelGround],
        { left: x - room / 2 - 3 * unit - shade, top: top - shade, right: x + room / 2 + 3 * unit + shade, bottom: top + 42 * unit + shade },
        (on) => paintHealth(on, token, radius, zoom, room),
    );
}

/** The card itself, see drawHealth. */
function paintHealth(ctx: CanvasRenderingContext2D, token: Lifted, radius: number, zoom: number, room: number)
{
    if (token.hp === undefined || token.maxHp === undefined)
        return;

    // Lettered like Tavrn's headings, see Lettering in PLAN.md.
    const lettering = (size: number) => (paperTokens ? `700 ${size}px Skranji, 'Onest Variable', sans-serif` : `600 ${size}px 'Onest Variable', system-ui, sans-serif`);
    const ac = String(token.ac ?? 0);
    const hp = String(token.hp);
    const max = ` / ${token.maxHp}`;
    const temp = token.tempHp ? ` +${token.tempHp}` : '';

    ctx.font = lettering(14);

    // The words at full size, and 56 for the shield and the space around them.
    const full = ctx.measureText(ac).width + ctx.measureText(hp + max + temp).width + 56;
    const unit = Math.min(1 / zoom, room / full);
    const iconSize = 11 * unit;
    const height = 32 * unit;
    const pad = 10 * unit;

    ctx.font = lettering(14 * unit);

    const hpWidth = ctx.measureText(hp).width;
    const maxWidth = ctx.measureText(max).width;
    const numbers = hpWidth + maxWidth + (temp ? ctx.measureText(temp).width : 0);
    const acPart = pad + iconSize + 5 * unit + ctx.measureText(ac).width + pad;
    const width = acPart + pad + numbers + pad;
    const left = token.x - width / 2;
    const top = token.y + radius + 6 * unit;
    const card = plate(left, top, width, height, 10 * unit);

    ctx.save();
    ctx.shadowColor = 'rgb(0 0 0 / 0.4)';
    ctx.shadowBlur = 12 * unit;
    ctx.shadowOffsetY = 4 * unit;

    // A sheet in the accent under it showing past its right and bottom, as under every panel in Tavrn.
    if (paperTokens)
    {
        ctx.fillStyle = accent;
        ctx.fill(plate(left + 2.5 * unit, top + 2.5 * unit, width, height, 10 * unit));
    }

    ctx.fillStyle = labelGround;
    ctx.fill(card);
    ctx.restore();
    ctx.lineWidth = unit;
    ctx.strokeStyle = faded(ink, 0.2);
    ctx.stroke(card);

    const middle = top + height / 2;
    const hpLeft = left + acPart + pad;

    ctx.fillStyle = faded(ink, 0.12);
    ctx.fillRect(left + acPart, top + 8 * unit, unit, height - 16 * unit);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = faded(ink, 0.6);
    drawIcon(ctx, faShield, { x: left + pad + iconSize / 2, y: middle }, iconSize);
    ctx.fillStyle = ink;

    // Centred on the digits' own box, as each font sits its digits differently on the line.
    const glyph = ctx.measureText(ac);

    ctx.fillText(ac, left + pad + iconSize + 5 * unit, middle + (glyph.actualBoundingBoxAscent - glyph.actualBoundingBoxDescent) / 2);

    // Nearly level with the AC, with the bar tucked under it, or the HP crowds the card's top.
    const line = middle - unit;

    ctx.fillText(hp, hpLeft, line);
    ctx.fillStyle = faded(ink, 0.6);
    ctx.fillText(max, hpLeft + hpWidth, line);
    ctx.fillStyle = tempHp;
    ctx.fillText(temp, hpLeft + hpWidth + maxWidth, line);

    const bar = 3 * unit;
    const barTop = middle + 7.5 * unit;

    ctx.beginPath();
    ctx.roundRect(hpLeft, barTop, numbers, bar, paperTokens ? 0 : bar / 2);
    ctx.fillStyle = faded(ink, 0.12);
    ctx.fill();

    if (token.hp <= 0)
        return;

    ctx.beginPath();
    ctx.roundRect(hpLeft, barTop, Math.max(bar, numbers * Math.min(1, token.hp / token.maxHp)), bar, paperTokens ? 0 : bar / 2);
    ctx.fillStyle = healthColour[healthState(token.hp, token.maxHp)];
    ctx.fill();
}

/**
 * How far in from the rim a hurt token's picture is red, as a share of it, and how deep that red
 * is, for each state. The middle stays clear, so the face still reads.
 */
const woundLook: Record<Exclude<HealthState, 'unhurt' | 'down'>, { rim: number; alpha: number }> = {
    hurt: { rim: 0.45, alpha: 0.5 },
    bloodied: { rim: 0.65, alpha: 0.75 },
    critical: { rim: 0.95, alpha: 0.95 },
};

/** How long one drop takes to run down a badly hurt token. */
const dripTime = 3600;

/**
 * Small drops running down a bloodied token's picture, two, or three when critical, fading in and
 * out on the way. Each sets off at its own moment, from the token's id, so a row of hurt tokens
 * does not drip in step. Still, halfway down, when motion is reduced.
 */
function drawDrips(ctx: CanvasRenderingContext2D, token: Lifted, inner: number, critical: boolean, time: number, motion: boolean)
{
    const size = inner * 0.055;

    for (const [index, across] of (critical ? [-0.5, 0.1, 0.55] : [-0.45, 0.5]).entries())
    {
        const phase = motion ? (time / dripTime + seeded(token.id, index)) % 1 : 0.5;
        const x = token.x + across * inner;
        const y = token.y - inner * 0.4 + phase * inner * 1.1;

        ctx.beginPath();
        ctx.moveTo(x, y - size * 3);
        ctx.quadraticCurveTo(x + size * 0.5, y - size, x + size, y);
        ctx.arc(x, y, size, 0, Math.PI);
        ctx.quadraticCurveTo(x - size * 0.5, y - size, x, y - size * 3);
        ctx.fillStyle = faded(blood, 0.9 * Math.sin(Math.PI * phase));
        ctx.fill();
    }
}

/**
 * Fills the current path, or what is drawn so far with source-atop, with how hurt a token looks:
 * red closing in from the rim, or darkened once it is down, and dimmed while it is hidden. Everyone
 * sees the hurt, numbers or not, see map/health.ts. Without wounds, as the GM can set, only down.
 */
function paintState(ctx: CanvasRenderingContext2D, token: Lifted, at: Point, reach: number, wounds: boolean)
{
    const state = stateOf(token);

    if (state === 'down')
    {
        ctx.fillStyle = 'rgb(18 17 19 / 0.7)';
        ctx.fill();
    }
    else if (state && state !== 'unhurt' && wounds)
    {
        const { rim, alpha } = woundLook[state];
        const wound = ctx.createRadialGradient(at.x, at.y, reach * (1 - rim), at.x, at.y, reach);

        wound.addColorStop(0, faded(blood, 0));
        wound.addColorStop(1, faded(blood, alpha));
        ctx.fillStyle = wound;
        ctx.fill();
    }

    if (token.hiding)
    {
        ctx.fillStyle = `rgb(18 17 19 / ${0.5 * token.hiding})`;
        ctx.fill();
    }
}

function drawSquareGrid(ctx: CanvasRenderingContext2D, grid: Grid, area: Area)
{
    const { size, offsetX, offsetY } = grid;

    ctx.beginPath();

    for (let x = offsetX + Math.ceil((area.left - offsetX) / size) * size; x <= area.right; x += size)
    {
        ctx.moveTo(x, area.top);
        ctx.lineTo(x, area.bottom);
    }

    for (let y = offsetY + Math.ceil((area.top - offsetY) / size) * size; y <= area.bottom; y += size)
    {
        ctx.moveTo(area.left, y);
        ctx.lineTo(area.right, y);
    }

    ctx.stroke();
}

/**
 * Outlines every hex that shows. The cells under the area's corners bound the q and r to try;
 * in axial coordinates the area is a slanted shape, so that range holds a few extra hexes,
 * which are skipped by their centre.
 */
function drawHexGrid(ctx: CanvasRenderingContext2D, grid: Grid, area: Area)
{
    const corners = [
        cellAt(grid, { x: area.left, y: area.top }),
        cellAt(grid, { x: area.right, y: area.top }),
        cellAt(grid, { x: area.left, y: area.bottom }),
        cellAt(grid, { x: area.right, y: area.bottom }),
    ];
    const qs = corners.map((cell) => cell.q);
    const rs = corners.map((cell) => cell.r);
    const radius = hexRadius(grid);

    ctx.beginPath();

    for (let q = Math.min(...qs) - 1; q <= Math.max(...qs) + 1; q++)
    {
        for (let r = Math.min(...rs) - 1; r <= Math.max(...rs) + 1; r++)
        {
            const center = cellCenter(grid, { q, r });

            if (
                center.x < area.left - radius ||
                center.x > area.right + radius ||
                center.y < area.top - radius ||
                center.y > area.bottom + radius
            )
                continue;

            const [first, ...rest] = cellCorners(grid, { q, r });

            ctx.moveTo(first.x, first.y);

            for (const corner of rest)
                ctx.lineTo(corner.x, corner.y);

            ctx.closePath();
        }
    }

    ctx.stroke();
}

/** Over a token's picture: drops running down it once it is bloodied, or a skull when it is down. */
function drawMarks(ctx: CanvasRenderingContext2D, token: Lifted, inner: number, time: number, motion: boolean, wounds: boolean)
{
    const state = stateOf(token);

    if (state === 'down')
    {
        ctx.fillStyle = faded(ink, 0.85);
        drawIcon(ctx, faSkull, token, inner * 1.1);
    }
    else if (wounds && (state === 'bloodied' || state === 'critical'))
        drawDrips(ctx, token, inner, state === 'critical', time, motion);

}

/** A hand-cut round sheet: its corners, as a share of a turn and of its radius. */
const sheetCorners = [[0, 1], [0.07, 0.97], [0.16, 1], [0.23, 0.98], [0.32, 1], [0.38, 0.97], [0.47, 0.99], [0.56, 1], [0.62, 0.97], [0.71, 1], [0.79, 0.98], [0.87, 1], [0.94, 0.97]];

/**
 * Such a sheet around a point, turned so no two layers or tokens are cut alike. Simply round in a
 * style without paper tokens.
 */
function sheet({ x, y }: Point, radius: number, turn: number): Path2D
{
    const path = new Path2D();

    if (!paperTokens)
    {
        path.arc(x, y, radius, 0, Math.PI * 2);

        return path;
    }

    for (const [along, reach] of sheetCorners)
    {
        const angle = (along + turn) * Math.PI * 2;

        path.lineTo(x + Math.cos(angle) * radius * reach, y + Math.sin(angle) * radius * reach);
    }

    path.closePath();

    return path;
}

/** Where a picture that sticks out is stained before it goes on the map, made when first needed. */
let figure: CanvasRenderingContext2D | null = null;

/** A picture that sticks out with its token's wounds only where it is drawn, not around it. */
function stained(token: Lifted, avatar: HTMLImageElement, cutOut: CutOut, wounds: boolean): CanvasImageSource
{
    const { naturalWidth: width, naturalHeight: height } = avatar;
    const { middle, top, height: tall } = placed(cutOut);
    const unit = height / tall;

    figure ??= document.createElement('canvas').getContext('2d') as CanvasRenderingContext2D;
    // Setting its size clears it too.
    figure.canvas.width = width;
    figure.canvas.height = height;
    figure.drawImage(avatar, 0, 0);
    figure.globalCompositeOperation = 'source-atop';
    figure.beginPath();
    figure.rect(0, 0, width, height);
    // Around where a figure stands to begin with, so the red stays put however far it sticks out.
    paintState(figure, token, { x: width / 2 - middle * unit, y: (1 - headroom - top) * unit }, headroom * unit, wounds);

    return figure.canvas;
}

/**
 * A token: an edge, a band of its colour, and in that its picture, or its initial while it has
 * none or it is still loading. Cut from paper, each layer drops a shadow on the one below; in Modern
 * it is round and flat, with a dark line between the band and the picture. A picture can stick out
 * over the edge at the top, see map/cutOut.ts.
 */
function drawToken(
    ctx: CanvasRenderingContext2D,
    token: Lifted,
    base: number,
    avatar: HTMLImageElement | null,
    time: number,
    motion: boolean,
    wounds: boolean,
)
{
    const { x, y, color, name, cutOut, hiding, stuck, elevation, conditions } = token;
    const lift = token.lift ?? 0;
    const radius = base * (1 + lift * 0.06);

    drawKept(
        ctx,
        token.id,
        [x, y, base, lift, color, name, avatar, cutOut, hiding, stateOf(token), wounds, paperTokens, tokenEdge],
        // The shadow reaches a third of it past the edge, a picture that sticks out up to three times.
        { left: x - radius * (1.4 + lift), top: y - radius * (avatar ? 3 : 1.4 + lift), right: x + radius * (1.4 + lift), bottom: y + radius * (1.4 + lift) },
        (on) => paintToken(on, token, base, avatar, wounds),
    );

    const inner = radius * (paperTokens ? 0.77 : 0.74);

    drawMarks(ctx, token, inner, time, motion, wounds);

    if (!hiding && !stuck && !elevation && !conditions?.length)
        return;

    // The elevation's shadow is in screen pixels, whatever the zoom.
    const reach = radius * (1.5 + 0.4 / ctx.getTransform().a);

    drawKept(
        ctx,
        `${token.id} signs`,
        [x, y, base, lift, color, hiding, stuck, elevation, conditions, stateOf(token), accent],
        { left: x - reach, top: y - reach, right: x + reach, bottom: y + reach },
        (on) => paintSigns(on, token, base, inner, radius),
    );
}

/** What sits on a token: hidden, stuck, its elevation and its conditions. */
function paintSigns(ctx: CanvasRenderingContext2D, token: Lifted, base: number, inner: number, radius: number)
{
    if (token.hiding)
        drawHidden(ctx, token, inner, radius, token.hiding);

    if (token.stuck)
        drawStuck(ctx, token, radius, token.stuck);

    drawElevation(ctx, token, base);

    // Every value over every badge, so the next badge down never covers one.
    const badges = conditionBadges(token, base);

    for (const badge of badges)
        drawBadge(ctx, badge);

    for (const badge of badges)
        drawBadgeValue(ctx, badge);

}

/** The token itself, see drawToken, without what moves or sits on it. */
function paintToken(ctx: CanvasRenderingContext2D, token: Lifted, base: number, avatar: HTMLImageElement | null, wounds: boolean)
{
    // A walking token grows a touch and its shadow drops, as if picked up off the map.
    const lift = token.lift ?? 0;
    const radius = base * (1 + lift * 0.06);
    const inner = radius * (paperTokens ? 0.77 : 0.74);
    const band = radius * (paperTokens ? 0.94 : 0.925);
    // Where the colour starts, past the dark line in Modern.
    const rim = inner * (paperTokens ? 1 : 1.05);
    const cutOut = token.cutOut ?? (avatar && avatar.naturalHeight !== avatar.naturalWidth ? bakedCutOut : null);
    const out = avatar && cutOut && cutOut.out > 0 ? cutOut : null;
    const turn = seeded(token.id, 0);
    const hole = sheet(token, inner, turn + 0.6);
    // A canvas shadow is in screen pixels, whatever the zoom.
    const scale = ctx.getTransform().a;

    ctx.save();
    ctx.shadowColor = 'rgb(0 0 0 / 0.6)';
    // Tighter in Modern, whose dark edge would run into it and look blurred.
    ctx.shadowBlur = radius * ((paperTokens ? 0.14 : 0.07) + lift * 0.3) * scale;
    ctx.shadowOffsetY = radius * ((paperTokens ? 0.09 : 0.05) + lift * 0.15) * scale;
    ctx.fillStyle = tokenEdge;
    ctx.fill(sheet(token, radius, turn));
    ctx.restore();

    if (paperTokens)
    {
        ctx.fillStyle = 'rgb(0 0 0 / 0.4)';
        ctx.fill(sheet({ x: token.x, y: token.y + radius * 0.03 }, band, turn + 0.3));
    }
    else
    {
        ctx.fillStyle = ground;
        ctx.fill(sheet(token, radius * 0.85, turn));
    }

    ctx.beginPath();
    ctx.arc(token.x, token.y, inner, 0, Math.PI * 2);
    ctx.fillStyle = ground;
    ctx.fill();
    ctx.fillStyle = faded(token.color, 0.35);
    ctx.fill();

    if (avatar && !out)
    {
        const side = Math.min(avatar.naturalWidth, avatar.naturalHeight);

        ctx.save();
        ctx.clip();
        ctx.drawImage(avatar, (avatar.naturalWidth - side) / 2, (avatar.naturalHeight - side) / 2, side, side, token.x - inner, token.y - inner, inner * 2, inner * 2);
        ctx.restore();
    }
    else if (!avatar)
    {
        ctx.fillStyle = paperTokens ? paper : ink;
        ctx.font = `800 ${inner}px 'Onest Variable', system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(token.name.slice(0, 1).toUpperCase(), token.x, token.y + inner * 0.06);
    }

    paintState(ctx, token, token, inner, wounds);

    // The shadow the coloured sheet drops on the picture, from its top edge.
    if (paperTokens)
    {
        const shade = new Path2D();

        shade.arc(token.x, token.y, inner, 0, Math.PI * 2);
        shade.addPath(sheet({ x: token.x, y: token.y + radius * 0.05 }, inner, turn + 0.6));
        ctx.fillStyle = 'rgb(0 0 0 / 0.4)';
        ctx.fill(shade, 'evenodd');
    }

    const ring = sheet(token, band, turn + 0.3);
    const mouth = paperTokens ? hole : sheet(token, rim, 0);

    ring.addPath(mouth);
    ctx.fillStyle = token.color;
    ctx.fill(ring, 'evenodd');

    if (avatar && out)
    {
        // Up to the colour, over the dark line, or that shows as a gap where the picture comes out.
        const { middle, top, height } = placed(out);
        const width = (height * avatar.naturalWidth) / avatar.naturalHeight;
        const opening = new Path2D();
        const plain = !token.hiding && (stateOf(token) ?? 'unhurt') === 'unhurt';

        // Open down to where it bends out of the hole, see outline, and cut by the hole below that.
        opening.addPath(mouth);
        opening.rect(token.x - rim * sideroom, token.y - rim * 3, rim * sideroom * 2, rim * 3.6);
        ctx.save();
        ctx.clip(opening);
        ctx.translate(token.x, token.y);
        ctx.scale(rim, rim);
        ctx.clip(new Path2D(outline));
        ctx.shadowColor = 'rgb(0 0 0 / 0.5)';
        ctx.shadowBlur = radius * 0.08 * scale;
        ctx.shadowOffsetY = radius * 0.04 * scale;
        ctx.drawImage(plain ? avatar : stained(token, avatar, out, wounds), middle - width / 2, top, width, height);
        ctx.restore();
    }
}

/**
 * A token's elevation on a small plate set into the bottom of its ring, clear of a head that sticks
 * out at the top and of the HP under it, and dark like that, in the token's colour: the page's tooltip shadow, an edge like its ring on a wash of
 * it, the arrow in that colour lifted, the feet in ink. Sized by the token like its condition badges, which are drawn over it where they meet. Drawn again over a
 * target's or a picked token's ring, see map/view.ts, without its shadow, which is there already.
 * Nothing on the ground.
 */
export function drawElevation(ctx: CanvasRenderingContext2D, { x, y, elevation, color }: Token, radius: number, shadow = true)
{
    if (!elevation)
        return;

    const fontSize = radius * 0.21;
    const iconSize = fontSize * 0.85;
    const height = fontSize * 1.75;
    const pad = fontSize * 0.55;
    const gap = fontSize * 0.3;
    const feet = String(elevation);
    const unit = ' ft';

    ctx.font = `600 ${fontSize}px 'JetBrains Mono Variable', ui-monospace, monospace`;

    const feetWidth = ctx.measureText(feet).width;
    const width = pad + iconSize + gap + feetWidth + ctx.measureText(unit).width + pad;
    const left = x - width / 2;
    const middle = y + radius * 0.86;
    const top = middle - height / 2;
    const card = plate(left, top, width, height, height * 0.3);

    ctx.save();

    if (shadow)
    {
        ctx.shadowColor = 'rgb(0 0 0 / 0.5)';
        ctx.shadowBlur = height * 0.6;
        ctx.shadowOffsetY = height * 0.2;
    }

    ctx.fillStyle = labelGround;
    ctx.fill(card);
    ctx.restore();

    ctx.fillStyle = faded(color, 0.35);
    ctx.fill(card);
    ctx.lineWidth = radius * 0.03;
    ctx.strokeStyle = color;
    ctx.stroke(card);

    ctx.fillStyle = lift(color);
    drawIcon(ctx, faArrowUp, { x: left + pad + iconSize / 2, y: middle }, iconSize);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = ink;
    ctx.fillText(feet, left + pad + iconSize + gap, middle + fontSize * 0.05);
    ctx.fillStyle = faded(ink, 0.6);
    ctx.fillText(unit, left + pad + iconSize + gap + feetWidth, middle + fontSize * 0.05);
}

/** A token across a wall, see stuckAt in map/spawn.ts: a red dashed ring for the GM to see, faded by amount. */
function drawStuck(ctx: CanvasRenderingContext2D, token: Lifted, radius: number, amount: number)
{
    ctx.save();
    ctx.globalAlpha *= amount;
    ctx.beginPath();
    ctx.arc(token.x, token.y, radius * 1.2, 0, Math.PI * 2);
    ctx.setLineDash([radius * 0.25, radius * 0.15]);
    ctx.lineWidth = radius * 0.1;
    ctx.strokeStyle = danger;
    ctx.stroke();
    ctx.restore();
}

/**
 * A token kept from the other players, see isConcealed in content/conditions.ts, as only the GM's
 * screens and its own player's get it: an eye struck through over it, unless the skull of
 * a downed one is there already, and a dashed line around it. paintState dims it.
 */
function drawHidden(ctx: CanvasRenderingContext2D, token: Lifted, inner: number, radius: number, amount: number)
{
    ctx.save();
    ctx.globalAlpha *= amount;

    if (stateOf(token) !== 'down')
    {
        ctx.fillStyle = faded(ink, 0.8);
        drawIcon(ctx, faEyeSlash, token, inner * 0.9);
    }

    ctx.beginPath();
    ctx.arc(token.x, token.y, radius * 1.1, 0, Math.PI * 2);
    ctx.setLineDash([radius * 0.18, radius * 0.12]);
    ctx.lineWidth = radius * 0.06;
    ctx.strokeStyle = faded(ink, 0.7);
    ctx.stroke();
    ctx.restore();
}

/** A condition on a token as it shows: a small round badge on its ring, see conditionBadges. */
export interface Badge extends Point
{
    tokenId: string;
    radius: number;
    kind: ConditionKind;
    value?: number;
}

/** Degrees clockwise from the right: a side's lowest badge, above the HP under the token. */
const badgeLowest = 35;
/** And the highest, once a side is full, so the top two still have room between them. */
const badgeHighest = -70;
/** Between two badges on a side, while they fit. */
const badgeStep = 40;

/**
 * Where a token's conditions sit: badges down its right side, then down its left in the mirrored
 * slots, so both sides line up and the bottom stays free for the HP. A side has three slots from
 * the bottom up, the first at the upper right, and more once there are over six, closer together
 * and smaller so they never overlap. One the app does not know is left out.
 */
export function conditionBadges(token: Token, radius: number): Badge[]
{
    const shown = (token.conditions ?? []).flatMap((condition) =>
    {
        const kind = conditionKind(condition.id);

        return kind ? [{ kind, value: condition.value }] : [];
    });
    const slots = Math.max(3, Math.ceil(shown.length / 2));
    const step = Math.min(badgeStep, (badgeLowest - badgeHighest) / (slots - 1));
    const size = radius * Math.min(0.3, 0.95 * Math.sin(((step / 2) * Math.PI) / 180));

    return shown.map(({ kind, value }, index) =>
    {
        const right = ((badgeLowest - (slots - 1 - (index % slots)) * step) * Math.PI) / 180;
        // The left mirrors the right across the token's middle.
        const angle = index < slots ? right : Math.PI - right;

        return { tokenId: token.id, x: token.x + Math.cos(angle) * radius, y: token.y + Math.sin(angle) * radius, radius: size, kind, value };
    });
}

/** The badge on top under a point, the last token drawn winning, for its name on hover or tap. */
export function conditionBadgeAt(tokens: Lifted[], grid: Grid, at: Point): Badge | undefined
{
    return tokens
        .flatMap((token) => conditionBadges(token, shownRadius(grid, token)))
        .reverse()
        .find((badge) => distance(badge, at) <= badge.radius * 1.2);
}

/** A badge's label, like Frightened 2, or Stable at the most death save successes. */
export function badgeName(badge: Badge): string
{
    if (badge.kind.full && badge.value === badge.kind.max)
        return badge.kind.full;

    return badge.value === undefined ? badge.kind.name : `${badge.kind.name} ${badge.value}`;
}

/** The icon on the app's dark. */
function drawBadge(ctx: CanvasRenderingContext2D, { x, y, radius, kind }: Badge)
{
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fillStyle = ground;
    ctx.fill();
    ctx.lineWidth = radius * 0.12;
    ctx.strokeStyle = faded(ink, 0.6);
    ctx.stroke();
    ctx.fillStyle = ink;
    drawIcon(ctx, kind.icon, { x, y }, radius * 1.1);
}

/** A badge's value, if it has one, in a small accent dot at its bottom right. */
function drawBadgeValue(ctx: CanvasRenderingContext2D, { x, y, radius, value }: Badge)
{
    if (value === undefined)
        return;

    const dot = { x: x + radius * 0.75, y: y + radius * 0.75 };

    ctx.beginPath();
    ctx.arc(dot.x, dot.y, radius * 0.55, 0, Math.PI * 2);
    ctx.fillStyle = accent;
    ctx.fill();
    ctx.fillStyle = ink;
    ctx.font = `700 ${radius * 0.8}px 'JetBrains Mono Variable', ui-monospace, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(value), dot.x, dot.y + radius * 0.05);
}

/**
 * Whose turn it is: the dashes of the ruler's circle slowly going round the token, in the
 * colour of its movement line, see drawRoute.
 */
function drawTurn(ctx: CanvasRenderingContext2D, token: Token, radius: number, time: number, motion: boolean)
{
    const ring = radius * 1.22;
    // Twelve dashes, so they close up evenly at any size.
    const step = (ring * Math.PI * 2) / 12;

    ctx.save();
    ctx.beginPath();
    ctx.arc(token.x, token.y, ring, 0, Math.PI * 2);
    ctx.setLineDash([step * 0.5, step * 0.5]);
    ctx.lineDashOffset = motion ? -((time / 2400) % 1) * step : 0;
    ctx.lineCap = 'round';
    ctx.lineWidth = radius * 0.1;
    ctx.strokeStyle = brighten(token.color);
    ctx.shadowColor = faded(ground, 0.9);
    ctx.shadowBlur = radius * 0.2;
    ctx.stroke();
    ctx.restore();
}

/** Where players appear: a dashed ring with a dot, in the accent colour, clear of a token on it. */
function drawSpawn(ctx: CanvasRenderingContext2D, at: Point, radius: number)
{
    const ring = radius * 1.2;
    // Twelve dashes, so they close up evenly at any size.
    const step = (ring * Math.PI * 2) / 12;

    ctx.beginPath();
    ctx.arc(at.x, at.y, ring, 0, Math.PI * 2);
    ctx.setLineDash([step * 0.55, step * 0.45]);
    ctx.strokeStyle = highlight;
    ctx.lineWidth = radius * 0.12;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(at.x, at.y, radius * 0.18, 0, Math.PI * 2);
    ctx.fillStyle = highlight;
    ctx.fill();
}

/** The dark edge around a wall, a door and its badge, in screen pixels, to read on any picture. */
const wallEdge = 1.5;

const wallColour = () => (paperTokens ? paper : ink);
const doorTint = (wall: Wall) => (wall.door?.window ? glass : doorColour);

/** The plain walls, in two strokes for all of them, so a big map stays fast. */
function drawWalls(ctx: CanvasRenderingContext2D, walls: Wall[], zoom: number)
{
    ctx.beginPath();

    for (const wall of walls)
    {
        if (wall.door)
            continue;

        ctx.moveTo(wall.x1, wall.y1);
        ctx.lineTo(wall.x2, wall.y2);
    }

    ctx.lineCap = 'round';

    for (const [colour, width] of [[labelGround, 3 + 2 * wallEdge], [wallColour(), 3]] as const)
    {
        ctx.strokeStyle = colour;
        ctx.lineWidth = width / zoom;
        ctx.stroke();
    }
}

/** The parts of a wall's line that are there: all of it, or only the two ends of an open door or window. */
export function wallParts(wall: Wall): [Point, Point][]
{
    const [a, b] = [{ x: wall.x1, y: wall.y1 }, { x: wall.x2, y: wall.y2 }];

    return wall.door?.open ? [[a, lerp(a, b, 0.17)], [lerp(a, b, 0.83), b]] : [[a, b]];
}

/**
 * The line of a door or window: whole when closed, only its two ends when open and dashed when hidden.
 */
function drawDoorLine(ctx: CanvasRenderingContext2D, wall: Wall, width: number, edge: number)
{
    const hidden = wall.door?.hidden;

    ctx.lineCap = 'butt';
    ctx.beginPath();

    for (const [start, end] of wallParts(wall))
    {
        ctx.moveTo(start.x, start.y);
        ctx.lineTo(end.x, end.y);
    }

    ctx.strokeStyle = labelGround;
    ctx.lineWidth = width + 2 * edge;
    ctx.stroke();
    ctx.setLineDash(hidden ? [width * 2, width * 1.6] : []);
    ctx.strokeStyle = hidden ? hiddenTint() : doorTint(wall);
    ctx.lineWidth = width;
    ctx.stroke();
    ctx.setLineDash([]);
}

/** Greyed, as the players do not know of it. */
const hiddenTint = () => mix(wallColour(), ground, 0.35);

/** Where the plate of a door or window sits and how big it is, in world pixels. */
export function doorSpot(wall: Wall, cell: number, zoom: number): { at: Point; radius: number }
{
    return {
        at: lerp({ x: wall.x1, y: wall.y1 }, { x: wall.x2, y: wall.y2 }, 0.5),
        // Grows and shrinks a little with the map, so it neither covers a small one nor gets lost on a big one.
        radius: Math.min(18, Math.max(7, 6 + cell * zoom * 0.09)) / zoom,
    };
}

/**
 * A door or window, in its middle: a small icon, closed or open, on a round plate for a door and a square
 * one for a window. A lock or a hidden one shows instead, so players get it withoutLock. The rim is
 * bright while pointed at.
 */
export function drawDoorIcon(ctx: CanvasRenderingContext2D, wall: Wall, cell: number, zoom: number, lit = false)
{
    const { open = false, window = false, locked = false, hidden = false } = wall.door ?? {};
    const { at, radius } = doorSpot(wall, cell, zoom);
    const [shut, ajar] = window ? [closedWindow, openWindow] : [faDoorClosed, faDoorOpen];
    const fill = (style: string, inset: number) =>
    {
        const side = 2 * (radius * 0.92 - inset);

        ctx.fillStyle = style;
        ctx.fill(window ? plate(at.x - side / 2, at.y - side / 2, side, side, side * 0.22) : sheet(at, radius - inset, 0));
    };

    fill(lit ? wallColour() : hiddenTint(), 0);
    fill(labelGround, (lit ? 2 : 1) / zoom);
    ctx.fillStyle = hidden ? hiddenTint() : wallColour();
    drawIcon(ctx, hidden ? faEyeSlash : locked ? faLock : open ? ajar : shut, at, radius * 1.2);
}

/** The same for the GM, with a tag on the corner of a window that lets no light through. */
export function drawDoorBadge(ctx: CanvasRenderingContext2D, wall: Wall, cell: number, zoom: number, lit = false)
{
    drawDoorIcon(ctx, wall, cell, zoom, lit);

    if (!wall.door?.window || wall.door.hidden || !wall.blocksSight)
        return;

    const { at, radius } = doorSpot(wall, cell, zoom);
    const corner = { x: at.x + radius * 0.95, y: at.y - radius * 0.92 };
    const tag = radius * 0.74;

    ctx.fillStyle = hiddenTint();
    ctx.fill(sheet(corner, tag + 1 / zoom, 0.5));
    ctx.fillStyle = labelGround;
    ctx.fill(sheet(corner, tag, 0.5));
    ctx.fillStyle = wallColour();
    drawIcon(ctx, closedEye, corner, tag * 1.6);
}

/** Marks every door and window for the GM. The badges come last, so no line crosses one. */
function markDoors(ctx: CanvasRenderingContext2D, walls: Wall[], cell: number, zoom: number)
{
    const doors = walls.filter((wall) => wall.door);

    for (const wall of doors)
        drawDoorLine(ctx, wall, 3 / zoom, wallEdge / zoom);

    for (const wall of doors)
        drawDoorBadge(ctx, wall, cell, zoom);

}

/** Where door icons lose what a token covers before they go on the map, made when first needed. */
let doorLayer: CanvasRenderingContext2D | null = null;

/**
 * Draws door icons with the shape of the tokens on them cut out. The icons go over the fog and the
 * tokens under it, so this is how a token shows on top of one.
 */
function drawUnderTokens(ctx: CanvasRenderingContext2D, draw: (on: CanvasRenderingContext2D) => void, cut: (on: CanvasRenderingContext2D) => void)
{
    doorLayer ??= document.createElement('canvas').getContext('2d') as CanvasRenderingContext2D;
    // Setting its size clears it too.
    doorLayer.canvas.width = ctx.canvas.width;
    doorLayer.canvas.height = ctx.canvas.height;
    doorLayer.setTransform(ctx.getTransform());
    doorLayer.lineCap = ctx.lineCap;
    draw(doorLayer);
    doorLayer.globalCompositeOperation = 'destination-out';
    cut(doorLayer);

    ctx.save();
    ctx.resetTransform();
    ctx.drawImage(doorLayer.canvas, 0, 0);
    ctx.restore();
}

/**
 * Draws one frame: the background or a plain floor, the grid, the walls, the tokens, the fog and
 * the mist.
 * Everything is drawn in world pixels under one transform, and only the part of the grid on
 * screen is drawn, which keeps a big map cheap when zoomed in.
 */
export function render(
    ctx: CanvasRenderingContext2D,
    { scenario, background, picture, tokens, editing, doors, doorGlows, motion, fog, fogLook, time, beneath, decals = [], drops = [], wounds = true, turn = null }: Scene,
    camera: Camera,
    viewport: Viewport,
)
{
    const { width, height, grid } = scenario;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = scenario.outside ?? defaultOutside;
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);

    const scale = viewport.dpr * camera.zoom;

    ctx.setTransform(scale, 0, 0, scale, viewport.dpr * camera.x, viewport.dpr * camera.y);

    if (background)
        ctx.drawImage(background, 0, 0, width, height);
    else
    {
        ctx.fillStyle = floor;
        ctx.fillRect(0, 0, width, height);
    }

    // The part of the map on screen.
    const topLeft: Point = toWorld(camera, { x: 0, y: 0 });
    const bottomRight: Point = toWorld(camera, { x: viewport.width, y: viewport.height });
    const area: Area = {
        left: Math.max(0, topLeft.x),
        top: Math.max(0, topLeft.y),
        right: Math.min(width, bottomRight.x),
        bottom: Math.min(height, bottomRight.y),
    };

    if (grid.visible && grid.type !== 'none' && area.left < area.right && area.top < area.bottom)
    {
        ctx.save();
        // Hexes along the edge stick out of the map otherwise.
        ctx.beginPath();
        ctx.rect(0, 0, width, height);
        ctx.clip();
        ctx.strokeStyle = grid.color;
        ctx.globalAlpha = grid.opacity;
        // One CSS pixel at any zoom.
        ctx.lineWidth = 1 / camera.zoom;

        if (grid.type === 'hex')
            drawHexGrid(ctx, grid, area);
        else
            drawSquareGrid(ctx, grid, area);

        ctx.restore();
    }

    // Props over the grid, so trees and tables are not cut by its lines.
    for (const prop of scenario.props)
    {
        const image = picture(prop.src);

        if (!image)
            continue;

        ctx.save();
        // Only the GM's screens get hidden props at all, faded like hidden monsters.
        ctx.globalAlpha = prop.hidden ? 0.45 : 1;
        ctx.translate(prop.x, prop.y);
        ctx.rotate(prop.rotation);
        ctx.drawImage(image, -prop.width / 2, -prop.height / 2, prop.width, prop.height);
        ctx.restore();
    }

    for (const decal of decals)
    {
        ctx.globalAlpha = decal.alpha ?? 1;
        drawDecal(ctx, decal, grid, decal.scale);
    }

    ctx.globalAlpha = 1;

    for (const drop of drops)
        drawDrop(ctx, drop);

    // The dark middles over all of them, or each drop of a smear would cut into the one before.
    for (const drop of drops)
    {
        ctx.beginPath();
        ctx.arc(drop.x, drop.y, drop.radius * 0.75, 0, Math.PI * 2);
        ctx.fillStyle = thickBlood(ctx, drop, drop.radius * 0.75, 0.75 * drop.alpha);
        ctx.fill();
    }

    // On a picture the walls are part of the art, so their lines only show while editing. A
    // plain floor, like the demo, needs them to show anything at all.
    if (!background || editing)
    {
        drawWalls(ctx, scenario.walls, camera.zoom);

        for (const wall of scenario.walls)
        {
            if (wall.door)
                drawDoorLine(ctx, wall, 5.5 / camera.zoom, wallEdge / camera.zoom);

        }
    }

    ctx.lineCap = 'round';

    if (editing && !scenario.noSpawn)
        drawSpawn(ctx, scenario.spawn, tokenRadius(grid));

    // Under every token and path, and lighter than the ruler's circle, as several may overlap.
    for (const token of tokens)
    {
        if (!token.aura)
            continue;

        const { x, y } = token.stands ?? token;

        ctx.globalAlpha = token.alpha ?? 1;
        ctx.beginPath();
        ctx.arc(x, y, auraReach(grid, token.size, token.aura), 0, Math.PI * 2);
        paintAura(ctx, token.color, camera.zoom);
    }

    ctx.globalAlpha = 1;
    beneath?.();

    const drawTokens = (on: CanvasRenderingContext2D, some: typeof tokens) =>
    {
        for (const token of some)
        {
            on.globalAlpha = token.alpha ?? 1;

            if (token.id === turn)
                drawTurn(on, token, shownRadius(grid, token), time, motion);

            drawToken(on, token, shownRadius(grid, token), token.avatar ? picture(token.avatar) : null, time, motion, wounds);
        }

        on.globalAlpha = 1;
    };

    drawTokens(ctx, tokens);

    if (fog)
        drawFog(ctx, fog, scenario, time, fogLook);

    const drawDoors = (on: CanvasRenderingContext2D) =>
    {
        // Over the fog, or the GM could not make out a door the players have not found.
        if (doors || editing)
            markDoors(on, scenario.walls, grid.size, camera.zoom);

        // Over the fog too, as a door sits right on the edge of what is seen.
        for (const { wall, alpha } of doorGlows)
        {
            on.globalAlpha = alpha;
            drawDoorIcon(on, withoutLock(wall), grid.size, camera.zoom);
        }

        on.globalAlpha = 1;
    };

    const spots = (doors || editing ? scenario.walls.filter((wall) => wall.door) : doorGlows.map(({ wall }) => wall)).map((wall) => doorSpot(wall, grid.size, camera.zoom));
    // A picture that sticks out reaches three times the token's radius.
    const covering = tokens.filter((token) => spots.some(({ at, radius }) => distance(token, at) < shownRadius(grid, token) * 3 + radius));

    if (covering.length > 0)
        drawUnderTokens(ctx, drawDoors, (on) => drawTokens(on, covering));
    else
        drawDoors(ctx);

    // Over the fog of war, so a poison cloud shows where the players have not been.
    drawMists(ctx, scenario, motion ? time : 0);

}
