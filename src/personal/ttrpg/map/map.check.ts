import assert from 'node:assert/strict';

import type { Cell, Drawing, GameSystem, Grid, Mark, Point, Scenario, Token, Wall } from '../types';
import { cleanConditions } from '../content/conditions.ts';
import { tokenName } from '../content/limits.ts';
import { momentFor } from '../content/moments.ts';
import { pickForFight, trackToPlay } from '../content/music.ts';
import { cleanIntensity, cleanSky } from '../content/weather.ts';
import {
    blocksOf,
    demoOgreStatBlock,
    initiativeOf,
    spansOf,
    statBlockTemplates,
    statsOf,
} from '../content/statBlocks.ts';
import { cutOutBox } from '../services/images.ts';
import { newestRelease, parseNotes } from '../services/notes.ts';
import { bakedCutOut, cleanCutOut, fitOut, placed, tallest } from './cutOut.ts';
import { centred, closest, shifted, squareOf } from './placing.ts';

import { loupeAt, loupeSize, toScreen, toWorld, zoomAt } from './camera.ts';
import { createExplored, fogIsOff, markSeen, packedFlag, packSeen, wasSeen } from './fog.ts';
import { cellsToDoor, hideDoor, lockDoor, nextDoor, reachesDoor, toggleDoor } from './doors.ts';
import { drawingsAt, extendLine, maxDrawingPoints } from './drawings.ts';
import { distance } from './geometry.ts';
import {
    carried,
    cellAt,
    cellCenter,
    cellCorners,
    cellDistance,
    cellKey,
    cellLine,
    changeGrid,
    nearestCorner,
    neighbours,
    sameCells,
    snapPoint,
    wrapOffset,
} from './grid.ts';
import { applyHit, cleanStats, healthState, hitOn, mayHurt, restedOn, undoneOn, withoutNumbers } from './health.ts';
import {
    begun,
    cleanRoll,
    newFight,
    nextTurn,
    swapped,
    upNext,
    withoutRoll,
    withRoll,
} from './initiative.ts';
import { extendPath, pathBlocked, pathFeet, speedReach, withRise } from './path.ts';
import { initiativeBonus } from './presets.ts';
import { placedSize, propAt, snapCenter, snapSize } from './props.ts';
import {
    anchorAt,
    auraReach,
    cleanAura,
    footprint,
    footprintCenter,
    footprintKeys,
    landingAt,
    resizedAt,
    ridesOn,
} from './size.ts';
import { arrivalSpots, regridSpawn, regridSpots, resizedSpot, roomAt, spawnSpots, stuckAt } from './spawn.ts';
import {
    createTool,
    doorUnder,
    markCovers,
    measure,
    straighten,
    tokenFeet,
    wallInBox,
    type ToolPointer,
} from './tools.ts';
import { stacksOf } from './tray.ts';
import { scenarioFromUvtt } from './uvtt.ts';
import { inSight, insidePolygon, sightSegments, visibilityPolygon } from './visibility.ts';
import { startWalk, stopsAt, walkAt } from './walk.ts';
import { shiftOf } from './weather.ts';

/*
 * Asserts for the map maths, run with `node src/personal/ttrpg/map/map.check.ts`. Every import
 * inside map/ names its .ts extension because Node runs these files as they are and does not
 * guess extensions; Vite accepts either. Silent when everything holds.
 */

// The props tool fades the picked picture under the pointer, and Node has no Image to load it in.
(globalThis as { Image?: unknown }).Image ??= class
{
    src = '';
};

const base: Grid = {
    type: 'square',
    hexOrientation: 'pointy',
    size: 100,
    offsetX: 13,
    offsetY: -7,
    feetPerCell: 5,
    color: '#000',
    opacity: 1,
    visible: true,
};

const grids: Grid[] = [
    base,
    { ...base, type: 'hex', hexOrientation: 'pointy' },
    { ...base, type: 'hex', hexOrientation: 'flat' },
];

/** Compared by key, because Math.round can give -0, which deepEqual tells apart from 0. */
function keys(cells: Cell[]): string[]
{
    return cells.map(cellKey);
}

/** A wall along cell edges, given in cells rather than pixels. */
function wall(x1: number, y1: number, x2: number, y2: number): Wall
{
    const at = (value: number, offset: number) => value * base.size + offset;

    return {
        id: `${x1},${y1},${x2},${y2}`,
        x1: at(x1, base.offsetX),
        y1: at(y1, base.offsetY),
        x2: at(x2, base.offsetX),
        y2: at(y2, base.offsetY),
        blocksSight: true,
        blocksMove: true,
    };
}

for (const grid of grids)
{
    const label = `${grid.type} ${grid.hexOrientation}`;

    // Every cell's centre lies in that cell, and every neighbour is one step away.
    for (let q = -4; q <= 4; q++)
    {
        for (let r = -4; r <= 4; r++)
        {
            const cell = { q, r };

            assert.equal(cellKey(cellAt(grid, cellCenter(grid, cell))), cellKey(cell), label);

            for (const neighbour of neighbours(grid, cell))
                assert.equal(cellDistance(grid, cell, neighbour), 1, label);
        }
    }

    // A line is as long as the distance, and every step is to a neighbour.
    for (const [a, b] of [
        [
            { q: 0, r: 0 },
            { q: 7, r: 3 },
        ],
        [
            { q: -2, r: 5 },
            { q: 4, r: -6 },
        ],
        [
            { q: 1, r: 1 },
            { q: 1, r: 1 },
        ],
    ])
    {
        const line = cellLine(grid, a, b);

        assert.equal(line.length, cellDistance(grid, a, b) + 1, label);
        assert.equal(cellKey(line[0]), cellKey(a), label);
        assert.equal(cellKey(line[line.length - 1]), cellKey(b), label);

        for (let index = 1; index < line.length; index++)
            assert.equal(cellDistance(grid, line[index - 1], line[index]), 1, label);
    }
}

// Feet on a square grid: diagonals cost 5, 10, 5, 10 over the whole path.
const straight = [
    { q: 0, r: 0 },
    { q: 1, r: 0 },
    { q: 2, r: 0 },
    { q: 3, r: 0 },
];
const diagonal = (steps: number) => Array.from({ length: steps + 1 }, (_, i) => ({ q: i, r: i }));

assert.equal(pathFeet(base, straight), 15);
assert.equal(pathFeet(base, diagonal(1)), 5);
assert.equal(pathFeet(base, diagonal(2)), 15);
assert.equal(pathFeet(base, diagonal(3)), 20);
assert.equal(pathFeet(base, diagonal(4)), 30);
// With equal diagonals, every diagonal is one cell.
assert.equal(pathFeet({ ...base, diagonals: 'equal' }, diagonal(4)), 20);
// Height is a third direction: 30 ft up and 20 ft across is 30 plus every second of 4 cells.
assert.equal(withRise(base, 20, 30), 40);
assert.equal(withRise({ ...base, diagonals: 'equal' }, 20, 30), 30);
assert.equal(withRise({ ...base, type: 'none' }, 30, 40), 50);
// Diagonal, straight, diagonal: the straight step does not reset the count.
assert.equal(
    pathFeet(base, [
        { q: 0, r: 0 },
        { q: 1, r: 1 },
        { q: 2, r: 1 },
        { q: 3, r: 2 },
    ]),
    20,
);
assert.equal(pathFeet(base, [{ q: 0, r: 0 }]), 0);
assert.equal(pathFeet(grids[1], straight), 15);

// What lies past a token's speed is drawn apart, diagonals counted over the whole path as ever.
const centres = (cells: Cell[]) => cells.map((cell) => footprintCenter(base, cell, 'medium'));

assert.equal(speedReach(base, centres(straight), 'medium', 10), 2);
assert.equal(speedReach(base, centres(straight), 'medium', 15), 3);
assert.equal(speedReach(base, centres(diagonal(4)), 'medium', 20), 3);
assert.equal(speedReach(base, centres(straight), 'medium', 0), 0);
assert.equal(speedReach(base, diagonal(4).map((cell) => footprintCenter(base, cell, 'large')), 'large', 15), 2);
assert.equal(speedReach({ ...base, type: 'none' }, centres(straight), 'medium', 10), 2);

// Retracing cuts the path back, and a skipped stretch is filled in.
const filled = extendPath(base, [], [{ q: 0, r: 0 }], { q: 4, r: 0 });

assert.deepEqual(keys(filled), ['0,0', '1,0', '2,0', '3,0', '4,0']);
assert.deepEqual(keys(extendPath(base, [], filled, { q: 2, r: 0 })), ['0,0', '1,0', '2,0']);

// A wall between columns 2 and 3 stops the path before it.
const fence = [wall(3, -5, 3, 5)];

assert.deepEqual(keys(extendPath(base, fence, [{ q: 0, r: 0 }], { q: 5, r: 0 })), [
    '0,0',
    '1,0',
    '2,0',
]);

// A diagonal step past the end of a wall is blocked, so a doorway's corner cannot be cut.
assert.deepEqual(keys(extendPath(base, [wall(1, -3, 1, 1)], [{ q: 0, r: 0 }], { q: 1, r: 1 })), [
    '0,0',
]);

// The server's check of a walk: a path across the fence is refused, one up to it is not, and an
// open door lets it through.
const across = [
    cellCenter(base, { q: 0, r: 0 }),
    cellCenter(base, { q: 2, r: 0 }),
    cellCenter(base, { q: 4, r: 0 }),
];

assert.equal(pathBlocked(fence, across), true);
assert.equal(pathBlocked(fence, across.slice(0, 2)), false);
assert.equal(pathBlocked([toggleDoor({ ...fence[0], door: { open: false } })], across), false);

// Spawning: the spawn cell first, skipping taken cells, never through walls or off the map.
const field = {
    grid: base,
    walls: [] as Wall[],
    width: 2000,
    height: 2000,
    spawn: cellCenter(base, { q: 5, r: 5 }),
};
const medium = { size: 'medium' } as const;
const large = { size: 'large' } as const;
const coverOf = (spot: Point, size: 'medium' | 'large') =>
    keys(footprint(base, anchorAt(base, spot, size), size));
const spread = spawnSpots(field, [medium, medium, medium, medium], [{ ...field.spawn, ...medium }]);

