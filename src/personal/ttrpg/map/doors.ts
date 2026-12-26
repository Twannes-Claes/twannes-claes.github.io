import type { DoorChange, Point, Scenario, Token, Wall } from '../types';

import { closestOnSegment, distance, lerp } from './geometry.ts';
import { pathBlocked } from './path.ts';
import { cellsAcross } from './size.ts';

/* What a door or window does, for the tools in map/tools.ts, its menu and the server alike. */

/**
 * The editor's Doors and Windows tools step a wall round: a plain wall becomes a closed one, a
 * closed one opens, and an open one goes back to a plain wall. A door becomes a window and back
 * right away. Locked or hidden, it stays as it is. Play mode only opens and closes, see toggleDoor.
 */
export function nextDoor(wall: Wall, window = false): Wall
{
    const { door, ...plain } = wall;

    if (door?.locked || door?.hidden)
        return wall;

    if (!door || Boolean(door.window) !== window)
        return { ...plain, door: { open: false, ...(window && { window }) }, blocksSight: !window, blocksMove: true };

    if (!door.open)
        return toggleDoor(wall);

    return { ...plain, blocksSight: true, blocksMove: true };
}

/**
 * Opens or closes a door or window, keeping what it blocks in step. Locked or hidden, it is left as
 * it is, so a stray click never gives a secret away. An open window always lets light through, and
 * one that did not goes dark again when it closes.
 */
export function toggleDoor(wall: Wall): Wall
{
    if (wall.door?.locked || wall.door?.hidden)
        return wall;

    const { dark = false, ...door } = wall.door ?? { open: false };
    const open = !door.open;

    if (!door.window)
        return { ...wall, door: { ...door, open }, blocksSight: !open, blocksMove: !open };

    if (open)
        return { ...wall, door: { ...door, open, ...(wall.blocksSight && { dark: true }) }, blocksSight: false, blocksMove: false };

    return { ...wall, door: { ...door, open }, blocksSight: dark || wall.blocksSight, blocksMove: true };
}

/** A map with the doors and windows turned at its table since, or the map itself when none differ. */
export function turnDoors(scenario: Scenario, news: DoorChange[]): Scenario
{
    const here = new Map(news.filter((door) => door.scenarioId === scenario.id).map((door) => [door.wallId, door.open]));
    const turns = (wall: Wall) => wall.door !== undefined && here.has(wall.id) && here.get(wall.id) !== wall.door.open;

    return scenario.walls.some(turns) ? { ...scenario, walls: scenario.walls.map((wall) => (turns(wall) ? toggleDoor(wall) : wall)) } : scenario;
}

/** Locks a door or window, closing it first, or unlocks it, which leaves it closed. */
export function lockDoor(wall: Wall): Wall
{
    const closed = wall.door?.open ? toggleDoor(wall) : wall;

    return { ...closed, door: { ...closed.door, open: false, locked: closed.door?.locked ? undefined : true } };
}

/**
 * Hides a door or window, closed, locked and dark so nothing tells it from a wall, or reveals it,
 * still so until the GM changes that.
 */
export function hideDoor(wall: Wall): Wall
{
    if (wall.door?.hidden)
        return { ...wall, door: { ...wall.door, hidden: undefined } };

    return { ...wall, door: { ...wall.door, open: false, locked: true, hidden: true }, blocksSight: true, blocksMove: true };
}

/** A door or window as players see it, who only learn of a lock by trying. */
export function withoutLock(wall: Wall): Wall
{
    return wall.door?.locked ? { ...wall, door: { ...wall.door, locked: undefined } } : wall;
}

/** How many cells a token stands from a door or window, one when it is next to it. Endless with a wall between. */
export function cellsToDoor({ grid, walls }: Pick<Scenario, 'grid' | 'walls'>, token: Pick<Token, 'x' | 'y' | 'size'>, door: Wall): number
{
    const [a, b]: Point[] = [{ x: door.x1, y: door.y1 }, { x: door.x2, y: door.y2 }];
    // Not its very ends, where the walls beside it touch it.
    const spot = closestOnSegment(token, lerp(a, b, 0.1), lerp(a, b, 0.9));

    return pathBlocked(walls.filter((wall) => wall.id !== door.id), [token, spot]) ? Infinity : distance(token, spot) / grid.size - (cellsAcross(token.size) - 1) / 2;
}

/** Whether a token stands next to a door or window. Only then may its player open or close it, see turnDoor in convex/play.ts. */
export function reachesDoor(scenario: Pick<Scenario, 'grid' | 'walls'>, token: Pick<Token, 'x' | 'y' | 'size'>, door: Wall): boolean
{
    return cellsToDoor(scenario, token, door) <= 1;
}
