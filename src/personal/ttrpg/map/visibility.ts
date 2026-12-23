import type { Point, Scenario, Wall } from '../types';

import { segmentsTouch } from './geometry.ts';

/** A wall as two points, the shape the sight maths works with. */
export interface Segment
{
    a: Point;
    b: Point;
}

/** How far either side of a wall's end the extra rays go, in radians. */
const glance = 1e-5;

/**
 * The walls that block sight, plus the edge of the map, so every ray hits something and the
 * polygon never runs off to infinity.
 */
export function sightSegments(scenario: Scenario): Segment[]
{
    const { width, height } = scenario;
    const corners = [
        { x: 0, y: 0 },
        { x: width, y: 0 },
        { x: width, y: height },
        { x: 0, y: height },
    ];
    const edges = corners.map((a, index) => ({ a, b: corners[(index + 1) % 4] }));

    const walls = scenario.walls
        .filter((wall) => wall.blocksSight)
        .map((wall) => ({ a: { x: wall.x1, y: wall.y1 }, b: { x: wall.x2, y: wall.y2 } }));

    return [...walls, ...edges];
}

/** How far along a ray from origin in direction (dx, dy) it meets the segment, or Infinity. */
function rayHit(origin: Point, dx: number, dy: number, { a, b }: Segment): number
{
    const ex = b.x - a.x;
    const ey = b.y - a.y;
    const denominator = dx * ey - dy * ex;

    // Parallel: the ray runs along the wall or never meets it, and the walls at its ends stop it.
    if (Math.abs(denominator) < 1e-12)
        return Infinity;

    const ox = a.x - origin.x;
    const oy = a.y - origin.y;
    const along = (ox * ey - oy * ex) / denominator;
    const onWall = (ox * dy - oy * dx) / denominator;

    return along >= 0 && onWall >= 0 && onWall <= 1 ? along : Infinity;
}

/** The angles a segment spans seen from origin, with a hair to spare either side. */
function spanOf(origin: Point, { a, b }: Segment): [number, number]
{
    const from = Math.atan2(a.y - origin.y, a.x - origin.x);
    const across = Math.atan2(b.y - origin.y, b.x - origin.x) - from;
    const turn = across > Math.PI ? across - 2 * Math.PI : across < -Math.PI ? across + 2 * Math.PI : across;

    // Standing on the wall or on an end of it, there is no telling which way it goes.
    if (Math.abs(turn) > Math.PI - 0.001 || [a, b].some((end) => end.x === origin.x && end.y === origin.y))
        return [-Infinity, Infinity];

    return [Math.min(from, from + turn) - glance, Math.max(from, from + turn) + glance];
}

/** The index of the first of the sorted angles that is not below one. */
function firstFrom(angles: number[], angle: number): number
{
    let low = 0;
    let high = angles.length;

    while (low < high)
    {
        const middle = (low + high) >> 1;

        if (angles[middle] < angle)
            low = middle + 1;
        else
            high = middle;

    }

    return low;
}

/**
 * What can be seen from origin: a polygon, found by casting a ray at the end of every wall and a
 * hair either side of it, after Red Blob Games' 2D visibility article. The rays either side
 * slip past a wall's end to whatever lies behind it, which gives the shadow its edge.
 */
function sightFrom(origin: Point, segments: Segment[]): Point[]
{
    const angles: number[] = [];
    // Joined walls share their ends, and one set of rays per corner is enough.
    const corners = new Set<string>();

    for (const { a, b } of segments)
    {
        for (const end of [a, b])
        {
            const key = `${end.x},${end.y}`;

            if (corners.has(key))
                continue;

            corners.add(key);

            const angle = Math.atan2(end.y - origin.y, end.x - origin.x);

            angles.push(angle - glance, angle, angle + glance);
        }
    }

    angles.sort((first, second) => first - second);

    const rays = angles.map((angle) => ({ dx: Math.cos(angle), dy: Math.sin(angle), nearest: Infinity }));

    // Each wall only tests the rays that go its way, or a map of a few hundred walls froze a phone.
    for (const segment of segments)
    {
        const [start, end] = spanOf(origin, segment);

        // Angles go round, so a wall across the left side has rays at both ends of the list.
        for (const turn of [-2 * Math.PI, 0, 2 * Math.PI])
        {
            for (let index = firstFrom(angles, start + turn); index < angles.length && angles[index] <= end + turn; index++)
            {
                const ray = rays[index];

                ray.nearest = Math.min(ray.nearest, rayHit(origin, ray.dx, ray.dy, segment));
            }
        }
    }

    return rays
        .filter((ray) => ray.nearest !== Infinity)
        .map(({ dx, dy, nearest }) => ({ x: origin.x + dx * nearest, y: origin.y + dy * nearest }));
}

/** What was seen from where, for each set of walls, latest used last. */
const views = new WeakMap<Segment[], Map<string, Point[]>>();
/** A big party with its lamps, see drawSight in map/fog.ts, and where they walked last. */
const mostViews = 100;

/**
 * What can be seen from origin, see sightFrom. Kept for a while: the fog asks for every player at
 * each step one of them takes, and the others stand still. Read only, as it is shared.
 */
export function visibilityPolygon(origin: Point, segments: Segment[]): Point[]
{
    const from = views.get(segments) ?? new Map<string, Point[]>();
    const key = `${origin.x},${origin.y}`;
    const view = from.get(key) ?? sightFrom(origin, segments);

    views.set(segments, from);
    from.delete(key);
    from.set(key, view);

    if (from.size > mostViews)
        from.delete(from.keys().next().value as string);

    return view;
}

/** Whether a point lies inside a polygon, by counting how many edges a ray to the right crosses. */
export function insidePolygon(point: Point, polygon: Point[]): boolean
{
    let inside = false;

    for (let index = 0, previous = polygon.length - 1; index < polygon.length; previous = index++)
    {
        const a = polygon[index];
        const b = polygon[previous];

        if (a.y > point.y !== b.y > point.y &&
            point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x)
            inside = !inside;

    }

    return inside;
}

/**
 * Whether b can be seen from a: no wall that blocks sight crosses the line between them. The same
 * as b being inside a's visibility polygon, without building it, which is how the server tells
 * which monsters players can see, see convex/sight.ts.
 */
export function inSight(walls: Wall[], a: Point, b: Point): boolean
{
    return !walls.some(
        (wall) => wall.blocksSight && segmentsTouch(a, b, { x: wall.x1, y: wall.y1 }, { x: wall.x2, y: wall.y2 }),
    );
}