assert.equal(new Set(spread.flatMap((spot) => coverOf(spot, 'medium'))).size, 4);
assert.ok(
    spread.every(
        (spot) => cellDistance(base, anchorAt(base, spot, 'medium'), { q: 5, r: 5 }) === 1,
    ),
);

// Going back to a map: where each stood, the spawn point for the rest, a new summon by its owner.
{
    const at = (q: number, r: number) => cellCenter(base, { q, r });
    const hero = { id: 'hero', ...medium, stood: at(15, 15) };
    const horse = { id: 'horse', ...medium, summonOf: 'hero' };
    const near = (spot: Point, q: number, r: number) => cellDistance(base, anchorAt(base, spot, 'medium'), { q, r });

    const [wolf, back, fresh] = arrivalSpots(field, [horse, hero, { id: 'new', ...medium }], []);

    assert.deepEqual([back, fresh], [at(15, 15), field.spawn]);
    assert.equal(near(wolf, 15, 15), 1);
    // Riding, they share the space again.
    assert.deepEqual(arrivalSpots(field, [hero, { ...horse, stood: at(15, 15) }], []), [at(15, 15), at(15, 15)]);
    // Taken by a monster, or gone with a smaller map.
    assert.deepEqual(arrivalSpots(field, [hero], [{ ...at(15, 15), ...medium }]), [field.spawn]);
    assert.deepEqual(arrivalSpots({ ...field, width: at(10, 0).x }, [hero], []), [field.spawn]);
}

// Large ones take their whole footprint, clear of each other, as near the spawn as it allows.
const pair = spawnSpots(field, [large, large], []);

assert.equal(new Set(pair.flatMap((spot) => coverOf(spot, 'large'))).size, 8);
assert.ok(distance(pair[0], field.spawn) < base.size);

// Beside a wall a Large one stays on the spawn's side, never half in it.
const eastWall = { ...field, walls: [wall(6, 0, 6, 20)] };
const westOfWall = (spot: Point) =>
    footprint(base, anchorAt(base, spot, 'large'), 'large').every((cell) => cell.q <= 5);
const [byWall] = spawnSpots(eastWall, [large], []);

assert.ok(westOfWall(byWall) && !stuckAt(eastWall, { ...byWall, ...large }));

// A one-cell room fits one Medium token; the next stands on it, and a Large one across the walls.
const box = [wall(5, 5, 6, 5), wall(6, 5, 6, 6), wall(6, 6, 5, 6), wall(5, 6, 5, 5)];
const boxed = spawnSpots({ ...field, walls: box }, [medium, medium, large], []);

assert.deepEqual(boxed.map((spot) => coverOf(spot, 'medium')[0]).slice(0, 2), ['5,5', '5,5']);
assert.ok(stuckAt({ ...field, walls: box }, { ...boxed[2], ...large }));
assert.ok(
    roomAt(field, field.spawn, 'large') && !roomAt({ ...field, walls: box }, field.spawn, 'large'),
);

// A new grid carries each token along with the lines to the same cell, footprint whole, staying
// there even across a wall or on another, and the spawn point to its cell's centre. A shift past
// half a cell, at once or in steps, carries the whole way. The lines' look is no new grid.
const moved: Grid = { ...base, size: base.size * 1.2, offsetX: base.offsetX + 7 };
const onMoved = { ...eastWall, grid: moved };
const standing = [
    { ...cellCenter(base, { q: 2, r: 2 }), ...medium },
    { ...cellCenter(base, { q: 2, r: 2 }), ...medium },
    { ...byWall, ...large },
];
const regridded = regridSpots(onMoved, standing, base);
const onCells = (spot: Point, size: 'medium' | 'large') =>
    distance(spot, footprintCenter(moved, anchorAt(moved, spot, size), size)) < 1e-9;

assert.ok(distance(regridded[0], cellCenter(moved, { q: 2, r: 2 })) < 1e-9);
assert.ok(regridded.every((spot, index) => onCells(spot, standing[index].size)));
assert.deepEqual(regridded[1], regridded[0]);
assert.ok(
    distance(
        regridded[2],
        footprintCenter(moved, anchorAt(moved, carried(base, moved, byWall), 'large'), 'large'),
    ) < 1e-9,
);
assert.deepEqual(
    regridSpots({ ...field, grid: { ...moved, type: 'none' } }, standing, base).slice(0, 1),
    [cellCenter(base, { q: 2, r: 2 })],
);
assert.ok(
    distance(regridSpawn(onMoved, field.spawn, base), cellCenter(moved, { q: 5, r: 5 })) < 1e-9,
);
assert.ok(sameCells(base, { ...base, opacity: 0.2 }) && !sameCells(base, moved));

const halfway = { ...base, offsetX: base.offsetX + base.size * 0.4 };
const farther = { ...base, offsetX: base.offsetX + base.size * 0.8 };

assert.ok(
    Math.abs(carried(base, farther, field.spawn).x - (field.spawn.x + base.size * 0.8)) < 1e-9,
);
assert.ok(
    distance(
        carried(halfway, farther, carried(base, halfway, field.spawn)),
        carried(base, farther, field.spawn),
    ) < 1e-9,
);
assert.deepEqual(carried(base, { ...base, type: 'hex' }, field.spawn), field.spawn);
assert.deepEqual([changeGrid({ ...base, offsetX: 0, offsetY: 0 }, { offsetX: -3, offsetY: base.size * 5 }, 0.5)].map(({ offsetX, offsetY }) => [offsetX, offsetY]), [[0, base.size - 0.5]]);

// Growing beside a wall steps away from it, clear of others but not of its own companion; boxed
// in, it grows where it stands.
const hero = { id: 'hero', ...field.spawn, summonOf: undefined };
const grown = resizedSpot(eastWall, hero, 'large', []);

assert.ok(westOfWall(grown));
assert.ok(
    westOfWall(
        resizedSpot(eastWall, hero, 'large', [
            { id: 'owl', ...field.spawn, size: 'tiny', summonOf: 'hero' },
        ]),
    ),
);

const crowded = resizedSpot(eastWall, hero, 'large', [
    { id: 'orc', ...cellCenter(base, { q: 4, r: 4 }), size: 'medium', summonOf: undefined },
]);

assert.ok(westOfWall(crowded) && !coverOf(crowded, 'large').includes('4,4'));
assert.deepEqual(
    resizedSpot({ ...field, walls: box }, hero, 'large', []),
    resizedAt(base, hero, 'large'),
);

// Out of a nook open to the west, but not past someone standing in its mouth.
const nook = { ...field, walls: box.slice(0, 3) };
const doorman = {
    id: 'orc',
    ...cellCenter(base, { q: 4, r: 5 }),
    size: 'medium' as const,
    summonOf: undefined,
};

assert.ok(!stuckAt(nook, { ...resizedSpot(nook, hero, 'large', []), ...large }));
assert.ok(stuckAt(nook, { ...resizedSpot(nook, hero, 'large', [doorman]), ...large }));

// However it got there, a Large token across a wall is stuck; beside it, or a Medium one, not.
assert.ok(stuckAt(eastWall, { ...footprintCenter(base, { q: 5, r: 5 }, 'large'), ...large }));
assert.ok(!stuckAt(eastWall, { ...footprintCenter(base, { q: 4, r: 5 }, 'large'), ...large }));
assert.ok(!stuckAt(eastWall, { ...cellCenter(base, { q: 5, r: 5 }), ...medium }));
assert.ok(
    stuckAt(
        { ...field, walls: [wall(5.5, 0, 5.5, 20)] },
        { ...cellCenter(base, { q: 5, r: 5 }), ...medium },
    ),
);

// Every size has room in the open on a hex grid too.
for (const grid of grids.slice(1))
{
    assert.ok(
        (['large', 'huge', 'gargantuan'] as const).every((size) =>
            roomAt({ ...field, grid }, field.spawn, size),
        ),
    );
}

// Zooming keeps the point under the cursor where it is.
const camera = { x: 40, y: -20, zoom: 0.5 };
const cursor = { x: 300, y: 200 };
const under = toWorld(camera, cursor);
const zoomed = zoomAt(camera, cursor, 1.7, 0.1, 10);
const after = toScreen(zoomed, under);

assert.ok(Math.abs(after.x - cursor.x) < 1e-9 && Math.abs(after.y - cursor.y) < 1e-9);
assert.equal(zoomAt(camera, cursor, 1000, 0.1, 10).zoom, 10);

// Sight: a wall down the middle of a 1000 by 1000 map hides the other half.
const open: Scenario = {
    id: 'check',
    name: 'Check',
    width: 1000,
    height: 1000,
    background: null,
    grid: { ...base, offsetX: 0, offsetY: 0 },
    props: [],
    walls: [],
    spawn: { x: 0, y: 0 },
};
const eye = { x: 250, y: 500 };
const sideWall = (y1: number, y2: number): Wall => ({
    id: `${y1}`,
    x1: 500,
    y1,
    x2: 500,
    y2,
    blocksSight: true,
    blocksMove: true,
});
const walled = { ...open, walls: [sideWall(0, 1000)] };
const sight = visibilityPolygon(eye, sightSegments(walled));

assert.ok(insidePolygon({ x: 400, y: 100 }, sight));
assert.ok(!insidePolygon({ x: 750, y: 500 }, sight));

// With a gap from 400 to 600, the far side shows straight through it but not off to the side.
const gapped = { ...open, walls: [sideWall(0, 400), sideWall(600, 1000)] };
const throughGap = visibilityPolygon(eye, sightSegments(gapped));

assert.ok(insidePolygon({ x: 750, y: 500 }, throughGap));
assert.ok(!insidePolygon({ x: 750, y: 100 }, throughGap));

// A window does not block sight.
const glass = { ...open, walls: [{ ...sideWall(0, 1000), blocksSight: false }] };

assert.ok(insidePolygon({ x: 750, y: 500 }, visibilityPolygon(eye, sightSegments(glass))));

// Looking left, where angles go round, works the same, and a second look is the same one.
const gapWalls = sightSegments(gapped);
const leftward = visibilityPolygon({ x: 750, y: 500 }, gapWalls);

assert.ok(insidePolygon({ x: 250, y: 500 }, leftward));
assert.ok(!insidePolygon({ x: 250, y: 100 }, leftward));
assert.equal(visibilityPolygon({ x: 750, y: 500 }, gapWalls), leftward);

// The server's line test agrees with the polygons the screens draw.
for (const [scenario, polygon] of [
    [walled, sight],
    [gapped, throughGap],
] as const)
{
    for (const point of [
        { x: 400, y: 100 },
        { x: 750, y: 500 },
        { x: 750, y: 100 },
    ])
        assert.equal(inSight(scenario.walls, eye, point), insidePolygon(point, polygon));
}

assert.ok(inSight(glass.walls, eye, { x: 750, y: 500 }));

// Seen samples are remembered, unseen ones are not, and marking twice changes nothing.
const explored = createExplored(walled);

assert.equal(markSeen(explored, sight), true);
assert.equal(explored.seen[10 * explored.columns + 2], 1);
assert.equal(explored.seen[10 * explored.columns + 15], 0);
assert.equal(markSeen(explored, sight), false);
// Players only walk where it was seen, see extendRoute in map/view.ts.
assert.deepEqual(
    [
        { x: 125, y: 525 },
        { x: 775, y: 525 },
        { x: -10, y: 525 },
    ].map((point) => wasSeen(explored, point)),
    [true, false, false],
);

// Reveal area marks the samples whose centres the polygon reaches, and nothing outside it. Its
// corners snap to grid corners, Shift keeps a side straight, and clicking the first corner closes it.
const revealed = createExplored(walled);
const press = (x: number, y: number, straight = false): ToolPointer => ({
    world: { x, y },
    free: false,
    straight,
    zoom: 1,
    scenario: walled,
    seen: () => true,
    system: '5e',
});
const uncover = (polygon: Point[]) => void markSeen(revealed, polygon);
const revealTool = createTool('reveal', () => {}, null, uncover);

assert.ok(revealTool);
revealTool.down(press(604, 97));
revealTool.down(press(812, 93));
revealTool.down(press(790, 210));
// Placed freely, the bottom would slant down over the row below.
revealTool.down({ ...press(605, 260, true), free: true });
assert.equal(revealed.seen.indexOf(1), -1);
revealTool.down(press(598, 103));
assert.deepEqual(
    [...revealed.seen.keys()].filter((index) => revealed.seen[index] === 1),
    [2, 3].flatMap((row) => [12, 13, 14, 15].map((column) => row * revealed.columns + column)),
);
// A diagonal takes the longer side, so it runs from grid corner to grid corner.
assert.deepEqual(straighten({ x: 0, y: 0 }, { x: 300, y: -200 }), { x: 300, y: -300 });
// Esc drops a half-drawn polygon.
revealTool.down(press(100, 100));
assert.equal(revealTool.key?.('Escape', walled), true);
assert.equal(revealTool.key?.('Escape', walled), false);

// A circle reveals whole cells round where it lands, 2.5 rounding to 3, and the wall stops it.
const circleTool = createTool('reveal-circle', () => {}, null, uncover);

assert.ok(circleTool);
revealed.seen.fill(0);
circleTool.down(press(400, 500));
circleTool.move(press(650, 500), true);
circleTool.up?.(press(650, 500));
assert.deepEqual(
    [425, 575, 125, 75].map((x) => wasSeen(revealed, { x, y: 525 })),
    [true, false, true, false],
);

// Hiding a box forgets what it covers, and nothing else.
const hideTool = createTool(
    'hide',
    () => {},
    null,
    (polygon, hide) => void markSeen(revealed, polygon, hide ? 0 : 1),
);

assert.ok(hideTool);
for (const [x, y] of [
    [400, 500],
    [450, 500],
    [450, 550],
    [400, 550],
    [400, 500],
])
    hideTool.down({ ...press(x, y), free: true });

assert.deepEqual(
    [425, 125].map((x) => wasSeen(revealed, { x, y: 525 })),
    [false, true],
);

// A Universal VTT file: cells become pixels from the map's origin, every stretch of a line of
// sight is a wall, and a closed door blocks while an open one does not.
const uvtt = scenarioFromUvtt(
    JSON.stringify({
        format: 0.3,
        resolution: { map_origin: { x: 1, y: 2 }, map_size: { x: 10, y: 8 }, pixels_per_grid: 70 },
        line_of_sight: [
            [
                { x: 1, y: 2 },
                { x: 4, y: 2 },
                { x: 4, y: 2 },
                { x: 4, y: 6 },
            ],
        ],
        objects_line_of_sight: [],
        portals: [
            {
                bounds: [
                    { x: 6, y: 2 },
                    { x: 7, y: 2 },
                ],
                closed: true,
            },
            {
                bounds: [
                    { x: 8, y: 2 },
                    { x: 9, y: 2 },
                ],
                closed: false,
            },
        ],
        image: 'iVBORw0KGgo=',
    }),
    'uvtt',
    'Crypt',
);

assert.equal(uvtt.width, 700);
assert.equal(uvtt.height, 560);
assert.equal(uvtt.grid.size, 70);
assert.ok(uvtt.background?.startsWith('data:image/png;base64,'));
// The line's four points, one doubled, make two walls, and each door one more.
assert.equal(uvtt.walls.length, 4);
assert.deepEqual(
    [uvtt.walls[0].x1, uvtt.walls[0].y1, uvtt.walls[0].x2, uvtt.walls[0].y2],
    [0, 0, 210, 0],
);
assert.equal(uvtt.walls[2].blocksSight, true);
assert.equal(uvtt.walls[3].blocksMove, false);
assert.deepEqual(uvtt.walls[3].door, { open: true });
assert.throws(() => scenarioFromUvtt('not json', 'x', 'x'), /not JSON/);
assert.throws(() => scenarioFromUvtt('{"image": 5}', 'x', 'x'), /not a Universal VTT map/);

// Walls snap to the nearest grid corner: on a square grid, and a hex radius away on a hex grid.
assert.deepEqual(nearestCorner(base, { x: 13 + 290, y: -7 + 112 }), { x: 313, y: 93 });

// Finer snapping: a quarter cell on a square grid, the middle of a side on a hex grid.
assert.deepEqual(snapPoint(base, { x: 13 + 262, y: -7 + 137 }, 4), { x: 263, y: 118 });

for (const grid of grids.slice(1))
{
    const [a, b] = cellCorners(grid, { q: 2, r: 3 });
    const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const snapped = snapPoint(grid, { x: middle.x + 0.5, y: middle.y - 0.5 }, 2);

    assert.ok(distance(snapped, middle) < 1e-6);
}

for (const grid of grids.slice(1))
{
    const center = cellCenter(grid, { q: 2, r: 1 });
    const corner = nearestCorner(grid, center);

    assert.ok(
        Math.abs(Math.hypot(corner.x - center.x, corner.y - center.y) - 100 / Math.sqrt(3)) < 1e-9,
    );
}

// An offset past a whole repeat of the grid wraps back under it, and every cell stays where it was.
for (const grid of grids)
{
    const far = { ...grid, offsetX: 1013, offsetY: -707 };
    const wrapped = wrapOffset(far);
    const spot = { x: 333, y: 444 };

    assert.ok(
        wrapped.offsetX >= 0 &&
        wrapped.offsetX < 200 &&
        wrapped.offsetY >= 0 &&
        wrapped.offsetY < 200,
    );
    assert.ok(
        distance(cellCenter(far, cellAt(far, spot)), cellCenter(wrapped, cellAt(wrapped, spot))) <
            1e-6,
    );
}

// The tools, clicked the way a person would, on an empty map with the grid at the origin.
let edited: Scenario = { ...open, grid: { ...base, offsetX: 0, offsetY: 0 } };
const click = (x: number, y: number, free = false): ToolPointer => ({
    world: { x, y },
    free,
    zoom: 1,
    scenario: edited,
    seen: () => true,
    system: '5e',
});
const keep = (next: Scenario) =>
{
    edited = next;
};

// Three clicks make two walls on grid corners; clicking the last point again ends the chain.
const wallTool = createTool('walls', keep);

assert.ok(wallTool);
wallTool.down(click(102, 98));
wallTool.down(click(298, 104));
wallTool.down(click(305, 396));
wallTool.down(click(305, 396));
wallTool.down(click(500, 500));
// A finger ends the chain near its last corner, with snapping off too.
const freeWalls: Scenario[] = [];
const fingerWall = createTool('walls', (next) => void freeWalls.push(next), null, undefined, 0);

assert.ok(fingerWall);
fingerWall.down({ ...click(100, 100), touch: true });
fingerWall.down({ ...click(108, 100), touch: true });
fingerWall.down({ ...click(300, 100), touch: true });
assert.equal(freeWalls.length, 0);
assert.deepEqual(
    edited.walls.map((made) => [made.x1, made.y1, made.x2, made.y2]),
    [
        [100, 100, 300, 100],
        [300, 100, 300, 400],
    ],
);

// Placing freely, a click near a wall's end lands on it, and one near a wall lands on its line.
const beforeFree = edited;

wallTool.cancel?.();
wallTool.down(click(297, 103, true));
wallTool.down(click(296, 250, true));
assert.deepEqual(
    edited.walls.map((made) => [made.x1, made.y1, made.x2, made.y2]).at(-1),
    [300, 100, 300, 250],
);
wallTool.cancel?.();
edited = beforeFree;

// Doors: a click on a wall makes it a closed door, the next one opens it, the one after makes it a
// plain wall again.
const doorTool = createTool('doors', keep);

assert.ok(doorTool);
assert.equal(doorTool.down(click(200, 103)), true);
assert.deepEqual(edited.walls[0].door, { open: false });
doorTool.down(click(200, 103));
assert.deepEqual([edited.walls[0].door, edited.walls[0].blocksMove], [{ open: true }, false]);
assert.equal(toggleDoor(edited.walls[0]).blocksSight, true);
doorTool.down(click(200, 103));
assert.deepEqual(
    [edited.walls[0].door, edited.walls[0].blocksSight, edited.walls[0].blocksMove],
    [undefined, true, true],
);

// Windows: closed and clear at first, an open one always lets light through, and locked it stays closed.
const pane = nextDoor(edited.walls[0], true);

assert.deepEqual([pane.door, pane.blocksSight, pane.blocksMove], [{ open: false, window: true }, false, true]);
assert.deepEqual([toggleDoor(pane).blocksSight, toggleDoor(pane).blocksMove], [false, false]);

const curtained = { ...pane, blocksSight: true };

assert.equal(toggleDoor(curtained).blocksSight, false);
assert.deepEqual(toggleDoor(toggleDoor(curtained)), curtained);
assert.equal(lockDoor(toggleDoor(curtained)).blocksSight, true);
assert.deepEqual(nextDoor(toggleDoor(pane), true), edited.walls[0]);

for (const shut of [lockDoor(pane), lockDoor(toggleDoor(pane)), lockDoor(toggleDoor(nextDoor(edited.walls[0])))])
{
    assert.deepEqual([shut.door?.open, shut.door?.locked, shut.blocksMove], [false, true, true]);
    assert.equal(toggleDoor(shut), shut);
    assert.equal(nextDoor(shut), shut);
    assert.equal(toggleDoor(lockDoor(shut)).door?.open, true);
}

// A token reaches a door from the cells around it, not from two away nor past another wall.
const doorway = { ...pane, id: 'doorway', x1: 100, y1: 100, x2: 100, y2: 150 };
const reach = (x: number, y: number, walls = [doorway]) =>
    reachesDoor({ grid: { ...edited.grid, type: 'square', size: 50 }, walls }, { x, y, size: 'medium' }, doorway);

assert.deepEqual([reach(75, 125), reach(125, 125), reach(75, 75), reach(25, 125)], [true, true, true, false]);
assert.equal(cellsToDoor({ grid: { ...edited.grid, type: 'square', size: 50 }, walls: [doorway] }, { x: 25, y: 125, size: 'medium' }, doorway), 1.5);
assert.equal(reach(75, 125, [doorway, { ...doorway, id: 'other', x1: 90, x2: 90 }]), false);

// Hidden: closed and dark like a wall, and no click opens it. Revealed, it is still so, and locked.
for (const secret of [hideDoor(toggleDoor(pane)), hideDoor(toggleDoor(nextDoor(edited.walls[0])))])
{
    const found = hideDoor(secret);

    assert.deepEqual([secret.door?.open, secret.door?.hidden, secret.blocksSight, secret.blocksMove], [false, true, true, true]);
    assert.deepEqual([found.door?.open, found.door?.hidden, found.door?.locked, found.blocksSight, found.blocksMove], [false, undefined, true, true, true]);
    assert.equal(toggleDoor(secret), secret);
    assert.equal(nextDoor(secret), secret);
}

// A press away from every wall is left alone, so it pans.
assert.equal(doorTool.down(click(700, 700)), false);

// Play mode only opens and closes doors, never plain walls.
const playTool = createTool('open-doors', keep);

assert.ok(playTool);
assert.equal(playTool.down(click(302, 250)), false);
// A press right on a door's icon means the door, also beside a token and past the reach of its line.
{
    const wall = { id: 'icon', x1: 0, y1: 0, x2: 100, y2: 0, blocksSight: true, blocksMove: true, door: { open: false } };
    const pressAt = (x: number, y: number) => doorUnder({ ...click(x, y), scenario: { ...edited, walls: [wall] }, touch: true, onToken: true });

    assert.equal(pressAt(50, 11)?.id, 'icon');
    assert.equal(pressAt(90, 11), undefined);
}

// A door in the fog does not react until the players see it.
edited = {
    ...edited,
    walls: [{ ...edited.walls[0], door: { open: false } }, ...edited.walls.slice(1)],
};
assert.equal(playTool.down({ ...click(200, 103), seen: () => false }), false);
assert.equal(playTool.down(click(200, 103)), true);
assert.equal(edited.walls[0].door?.open, true);
// Out of reach of every player on a shared screen, a press is taken and changes nothing.
const openMap = edited;
const farTool = createTool('open-doors', keep, null, undefined, 1, undefined, undefined, undefined, null, undefined, { reaches: () => false, go: () => {} });

assert.equal(farTool?.down(click(200, 103)), true);
assert.equal(edited, openMap);
// A press on a locked one is taken, and changes nothing.
edited = { ...edited, walls: [lockDoor(edited.walls[0]), ...edited.walls.slice(1)] };

const lockedMap = edited;

assert.equal(playTool.down(click(200, 103)), true);
assert.equal(edited, lockedMap);
// A hidden one is out of reach where the players look.
edited = { ...edited, walls: [hideDoor(edited.walls[0]), ...edited.walls.slice(1)] };
assert.equal(playTool.down({ ...click(200, 103), asPlayers: true }), false);
assert.equal(playTool.down(click(200, 103)), true);

// Erasing takes the wall under the click.
const eraseTool = createTool('erase', keep);

assert.ok(eraseTool);
eraseTool.down(click(302, 250));
assert.equal(edited.walls.length, 1);
// Away from every wall, it takes the prop under the click, turned or not.
edited = {
    ...edited,
    props: [
        { id: 'crate', src: '', x: 600, y: 600, width: 100, height: 40, rotation: Math.PI / 2 },
    ],
};
eraseTool.down(click(610, 560));
assert.deepEqual([edited.props.length, edited.walls.length], [0, 1]);

// A round wall: dragged from a cell's middle, its edge snaps to half cells, and the eraser takes
// the whole ring. The Doors tool leaves it alone.
const ringTool = createTool('rings', keep);
const plain = edited.walls.length;

assert.ok(ringTool);
ringTool.down(click(845, 160));
ringTool.move(click(895, 155), true);
ringTool.up?.(click(895, 155));
assert.equal(edited.walls.length, plain + 12);
assert.ok(
    edited.walls
        .slice(plain)
        .every(
            (made) =>
                Math.abs(distance({ x: made.x1, y: made.y1 }, { x: 850, y: 150 }) - 50) < 1e-9,
        ),
);
assert.equal(createTool('doors', keep)?.down(click(900, 150)), false);
eraseTool.down(click(900, 150));
assert.equal(edited.walls.length, plain);

// The spawn point lands in the middle of a cell, or exactly where clicked with Alt.
const spawnTool = createTool('spawn', keep);

assert.ok(spawnTool);
spawnTool.down(click(420, 260));
assert.deepEqual(edited.spawn, { x: 450, y: 250 });
spawnTool.down(click(420, 260, true));
assert.deepEqual(edited.spawn, { x: 420, y: 260 });
// On a map without one it brings the spawn point back.
edited = { ...edited, noSpawn: true };
spawnTool.down({ ...click(420, 260), scenario: edited });
assert.equal(edited.noSpawn, undefined);
assert.deepEqual([{}, { noSpawn: true }, { fogOff: true }].map(fogIsOff), [false, true, true]);

// The grid panel and the select tool leave the map to panning.
assert.equal(createTool('align', keep), null);
assert.equal(createTool('select', keep), null);

// Props land one cell along their longest side, however big the picture.
const picture = {
    id: 'barrel',
    name: 'Barrel',
    src: 'barrel.png',
    width: 4000,
    height: 2000,
    bytes: 0,
};

assert.deepEqual(placedSize(picture, base), { width: 100, height: 50 });

// A prop turned a quarter is hit along its new long side, not its old one.
const turned = { id: 'p', src: '', x: 500, y: 500, width: 200, height: 100, rotation: Math.PI / 2 };

assert.equal(propAt([turned], { x: 500, y: 580 }), turned);
assert.equal(propAt([turned], { x: 580, y: 500 }), undefined);

// A two-cell side lines up with grid lines, a one-cell side sits in a cell's middle.
const flatGrid = { ...base, offsetX: 0, offsetY: 0 };

assert.deepEqual(snapCenter(flatGrid, { ...turned, rotation: 0 }, { x: 432, y: 371 }), {
    x: 400,
    y: 350,
});
assert.deepEqual(snapSize(flatGrid, 130, 65), { width: 150, height: 75 });

// Placing, then dragging: the drag shows as it goes and lands as a single step to undo.
let steps = 0;
const record = (next: Scenario, final = true) =>
{
    edited = next;

    if (final)
        steps++;
};

// A 100 pixel grid at the origin, with no props.
edited = { ...edited, grid: flatGrid, props: [] };

const place = createTool('props', record, { ...picture, width: 200, height: 200 });

assert.ok(place);
place.down(click(240, 260));
assert.deepEqual(
    edited.props.map((prop) => [prop.x, prop.y, prop.width, prop.height]),
    [[250, 250, 100, 100]],
);

const edit = createTool('props', record);

assert.ok(edit);
steps = 0;
assert.equal(edit.down(click(250, 250)), true);
edit.move(click(300, 255), true);
edit.move(click(330, 260), true);
edit.up?.(click(330, 260));
assert.equal(steps, 1);
assert.deepEqual([edited.props[0].x, edited.props[0].y], [350, 250]);

// A click away from every prop lets the map pan; Delete removes the selected one.
assert.equal(edit.down(click(800, 800)), false);
edit.down(click(350, 250));
edit.up?.(click(350, 250));
assert.equal(edit.key?.('Delete', edited), true);
assert.equal(edited.props.length, 0);

// Creature sizes: a Large square creature covers 2 by 2 and is centred on a grid corner.
assert.deepEqual(keys(footprint(base, { q: 2, r: 3 }, 'large')), ['2,3', '3,3', '2,4', '3,4']);
assert.deepEqual(footprintCenter(base, { q: 2, r: 3 }, 'large'), { x: 313, y: 393 });

const sizes = ['medium', 'large', 'huge', 'gargantuan'] as const;

for (const grid of grids)
{
    for (const size of sizes)
    {
        const anchor = { q: 3, r: -2 };
        const cells = footprint(grid, anchor, size);
        const label = `${grid.type} ${grid.hexOrientation} ${size}`;

        // Each cell once, as many as the rules say, and the middle leads back to the anchor.
        const expected = grid.type === 'hex' ? [1, 3, 7, 19] : [1, 4, 9, 16];

        assert.equal(new Set(keys(cells)).size, expected[sizes.indexOf(size)], label);
        assert.equal(
            cellKey(anchorAt(grid, footprintCenter(grid, anchor, size), size)),
            cellKey(anchor),
            label,
        );
    }
}

// Let go on or past an edge, every size lands with the middle of each cell it covers on the map.
for (const grid of grids)
{
    const map = { grid, width: 1000, height: 800 };

    for (const size of sizes)
    {
        for (const point of [
            { x: 1000, y: 800 },
            { x: -300, y: 400 },
            { x: 500, y: 2000 },
            { x: 0, y: 0 },
        ])
        {
            const anchor = anchorAt(grid, landingAt(map, point, size), size);
            const label = `${grid.type} ${grid.hexOrientation} ${size} ${point.x},${point.y}`;

            for (const cell of footprint(grid, anchor, size))
            {
                const { x, y } = cellCenter(grid, cell);

                assert.ok(x >= 0 && y >= 0 && x <= map.width && y <= map.height, label);
            }
        }
    }
}

// Let go on someone, every size lands beside them.
for (const grid of grids)
{
    const map = { grid, width: 1000, height: 800 };
    const other = { ...landingAt(map, { x: 500, y: 400 }, 'medium'), size: 'medium' as const };

    for (const size of sizes)
    {
        const anchor = anchorAt(grid, landingAt(map, other, size, [other]), size);
        const theirs = footprintKeys(grid, anchorAt(grid, other, 'medium'), 'medium');

        assert.ok(
            footprint(grid, anchor, size).every((cell) => !theirs.has(cellKey(cell))),
            `${grid.type} ${grid.hexOrientation} ${size}`,
        );
    }
}

// The three hexes of a Large creature all touch each other.
const triangle = footprint(grids[1], { q: 0, r: 0 }, 'large');

assert.ok(
    triangle.every((a) => triangle.every((b) => a === b || cellDistance(grids[1], a, b) === 1)),
);

// A one cell gap in a wall lets a Medium creature through but stops a Large one at the wall.
const gap = [wall(3, -5, 3, 0), wall(3, 1, 3, 5)];

assert.equal(extendPath(base, gap, [{ q: 0, r: 0 }], { q: 5, r: 0 }).length, 6);
assert.deepEqual(keys(extendPath(base, gap, [{ q: 0, r: 0 }], { q: 5, r: 0 }, 'large')), [
    '0,0',
    '1,0',
]);

// A walk eases from its first point to its last, a little over a third of a second a cell.
const walk = startWalk(
    [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 200, y: 0 },
    ],
    1000,
    100,
);

assert.equal(walk.duration, 760);
assert.deepEqual(walkAt(walk, 1000).point, { x: 0, y: 0 });
assert.ok(Math.abs(walkAt(walk, 1380).point.x - 100) < 1e-9);
assert.deepEqual([walkAt(walk, 1760).point, walkAt(walk, 1760).done], [{ x: 200, y: 0 }, true]);

// What a walk marks seen comes from stops a quarter cell apart, none before it sets off, the
// ones passed halfway, and every one once it is over.
assert.equal(stopsAt(walk, 25, 1000).length, 0);
assert.deepEqual(
    stopsAt(walk, 25, 1380).map((stop) => stop.x),
    [25, 50, 75, 100],
);
assert.equal(stopsAt(walk, 25, Infinity).length, 8);
assert.deepEqual(stopsAt(walk, 25, Infinity).at(-1), { x: 200, y: 0 });

// It sets off slower than it walks, and a corner is cut, never more than a quarter step.
assert.ok(walkAt(walk, 1050).point.x < 50 / 2);

// It lifts once and stays up while it walks, rather than bobbing on every cell, and lands at rest.
assert.deepEqual(
    [walkAt(walk, 1000).lift, walkAt(walk, 1380).lift, walkAt(walk, 1760).lift],
    [0, 1, 0],
);

const corner = startWalk(
    [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y: 100 },
    ],
    0,
    100,
);

// It sweeps round the turn: no frame's worth of it changes direction sharply.
const headings = corner.points
    .slice(1)
    .map((point, index) => ({ x: point.x - corner.points[index].x, y: point.y - corner.points[index].y }))
    .filter(({ x, y }) => Math.hypot(x, y) > 1e-9)
    .map(({ x, y }) => Math.atan2(y, x));

assert.ok(headings.slice(1).every((heading, index) => Math.abs(heading - headings[index]) < Math.PI / 12));

assert.deepEqual(
    [corner.points[0], corner.points[corner.points.length - 1]],
    [
        { x: 0, y: 0 },
        { x: 100, y: 100 },
    ],
);
assert.ok(!corner.points.some((point) => point.x === 100 && point.y === 0));
assert.ok(
    corner.points.every((point) => point.x >= 0 && point.y <= 100 && point.x - point.y <= 100),
);

// The eraser's box takes a wall inside it, one crossing it, and not one beside it.
const eraserBox = { left: 100, top: 100, right: 300, bottom: 300 };

assert.ok(wallInBox(wall(1.5, 1.5, 2, 2), eraserBox));
assert.ok(wallInBox(wall(0, 2, 4, 2), eraserBox));
assert.ok(!wallInBox(wall(4, 0, 4, 4), eraserBox));

// The ruler counts like a path: two diagonals are 5 and 10 ft.
assert.equal(measure({ ...open, grid: flatGrid }, { x: 50, y: 50 }, { x: 250, y: 250 }).feet, 15);
// Off the grid it is the straight length.
assert.equal(measure({ ...open, grid: { ...flatGrid, type: 'none' } }, { x: 50, y: 50 }, { x: 250, y: 250 }).feet, 14);

// From an attacker to a target, as the ruler measures, with the height as a third direction.
const striker: Token = { id: 's', kind: 'npc', name: 'S', color: '#000000', size: 'medium', speed: 30, x: 50, y: 50 };

assert.equal(tokenFeet({ ...open, grid: flatGrid }, striker, { ...striker, x: 250, y: 250 }), 15);
assert.equal(tokenFeet({ ...open, grid: flatGrid }, striker, { ...striker, x: 250, y: 250, elevation: 10 }), 20);
assert.equal(tokenFeet({ ...open, grid: flatGrid }, striker, { ...striker, elevation: 20 }), 20);

// Shared fog packs eight samples to a byte and reads back the same, the ragged last byte too.
const mask = Uint8Array.from([1, 0, 0, 1, 0, 0, 0, 0, 1, 1]);
const packed = new Uint8Array(packSeen(mask));

assert.equal(packed.length, 2);
assert.deepEqual(
    [...mask].map((_, index) => (packedFlag(packed, index) ? 1 : 0)),
    [...mask],
);

// How hurt looks: bloodied at half, critical at a quarter, down at 0, and the numbers stay home.
assert.deepEqual(
    [40, 39, 20, 11, 10, 0].map((hp) => healthState(hp, 40)),
    ['unhurt', 'hurt', 'bloodied', 'bloodied', 'critical', 'down'],
);

const hidden = withoutNumbers<Token>({
    id: 'a',
    kind: 'player',
    name: 'A',
    color: '#000000',
    size: 'medium',
    speed: 30,
    x: 0,
    y: 0,
    hp: 5,
    maxHp: 40,
    tempHp: 3,
    ac: 15,
    perception: 12,
});

assert.equal(hidden.state, 'critical');
assert.deepEqual(
    [hidden.hp, hidden.maxHp, hidden.tempHp, hidden.ac, hidden.perception],
    [undefined, undefined, undefined, undefined, undefined],
);
assert.deepEqual(cleanStats({ hp: 50, maxHp: 30.4, tempHp: -2, ac: Number.NaN, perception: 99 }), {
    hp: 30,
    maxHp: 30,
    tempHp: 0,
    ac: 0,
    perception: 50,
});

// Damage takes temp HP first and stops at 0; healing stops at max and never adds temp HP.
assert.deepEqual(applyHit({ hp: 20, maxHp: 30, tempHp: 5 }, 'attack', 8), { hp: 17, tempHp: 0 });
assert.deepEqual(applyHit({ hp: 20, maxHp: 30, tempHp: 5 }, 'attack', 3), { hp: 20, tempHp: 2 });
assert.deepEqual(applyHit({ hp: 4, maxHp: 30 }, 'attack', 50), { hp: 0, tempHp: 0 });
assert.deepEqual(applyHit({ hp: 25, maxHp: 30, tempHp: 2 }, 'heal', 10), { hp: 30, tempHp: 2 });

// A rest gives full HP and clears temp HP and conditions.
assert.deepEqual(restedOn({ maxHp: 30 }), { hp: 30, tempHp: 0, conditions: [] });
assert.equal(restedOn({}), null);
assert.equal(tokenName('  arya '), 'Arya');
assert.equal(tokenName(' '), '');

// Undo gives back exactly what a hit took from a token untouched since, and only the hit's own
// change from one healed since.
assert.deepEqual(undoneOn({ hp: 0, maxHp: 30, tempHp: 0 }, { hp: 4, tempHp: 2 }, { hp: 0, tempHp: 0 }), { hp: 4, tempHp: 2 });
assert.deepEqual(undoneOn({ hp: 10, maxHp: 30, tempHp: 0 }, { hp: 25, tempHp: 0 }, { hp: 5, tempHp: 0 }), { hp: 30, tempHp: 0, conditions: undefined });
assert.equal(undoneOn({ hp: 10, maxHp: 30 }, { hp: 20, tempHp: 0 }, { hp: 10, tempHp: 0 })?.hp, 20);

// A player brought to 0 goes down once, not again while there; a monster dies instead.
assert.equal(hitOn({ kind: 'player', hp: 5, maxHp: 30 }, 'attack', 9).downed, true);
assert.equal(hitOn({ kind: 'player', hp: 0, maxHp: 30 }, 'attack', 9).downed, false);
assert.deepEqual(hitOn({ kind: 'npc', hp: 5, maxHp: 30 }, 'attack', 9), {
    after: { hp: 0, tempHp: 0, conditions: undefined },
    died: true,
    downed: false,
});
assert.deepEqual(
    hitOn(
        {
            kind: 'player',
            hp: 0,
            maxHp: 30,
            conditions: [{ id: 'prone' }, { id: 'failed', value: 2 }],
        },
        'heal',
        4,
    ).after?.conditions,
    [{ id: 'prone' }],
);

// Out of a fight a player hurts only themselves and their summons; in one, anyone.
assert.ok(mayHurt(false, 'me', { id: 'me' }));
assert.ok(mayHurt(false, 'me', { id: 'wolf', summonOf: 'me' }));
assert.ok(!mayHurt(false, 'me', { id: 'ogre' }));
assert.ok(!mayHurt(false, 'me', { id: 'cat', summonOf: 'you' }));
assert.ok(!mayHurt(false, null, { id: 'ogre' }));
assert.ok(mayHurt(true, 'me', { id: 'ogre' }) && mayHurt(true, null, { id: 'ogre' }));

// Conditions keep to the system's list and order, once each, values whole and in range.
assert.deepEqual(
    cleanConditions('5e', [
        { id: 'prone' },
        { id: 'clumsy', value: 2 },
        { id: 'exhaustion', value: 9.6 },
        { id: 'prone' },
        { id: 'blinded', value: 3 },
    ]),
    [{ id: 'blinded' }, { id: 'exhaustion', value: 6 }, { id: 'prone' }],
);
assert.deepEqual(cleanConditions('pf2e', [{ id: 'frightened' }, { id: 'dying', value: 0 }]), [
    { id: 'dying', value: 1 },
    { id: 'frightened', value: 1 },
]);

// Initiative: higher rolls first; a tie goes to players in 5e and to monsters in Pathfinder 2e.
const kinds: Record<string, Token['kind']> = {
    ann: 'player',
    bo: 'player',
    orc: 'npc',
    imp: 'npc',
};
const here = Object.entries(kinds).map(([id, kind]) => ({ id, kind }));
const roll = (system: 'pf2e' | '5e') =>
    [
        { id: 'orc', roll: 12 },
        { id: 'ann', roll: 12 },
        { id: 'bo', roll: 18 },
        { id: 'imp', roll: 3 },
    ].reduce(
        (fight, { id, roll: value }) =>
            withRoll(fight, { id, kind: kinds[id] }, value, here, system),
        newFight,
    );
const order = (fight: typeof newFight) => fight.order.map((entry) => entry.tokenId);

assert.deepEqual(order(roll('5e')), ['bo', 'ann', 'orc', 'imp']);
assert.deepEqual(order(roll('pf2e')), ['bo', 'orc', 'ann', 'imp']);
assert.deepEqual(order(swapped(roll('5e'), 'orc', true)), ['bo', 'orc', 'ann', 'imp']);

const annAway = { ...roll('5e'), order: roll('5e').order.map((entry) => (entry.tokenId === 'ann' ? { ...entry, away: true } : entry)) };

assert.deepEqual(order(swapped(annAway, 'orc', true)), ['orc', 'ann', 'bo', 'imp']);
assert.deepEqual(order(swapped(annAway, 'bo', true)), order(annAway));
assert.deepEqual(order(begun(annAway, (id) => id !== 'ann')), order(annAway));
assert.equal(cleanRoll(150.4), 99);
assert.equal(cleanRoll(Number.NaN), null);

// Turns skip whoever is gone and start a new round after the last; a new roll is slotted in.
const everyone = () => true;
const fight = begun(roll('5e'), everyone);

assert.equal(fight.turn, 'bo');
assert.equal(upNext(fight, everyone), 'ann');

const orcGone = nextTurn(nextTurn(fight, everyone), (id) => id !== 'orc');
const wrapped = nextTurn({ ...fight, turn: 'imp' }, everyone);

assert.deepEqual([order(orcGone), orcGone.turn], [['bo', 'ann', 'imp'], 'imp']);
assert.deepEqual([wrapped.round, wrapped.turn], [2, 'bo']);
assert.equal(withoutRoll(fight, 'bo', everyone).turn, 'ann');
assert.deepEqual(order(withRoll(fight, { id: 'cy', kind: 'player' }, 15, here, '5e')), [
    'bo',
    'cy',
    'ann',
    'orc',
    'imp',
]);

// A companion takes its player's roll, right after them, and keeps its own once it has one.
{
    const ann = { id: 'ann', kind: 'player' as const };
    const wolf = { id: 'wolf', kind: 'player' as const, summonOf: 'ann' };
    const all = [...here, wolf];
    const both = withRoll(newFight, ann, 12, all, '5e');
    const apart = withRoll(withRoll(both, wolf, 5, all, '5e'), ann, 20, all, '5e');

    assert.deepEqual(both.order, [{ tokenId: 'ann', roll: 12 }, { tokenId: 'wolf', roll: 12 }]);
    assert.deepEqual(apart.order, [{ tokenId: 'ann', roll: 20 }, { tokenId: 'wolf', roll: 5 }]);

    // On its player's number it is right after them, also called late or when they come to its number.
    const owl = { ...wolf, id: 'owl' };
    const late = withRoll(withRoll(both, { id: 'bo', kind: 'player' }, 12, all, '5e'), owl, 12, [...all, owl], '5e');
    const met = withRoll(withRoll(apart, { id: 'bo', kind: 'player' }, 5, all, '5e'), ann, 5, all, '5e');

    assert.deepEqual(order(late), ['ann', 'wolf', 'owl', 'bo']);
    assert.deepEqual(order(met), ['bo', 'ann', 'wolf']);
}

// A stat block gives a token its numbers in either system, and shows as the blocks it is written in.
assert.deepEqual(statsOf(statBlockTemplates['5e']), {
    name: 'Monster name',
    size: 'medium',
    ac: 12,
    maxHp: 11,
    speed: 30,
    perception: 12,
});
assert.deepEqual(statsOf(statBlockTemplates.pf2e), {
    name: 'Creature name',
    size: 'medium',
    ac: 16,
    maxHp: 20,
    speed: 25,
    perception: 16,
});
assert.deepEqual(statsOf('> ## Ogre\n> *Large giant*\n> **AC:** 11'), {
    name: '',
    size: 'large',
    ac: 11,
    maxHp: undefined,
    speed: undefined,
    perception: undefined,
});
assert.deepEqual(
    blocksOf('# Imp\n**AC** 13\n**HP** 10\n\n| A | B |\n|---|---|\n| 1 | 2 |\n- one\n---'),
    [
        { kind: 'heading', level: 1, text: 'Imp' },
        { kind: 'lines', lines: ['**AC** 13', '**HP** 10'] },
        { kind: 'table', head: ['A', 'B'], rows: [['1', '2']] },
        { kind: 'list', items: ['one'] },
        { kind: 'rule' },
    ],
);
assert.deepEqual(spansOf('***Bite.*** *Hit:* 5 x * 2'), [
    { text: 'Bite.', bold: true, italic: true },
    { text: ' ' },
    { text: 'Hit:', italic: true },
    { text: ' 5 x * 2' },
]);

// Who saved takes half, rounded down, so nothing of 1. A heal is never halved.
assert.equal(hitOn({ kind: 'npc', hp: 20, maxHp: 30 }, 'attack', 9, true).after?.hp, 16);
assert.equal(hitOn({ kind: 'npc', hp: 1, maxHp: 30 }, 'attack', 1, true).died, false);
assert.equal(hitOn({ kind: 'npc', hp: 10, maxHp: 30 }, 'heal', 9, true).after?.hp, 19);

// Who stands in a circle, a cone or a line: any cell of theirs, edge included, and never the spot a
// cone or a line comes from.
const covered = (mark: Mark, x: number, y: number, size: Token['size'] = 'medium', system: GameSystem = '5e') =>
    markCovers(mark, { ...base, size: 50, offsetX: 0, offsetY: 0 }, { x, y, size }, system);
const ball: Mark = { kind: 'area', from: { x: 125, y: 125 }, to: { x: 225, y: 125 } };
const breath: Mark = { ...ball, kind: 'cone' };

assert.ok(covered(ball, 225, 125) && covered(ball, 25, 125) && !covered(ball, 225, 225) && !covered(ball, 275, 125));
assert.ok(covered(ball, 250, 150, 'large'));
assert.ok(covered(breath, 225, 125) && !covered(breath, 125, 125) && !covered(breath, 25, 125));
assert.ok(!covered(breath, 175, 175) && covered(breath, 175, 175, 'medium', 'pf2e'));
assert.ok(!covered({ ...ball, kind: 'ruler' }, 175, 125));

const bolt: Mark = { ...ball, kind: 'line' };

assert.ok(covered(bolt, 175, 125) && covered(bolt, 225, 125) && !covered(bolt, 275, 125) && !covered(bolt, 175, 175));
assert.ok(covered(bolt, 200, 150, 'large') && !covered(bolt, 125, 125) && !covered(bolt, 150, 150, 'large'));

// A monster that goes down at 0 lies there like a player rather than dying.
assert.deepEqual(hitOn({ kind: 'npc', hp: 5, maxHp: 30, downs: true }, 'attack', 9), {
    after: { hp: 0, tempHp: 0, conditions: undefined },
    died: false,
    downed: true,
});

// The example session's ogre preset gives the numbers its token starts with.
assert.deepEqual(statsOf(demoOgreStatBlock), {
    name: 'Ogre',
    size: 'large',
    ac: 11,
    maxHp: 59,
    speed: 40,
    perception: 8,
});

// An aura is the ruler's circle around one cell, and counts from the edge of a bigger creature:
// 10 ft straight out is two cells past its own, and no third.
assert.equal(auraReach(base, 'medium', 10), 200);
assert.equal(auraReach(base, 'large', 10), 250);
assert.equal(auraReach(base, 'huge', 10), 300);

for (const grid of grids.filter(({ type }) => type === 'hex'))
{
    for (const size of ['medium', 'large', 'huge', 'gargantuan'] as const)
    {
        const origin = { q: 0, r: 0 };
        const last = Math.max(...footprint(grid, origin, size).filter((cell) => cell.r === 0).map((cell) => cell.q));
        const covers = (steps: number) =>
            distance(footprintCenter(grid, origin, size), cellCenter(grid, { q: last + steps, r: 0 })) <= auraReach(grid, size, 10) + 0.001;

        assert.ok(covers(2) && !covers(3), `${grid.hexOrientation} ${size}`);
    }
}

assert.equal(cleanAura(12.4), 12);
assert.equal(cleanAura(9999), 500);
assert.equal(cleanAura(0), undefined);
assert.equal(cleanAura(-5), undefined);
assert.equal(cleanAura(NaN), undefined);

// Initiative: the DEX modifier in 5e, an Initiative line over it, a bare DEX score worked out,
// Perception in Pathfinder 2e, then a Pathfinder token's passive Perception without a preset.
assert.equal(initiativeOf(demoOgreStatBlock, '5e'), -1);
assert.equal(initiativeOf(statBlockTemplates['5e'], '5e'), 1);
assert.equal(initiativeOf('**Initiative** +4 (14)\n**DEX** 18', '5e'), 4);
assert.equal(initiativeOf('**DEX** 15', 'other'), 2);
assert.equal(initiativeOf(statBlockTemplates.pf2e, 'pf2e'), 6);
assert.equal(initiativeOf('# Rat', '5e'), undefined);
assert.equal(initiativeBonus({ perception: 14 }, [], 'pf2e'), 4);
assert.equal(initiativeBonus({ perception: 14 }, [], '5e'), undefined);
assert.equal(initiativeBonus({ perception: 14, initiative: 5 }, [], '5e'), 5);
assert.deepEqual(
    cleanStats({ hp: 5, maxHp: 5, tempHp: 0, ac: 10, perception: 10, initiative: -40 }).initiative,
    -20,
);

// A companion shares its player's space: the smaller rides, the player at the same size, and
// only while it stands on the other.
{
    const square: Grid = { ...base, size: 50, offsetX: 0, offsetY: 0 };
    const hero = { id: 'hero', x: 75, y: 75, size: 'medium' as const };
    const owl = { id: 'owl', x: 75, y: 75, size: 'tiny' as const, summonOf: 'hero' };
    const horse = { id: 'horse', x: 100, y: 100, size: 'large' as const, summonOf: 'hero' };
    const wolf = { id: 'wolf', x: 75, y: 75, size: 'medium' as const, summonOf: 'hero' };

    assert.equal(ridesOn(square, owl, hero), true);
    assert.equal(ridesOn(square, hero, owl), false);
    assert.equal(ridesOn(square, hero, horse), true);
    assert.equal(ridesOn(square, horse, hero), false);
    assert.equal(ridesOn(square, wolf, hero), false);
    assert.equal(ridesOn(square, hero, wolf), true);
    assert.equal(ridesOn(square, { ...owl, x: 125 }, hero), false);
    assert.equal(ridesOn(square, { ...owl, summonOf: undefined }, hero), false);
}

// A cone starts on the nearer grid corner and reaches in whole cells. In Pathfinder 2e it points
// straight or diagonally; in 5e any way. Let go, it goes from every screen but hands itself over
// for a spell effect.
{
    const shared: (Mark | null)[] = [];
    let left: Mark | undefined;
    const cell = edited.grid.size;
    const cone = createTool(
        'cone',
        () => {},
        null,
        undefined,
        1,
        (mark, kept) =>
        {
            shared.push(mark);
            left = kept;
        },
    );
    const at = (x: number, y: number, system: GameSystem): ToolPointer => ({
        world: { x, y },
        free: false,
        zoom: 1,
        scenario: edited,
        seen: () => true,
        system,
    });

    cone?.down(at(cell - 2, cell + 2, 'pf2e'));
    cone?.move(at(cell * 3.9, cell * 1.6, 'pf2e'), true);
    assert.deepEqual(shared.at(-1), {
        kind: 'cone',
        from: { x: cell, y: cell },
        to: { x: cell * 4, y: cell },
    });

    cone?.move(at(cell * 3.9, cell * 1.6, '5e'), true);
    const free = shared.at(-1);

    assert.ok(free && free.to.y > cell && Math.abs(distance(free.from, free.to) - cell * 3) < 1e-9);

    cone?.up?.(at(cell * 3.9, cell * 1.6, '5e'));
    assert.equal(shared.at(-1), null);
    assert.deepEqual(left, free);

    // A line starts in the middle of the cell pressed, even near its corner.
    const line = createTool('line', () => {}, null, undefined, 1, (mark) => shared.push(mark));

    line?.down(at(cell + 2, cell + 2, '5e'));
    line?.move(at(cell * 4.4, cell * 1.5, '5e'), true);
    assert.deepEqual(shared.at(-1), { kind: 'line', from: { x: cell * 1.5, y: cell * 1.5 }, to: { x: cell * 4.5, y: cell * 1.5 } });
}

// A line takes a point only once the pointer moved a few screen pixels, and stops at its limit.
// The eraser finds only lines this screen may erase that pass near the pointer, between points too.
{
    const start = [{ x: 0, y: 0 }];

    assert.equal(extendLine(start, { x: 2, y: 0 }, 1), start);
    assert.equal(extendLine(start, { x: 2, y: 0 }, 4).length, 2);

    const full = Array.from({ length: maxDrawingPoints }, (_, x) => ({ x: x * 10, y: 0 }));

    assert.equal(extendLine(full, { x: 1e6, y: 0 }, 1), full);

    const lines: Drawing[] = [
        {
            id: 'mine',
            points: [
                { x: 0, y: 0 },
                { x: 100, y: 0 },
            ],
            width: 4,
            erasable: true,
        },
        {
            id: 'theirs',
            points: [
                { x: 0, y: 4 },
                { x: 100, y: 4 },
            ],
            width: 4,
            erasable: false,
        },
        { id: 'dot', points: [{ x: 300, y: 300 }], width: 4, erasable: true },
    ];

    assert.deepEqual(drawingsAt(lines, { x: 50, y: 3 }, 5), ['mine']);
    assert.deepEqual(drawingsAt(lines, { x: 50, y: 20 }, 5), []);
    assert.deepEqual(drawingsAt(lines, { x: 302, y: 301 }, 5), ['dot']);
}

// The weather: it moves with the map, and starts over where its cells repeat, so it never jumps and
// its numbers stay small enough for the shader however long it plays.
{
    const layer = { cell: [20, 200] as [number, number], across: 0, along: 900 };

    for (const kind of ['rain', 'snow', 'ash', 'sand', 'breeze', 'gale', 'fireflies'] as const)
    {
        const [x, y] = shiftOf(kind, layer, 500_000, { x: -9000, y: 90_000 });

        assert.ok(Math.abs(x) < 20 * 256 && Math.abs(y) < 200 * 256);
    }

    const [x, y] = shiftOf('fireflies', { ...layer, along: 0 }, 5, { x: 30, y: -40 });

    assert.deepEqual([x, y], [30, -40]);
    assert.equal(cleanIntensity(undefined), 0.5);
    assert.equal(cleanIntensity(3), 1);
    assert.equal(cleanSky(undefined), 0);
    assert.equal(cleanSky(-3), -1);
}

// The big titles: one for another map and one for a fight starting, none for a screen just opened.
{
    const quiet = { map: 'inn', rolling: false };
    const rolling = { map: 'inn', rolling: true };
    const unknown = { map: null, rolling: false };

    assert.equal(momentFor(quiet, { ...quiet, map: 'cave' }), 'map');
    assert.equal(momentFor(quiet, rolling), 'fight');
    // The first load, a reload or joining, in a quiet moment or mid-fight, and the session's end.
    assert.equal(momentFor(unknown, quiet), null);
    assert.equal(momentFor(unknown, rolling), null);
    assert.equal(momentFor(quiet, unknown), null);
    // Still rolling, the turns beginning or the fight ending says nothing.
    assert.equal(momentFor(rolling, rolling), null);
    assert.equal(momentFor(rolling, quiet), null);
    // A fight stays on its map, so leaving it mid-roll is only another map.
    assert.equal(momentFor(rolling, { ...quiet, map: 'cave' }), 'map');
}

// The music: the map's own track, unless the GM picked another or stopped it there.
{
    const tavern = { id: 'tavern', name: 'Tavern', videoId: 'aaaaaaaaaaa' };
    const battle = { id: 'battle', name: 'Battle', videoId: 'bbbbbbbbbbb' };
    const tracks = [tavern, battle];
    const inn = { id: 'inn', music: 'tavern' };
    const cellar = { id: 'cellar', music: 'tavern' };
    const arena = { id: 'arena', music: 'battle' };

    assert.equal(trackToPlay(tracks, inn, null, null), tavern);
    assert.equal(trackToPlay(tracks, arena, null, null), battle);
    // The same track on two maps is the same one, so it plays on.
    assert.equal(trackToPlay(tracks, inn, null, null), trackToPlay(tracks, cellar, null, null));
    // The GM's own pick stays on whichever map is played, and without one.
    assert.equal(trackToPlay(tracks, inn, battle, null), battle);
    assert.equal(trackToPlay(tracks, null, battle, null), battle);
    // Stopped on this map, on again on the next, even with the same track.
    assert.equal(trackToPlay(tracks, inn, null, inn), null);
    assert.equal(trackToPlay(tracks, cellar, null, inn), tavern);
    // And on again once the GM picks this map another track.
    assert.equal(trackToPlay(tracks, { ...inn, music: 'battle' }, null, inn), battle);
    // No live table, a map without music, and a track removed since.
    assert.equal(trackToPlay(tracks, null, null, null), null);
    assert.equal(trackToPlay(tracks, { id: 'road' }, null, null), null);
    assert.equal(trackToPlay([battle], inn, null, null), null);

    // A fight's track plays over the map's and the GM's pick, and the map's is back after it.
    const duringFight = pickForFight(tavern, null, battle);
    const afterFight = pickForFight(duringFight, battle, null);

    assert.equal(trackToPlay(tracks, inn, duringFight, null), battle);
    assert.equal(trackToPlay(tracks, inn, afterFight, null), tavern);
    // Stopped during the fight, it stays off. Another the GM picked by hand plays on after it.
    assert.equal(pickForFight(null, battle, null), null);
    assert.equal(pickForFight(tavern, battle, null), tavern);
}

// A see-through picture is cut to what it shows, and one without see-through parts is not offered.
{
    const pixels = new Uint8ClampedArray(5 * 4 * 4);

    for (const [x, y] of [[1, 1], [3, 2]])
        pixels[(y * 5 + x) * 4 + 3] = 255;

    assert.deepEqual(cutOutBox(pixels, 5), { left: 1, top: 1, width: 3, height: 2 });
    assert.equal(cutOutBox(new Uint8ClampedArray(5 * 4 * 4).fill(255), 5), null);
    assert.equal(cutOutBox(new Uint8ClampedArray(5 * 4 * 4), 5), null);

    // A figure stands on the hole's bottom, its middle over the hole's, whatever is empty around it.
    const figure = { out: 1.5, width: 0.4, height: 0.5, below: 0.25, aside: 0.1 };
    const at = placed(figure);

    assert.ok(Math.abs(at.top + at.height * 0.75 - 1) < 1e-9);
    assert.ok(Math.abs(at.middle + at.height * 0.1) < 1e-9);
    assert.ok(Math.abs(at.height * 0.5 - 3) < 1e-9);
    assert.equal(fitOut(bakedCutOut), 1.14);
    assert.equal(fitOut({ ...figure, width: 0.1 }), 1.35);
    assert.deepEqual(cleanCutOut(undefined), {});
    assert.deepEqual(cleanCutOut(figure), { cutOut: figure });
    assert.deepEqual(cleanCutOut({ out: 99, width: NaN, height: -1, below: Infinity, aside: -99 }), { cutOut: { out: tallest, width: 0.001, height: 0.001, below: 1, aside: -10 } });
}

// A new picture starts at its middle, follows the finger, and never leaves a gap in the token.
{
    const photo = centred({ width: 400, height: 1000 });

    assert.deepEqual(squareOf(photo), { left: 0, top: 300, side: 400 });
    assert.deepEqual(squareOf(shifted(photo, { down: 0.5 })), { left: 0, top: 100, side: 400 });
    assert.deepEqual(squareOf(shifted(photo, { closer: 2 })), { left: 100, top: 400, side: 200 });

    for (const change of [{ right: 9, down: 9 }, { right: -9, down: -9 }, { closer: 99, right: 9 }, { closer: 0 }])
    {
        const placing = shifted(shifted(photo, { closer: 3, down: 2 }), change);
        const { left, top, side } = squareOf(placing);

        assert.ok(placing.zoom >= 1 && placing.zoom <= closest);
        assert.ok(left > -1e-6 && top > -1e-6 && left + side < 400 + 1e-6 && top + side < 1000 + 1e-6);
    }
}

// The changelog and roadmap: entries, parts, text and items going on over a line, an item with no part.
{
    const notes = parseNotes('Before\n# v1 | 2026\nIntro\ngoes on\n\nNew\n## Map\n- **Fog:** first\n  more\n- second\n# Later\n- loose\n');

    assert.deepEqual(notes, [
        { title: 'v1 | 2026', text: ['Intro goes on', 'New'], parts: [{ title: 'Map', items: ['**Fog:** first more', 'second'] }] },
        { title: 'Later', text: [], parts: [{ title: '', items: ['loose'] }] },
    ]);
}

// A changelog link's preview: the newest dated version, plain text, cut at a whole change or word.
{
    const release = (items: string) => newestRelease(parseNotes(`# v1.2.0 | Not released yet\n- secret\n# v1.1.0 | 2026-12-23\n${items}\n# v1.0.0 | 2026-12-21\n- old\n`));
    const long = release(`- ${'word, '.repeat(40)}`)?.changes ?? '';

    assert.deepEqual(release('## New\n- **Fog:** first.\n## Fixed\n- second.'), { version: '1.1.0', changes: 'Fog: first. second.' });
    assert.equal(release(`- short.\n- ${'word '.repeat(40)}`)?.changes, 'short.');
    assert.match(long, /^(word, )+word…$/);
    assert.ok(long.length <= 160);
    assert.equal(newestRelease(parseNotes('# v1.2.0 | Not released yet\n- secret\n')), null);
}

// The tray: the same monsters stack whatever their number and place, a changed or renamed one does not.
{
    const ogre: Token = { id: 'a', kind: 'npc', name: 'Ogre', color: '#f00', size: 'large', speed: 40, x: 0, y: 0, hp: 59, maxHp: 59, tray: true };
    const tray: Token[] = [
        ogre,
        { ...ogre, id: 'b', name: 'Ogre 2', x: 50, conditions: undefined },
        { ...ogre, id: 'c', name: 'Ogre 3', hp: 12 },
        { ...ogre, id: 'd', name: 'Boss' },
        { ...ogre, id: 'e', name: 'Ogre 4' },
    ];
    const ids = (monsters: Token[]) => stacksOf(monsters).map((stack) => stack.monsters.map(({ id }) => id));

    assert.deepEqual(ids(tray), [['a', 'b', 'e'], ['c'], ['d']]);
    // Its key stays as the first one leaves, so its face does not fade and come back.
    assert.equal(stacksOf(tray)[0].key, stacksOf(tray.slice(1))[0].key);
}

// The magnifier stays in view and clear of the finger, wherever on the screen that is.
for (const view of [{ width: 375, height: 667 }, { width: 667, height: 375 }])
{
    for (let x = 0; x <= view.width; x += 25)
    {
        for (let y = 0; y <= view.height; y += 25)
        {
            const at = loupeAt({ x, y }, view);
            const half = loupeSize / 2;

            assert.ok(at.x >= half && at.x <= view.width - half && at.y >= half && at.y <= view.height - half);
            assert.ok(distance(at, { x, y }) > half + 25);
        }
    }
}

// A finger pins a circle's middle first, off the grid, and the next drag sets its edge.
{
    let ringed = walled;
    const ring = createTool('rings', (next) => void (ringed = next));
    const finger = (x: number, y: number): ToolPointer => ({ ...press(x, y), touch: true });

    assert.ok(ring?.pin);
    ring.pin({ ...finger(413, 507), free: true });
    assert.equal(ring.busy?.(), 2);
    ring.down(finger(500, 507));
    // A second finger drops the edge and leaves the middle.
    ring.cancel?.();
    assert.equal(ring.busy?.(), 2);
    ring.down(finger(500, 507));
    ring.move(finger(446, 507), true);
    ring.up?.(finger(446, 507));
    assert.equal(ring.busy?.(), 0);
    assert.ok(ringed.walls.slice(walled.walls.length).every((wall) => Math.abs(Math.hypot(wall.x1 - 413, wall.y1 - 507) - 33) < 1e-6));
}

// Each drag brings the nearest grid corner to the finger until Done, then each sizes the grid from there.
{
    let lined: Scenario = { ...walled, grid: { ...walled.grid, size: 50, offsetX: 0, offsetY: 0 } };
    const lineUp = createTool('line-up', (next) => void (lined = next));
    const drag = (from: Point, to: Point) =>
    {
        const at = (point: Point): ToolPointer => ({ ...press(point.x, point.y), scenario: lined, touch: true });

        lineUp?.down(at(from));
        lineUp?.move(at(to), true);
        lineUp?.up?.(at(to));
    };

    const corner = (x: number, y: number) => distance(nearestCorner(lined.grid, { x, y }), { x, y });

    drag({ x: 98, y: 104 }, { x: 107, y: 111 });
    assert.deepEqual([lined.grid.offsetX, lined.grid.offsetY, lined.grid.size], [7, 11, 50]);
    // Let go in the wrong place, it is moved again from any corner.
    drag({ x: 307, y: 111 }, { x: 310, y: 111 });
    drag({ x: 310, y: 111 }, { x: 307, y: 111 });
    drag({ x: 107, y: 111 }, { x: 107, y: 111 });
    assert.deepEqual([lined.grid.offsetX, lined.grid.offsetY, lined.grid.size], [7, 11, 50]);
    assert.equal(lineUp?.busy?.(), 1);
    assert.equal(lineUp?.key?.('Done', lined), true);
    assert.equal(lineUp?.busy?.(), 2);
    // Four cells right of the pin, dragged 40 further: each is 10 bigger, and the pin stays put.
    drag({ x: 305, y: 113 }, { x: 347, y: 111 });
    assert.equal(lined.grid.size, 60);
    assert.ok(corner(107, 111) < 1e-6 && corner(347, 111) < 1e-6);
    // Sized again, and the pin itself moves nothing.
    drag({ x: 347, y: 111 }, { x: 307, y: 111 });
    drag({ x: 107, y: 111 }, { x: 150, y: 150 });
    assert.equal(lined.grid.size, 50);
    assert.ok(corner(107, 111) < 1e-6);
}

// Lined up and then changed in the panel, tokens and the spawn point keep their cells from the pin,
// carried at once, as a save does, or in steps. A drag up and left and a pin mid map, on every grid.
for (const type of grids)
{
    const grid = { ...type, size: 70, offsetX: 0, offsetY: 0 };
    const spots = [{ q: 6, r: 4 }, { q: 12, r: 7 }].map((cell) => cellCenter(grid, cell));
    const start: Scenario = { ...walled, walls: [], grid, spawn: spots[0] };
    let lined = start;
    const lineUp = createTool('line-up', (next) => void (lined = next));
    const drag = (from: Point, to: Point) =>
    {
        const at = (point: Point): ToolPointer => ({ ...press(point.x, point.y), scenario: lined, touch: true });

        lineUp?.down(at(from));
        lineUp?.move(at(to), true);
        lineUp?.up?.(at(to));
    };

    const tokens = spots.map((spot) => ({ ...spot, size: 'medium' as const }));
    /** Every token as far from the pin as it was, in cells. */
    const keeps = (next: Grid, corner: Point, pin: Point) =>
        regridSpots({ ...start, grid: next }, tokens, grid).every((spot, index) =>
            distance(spot, { x: pin.x + ((spots[index].x - corner.x) * next.size) / grid.size, y: pin.y + ((spots[index].y - corner.y) * next.size) / grid.size }) < 1e-6);
    const corner = nearestCorner(grid, { x: 560, y: 420 });
    const pin = { x: corner.x - 9, y: corner.y - 12 };

    drag(corner, pin);
    assert.ok(keeps(lined.grid, corner, pin));
    lineUp?.key?.('Done', lined);

    const other = nearestCorner(lined.grid, { x: pin.x + 210, y: pin.y });

    drag(other, { x: pin.x + (other.x - pin.x) * 1.4, y: pin.y + (other.y - pin.y) * 1.4 });
    assert.ok(Math.abs(lined.grid.size - 98) < 0.01 && keeps(lined.grid, corner, pin));
    assert.ok(distance(lined.spawn, regridSpots({ ...start, grid: lined.grid }, tokens, grid)[0]) < 1e-6);

    // Its look leaves the lines alone, and a size typed grows it from the offset shown, as ever.
    assert.ok(sameCells(changeGrid(lined.grid, { opacity: 0.4 }, 0.5), lined.grid));
    const shown = wrapOffset(lined.grid);
    const typed = changeGrid(lined.grid, { size: 110 }, 0.5);
    const [before] = regridSpots(lined, tokens, grid);

    assert.ok(distance({ x: wrapOffset(typed).offsetX, y: wrapOffset(typed).offsetY }, { x: shown.offsetX, y: shown.offsetY }) < 1e-6);
    assert.ok(distance(carried(lined.grid, typed, before), carried(shown, { ...shown, size: 110 }, before)) < 1e-6);
}
