/*
 * The furniture itself, without anything about drawing it. Every size is in millimetres.
 * x runs left to right seen from the front, y up from the floor, f from the front edge to the wall.
 */

export const defaults = {
    width: 450,
    depth: 150,
    height: 950,
    leg: 25,
    ply: 18,
    panel: 12,
    cleat: 15,
    shelf1: 150,
    shelf2: 450,
    shelf3: 750,
    lowerDepth: 140,
};

export const paramInfo = [
    ['width', 'Overall width', 410, 450],
    ['depth', 'Overall depth', 140, 150],
    ['height', 'Overall height', 930, 950],
    ['leg', 'Leg thickness', 20, 30],
    ['ply', 'Top and shelf plywood', 15, 18],
    ['panel', 'Side G and door plywood', 12, 15],
    ['cleat', 'Support thickness', 15, 20],
    ['shelf1', 'Bottom shelf, top face', 100, 250],
    ['shelf2', 'Middle shelf, top face', 300, 540],
    ['shelf3', 'Top shelf E, top face', 715, 755],
    ['lowerDepth', 'Depth of the two lower shelves', 98, 140],
];

/** Legs, shelves and supports stop this far short of the outside, so small errors never stick out. */
const SETBACK = 5;
const DOOR_GAP = 2;
const SCREW_LENGTHS = [10, 12, 16, 20, 25, 30, 35, 40, 45, 50];

/** The longest stock screw that still leaves `margin` of wood in front of its tip. */
const screwLength = (through, into, margin = 4) =>
    SCREW_LENGTHS.filter((l) => l <= through + into - margin).pop() ?? 0;

const box = (x0, x1, y0, y1, f0, f1) => ({
    axis: 'y',
    from: y0,
    to: y1,
    poly: [
        [x0, f0],
        [x1, f0],
        [x1, f1],
        [x0, f1],
    ],
});

/** The picture strips keep the back this far off the wall. */
const WALL_GAP = 3;

/** Felt pads under the legs. Heights in the model start at the wood, so the floor is this far below 0. */
const PAD = 3;

/** The socket frame, measured on the wall from the floor. Its right edge is level with the right side of the console.
 * The notch in the leg is `spare` higher at the top and the bottom. `plug` is measured from the wall. */
const SOCKETS = { from: 245, to: 335, width: 160, thick: 10, plug: 35, notch: 10, spare: 5 };

/** Width and depth of a cable slit. */
const SLIT = 10;

/** A board from edge e0 to e1, with cut-outs [centre, width, depth] in edge e1. One as wide as it is deep
 * is a cable slit: a drilled hole, sawn open to the edge. */
function notched(x0, x1, e0, e1, cuts) {
    const inward = Math.sign(e0 - e1);
    const poly = [
        [x0, e0],
        [x1, e0],
        [x1, e1],
    ];
    for (const [c, w, d] of [...cuts].sort((a, b) => b[0] - a[0]))
        poly.push(
            [c + w / 2, e1],
            ...(w === d
                ? Array.from({ length: 13 }, (_, i) => {
                      const a = (i * Math.PI) / 12;
                      return [c + (w / 2) * Math.cos(a), e1 + inward * (w / 2) * (1 + Math.sin(a))];
                  })
                : [
                      [c + w / 2, e1 + inward * d],
                      [c - w / 2, e1 + inward * d],
                  ]),
            [c - w / 2, e1],
        );
    return [...poly, [x0, e1]];
}

/** Polygons are [x, f] on axis y, [x, y] on axis f and [y, f] on axis x. */
const axesOf = { y: ['x', 'f'], f: ['x', 'y'], x: ['y', 'f'] };

export function bounds(part) {
    const b = { x: [1e9, -1e9], y: [1e9, -1e9], f: [1e9, -1e9] };
    const grow = (k, v) => {
        b[k][0] = Math.min(b[k][0], v);
        b[k][1] = Math.max(b[k][1], v);
    };
    for (const s of part.solids) {
        grow(s.axis, s.from);
        grow(s.axis, s.to);
        for (const [a, c] of s.poly) {
            grow(axesOf[s.axis][0], a);
            grow(axesOf[s.axis][1], c);
        }
    }
    return b;
}

export function build(p) {
    const { width: W, depth: D, height: H, leg: L, ply: T, panel: P, cleat: C } = p;
    const parts = [];
    const screws = [];
    const legTop = H - T;
    const mid = D / 2;
    const f0 = SETBACK;
    const f1 = D - SETBACK;
    const add = (id, name, type, solids, explode, extra = {}) =>
        parts.push({
            id,
            name,
            type,
            solids: Array.isArray(solids) ? solids : [solids],
            explode,
            ...extra,
        });
    const screw = (joint, from, into, d, len, head, dir, extra = {}) =>
        screws.push({ joint, from, into, d, len, head, dir, ...extra });
    const sides = [
        { s: 'left', at: (v) => v, out: -1 },
        { s: 'right', at: (v) => W - v, out: 1 },
    ];
    /** A span given for the left side, mirrored for the right. */
    const span = (side, a, b) => [side.at(a), side.at(b)].sort((m, n) => m - n);
    const levels = [
        { n: 1, name: 'Bottom', top: p.shelf1, depth: Math.min(p.lowerDepth, D - 10) },
        { n: 2, name: 'Middle', top: p.shelf2, depth: Math.min(p.lowerDepth, D - 10) },
        { n: 3, name: 'Top', top: p.shelf3, depth: D - 10 },
    ];

    const notch = [
        (SOCKETS.from + SOCKETS.to) / 2 - PAD,
        SOCKETS.to - SOCKETS.from + 2 * SOCKETS.spare,
        SOCKETS.notch,
    ];

    // Legs.
    for (const side of sides)
        for (const [end, a, b] of [
            ['front', 0, L],
            ['rear', D - L, D],
        ]) {
            // The socket frame sits behind the right rear leg.
            const cuts = side.s === 'right' && end === 'rear' ? [notch] : [];
            const [from, to] = span(side, 0, L);
            add(
                `pad-${side.s}-${end}`,
                `Felt pad, ${side.s} ${end}`,
                'metal',
                box(from + 2.5, to - 2.5, -PAD, 0, a + 2.5, b - 2.5),
                [side.out * 150, -40, end === 'front' ? -70 : 70],
                { hardware: true, pad: true },
            );
            add(
                `leg-${side.s}-${end}`,
                `Leg A, ${side.s} ${end}`,
                'leg',
                { axis: 'x', from, to, poly: notched(0, legTop, a, b, cuts) },
                [side.out * 150, 0, end === 'front' ? -70 : 70],
                { cuts, grain: 'y', cut: 'Leg', material: `Solid wood ${L} × ${L}` },
            );
        }

    // Cleats and shelves.
    const legHole = 10;
    const cleatLen = f1 - f0;
    const shelfHoles = [mid - 30, mid + 30];
    for (const lv of levels) {
        const under = lv.top - T;
        for (const side of sides) {
            const id = `cleat-${lv.n}-${side.s}`;
            add(
                id,
                `Support B, ${lv.name.toLowerCase()} shelf, ${side.s}`,
                'cleat',
                box(...span(side, L, L + C), under - C, under, f0, f1),
                [side.out * -45, -35, 0],
                { grain: 'f', cut: 'Shelf cleat', material: `Solid wood ${C} × ${C}` },
            );
            for (const [end, f] of [
                ['front', f0 + legHole],
                ['rear', f1 - legHole],
            ])
                screw(
                    'A',
                    id,
                    `leg-${side.s}-${end}`,
                    4,
                    screwLength(C, L),
                    [side.at(L + C), under - C / 2, f],
                    [side.out, 0, 0],
                );
            for (const f of shelfHoles)
                screw(
                    'B',
                    id,
                    `shelf-${lv.n}`,
                    3.5,
                    screwLength(C, T),
                    [side.at(L + C / 2), under - C, f],
                    [0, 1, 0],
                );
        }
        const x0 = L + 1;
        const x1 = W - L - 1;
        // The open door hangs in front of the top shelf E, so that shelf starts behind the door.
        const s0 = lv.n === 3 ? f0 + P + 3 : mid - lv.depth / 2;
        const s1 = lv.n === 3 ? f1 : mid + lv.depth / 2;
        // The mains lead drops along the wall to the sockets, which sit above the bottom shelf. A shallow
        // shelf ends in front of it.
        const cuts = lv.n > 1 && s1 > D - 15 ? [[W - 85, SLIT, SLIT]] : [];
        add(
            `shelf-${lv.n}`,
            `${lv.name} shelf ${lv.n === 3 ? 'E' : 'D'}`,
            'shelf',
            { axis: 'y', from: under, to: lv.top, poly: notched(x0, x1, s0, s1, cuts) },
            [0, lv.n === 3 ? 25 : 60, 0],
            {
                cuts,
                grain: 'x',
                cut: lv.n === 3 ? 'Upper shelf' : 'Lower shelf',
                material: `${T} mm plywood`,
            },
        );
    }

    // Rail that stops the frame leaning sideways.
    const railTop = p.shelf3 - T - C;
    const railBottom = railTop - 60;
    const railFront = D - L - T;
    add(
        'rail',
        'Rail F',
        'rail',
        box(0, W, railBottom, railTop, railFront, D - L),
        [0, -60, -110],
        { grain: 'x', cut: 'Rear rail', material: `${T} mm plywood` },
    );
    for (const side of sides)
        for (const y of [railBottom + 12, railTop - 12])
            screw(
                'C',
                'rail',
                `leg-${side.s}-rear`,
                4,
                screwLength(T, L),
                [side.at(L / 2), y, railFront],
                [0, 0, 1],
            );

    // Compartment sides and the supports that hold the top.
    const s3 = p.shelf3;
    const topCleatFront = f0 + P + 3;
    const clear = legTop - s3;
    for (const side of sides) {
        const id = `panel-${side.s}`;
        add(
            id,
            `Side G, ${side.s}`,
            'panel',
            box(...span(side, L, L + P), s3, legTop, f0, f1),
            [side.out * -20, 130, 0],
            { grain: 'y', cut: 'Side panel', material: `${P} mm plywood` },
        );
        for (const [end, f] of [
            ['front', f0 + legHole],
            ['rear', f1 - legHole],
        ])
            for (const y of [s3 + 25, s3 + clear / 2, legTop - C - 12])
                screw(
                    'D',
                    id,
                    `leg-${side.s}-${end}`,
                    4,
                    screwLength(P, L, 6),
                    [side.at(L + P), y, f],
                    [side.out, 0, 0],
                );
        const tid = `topcleat-${side.s}`;
        add(
            tid,
            `Support C, ${side.s}`,
            'cleat',
            box(...span(side, L + P, L + P + C), legTop - C, legTop, topCleatFront, f1),
            [side.out * -60, 130, 0],
            { grain: 'f', cut: 'Top cleat', material: `Solid wood ${C} × ${C}` },
        );
        for (const f of [40, mid + 7, f1 - 20])
            screw(
                'E',
                tid,
                id,
                3.5,
                screwLength(C, P, 2),
                [side.at(L + P + C), legTop - C / 2, f],
                [side.out, 0, 0],
            );
        for (const f of [55, f1 - 35])
            screw(
                'F',
                tid,
                'top',
                3.5,
                screwLength(C, T),
                [side.at(L + P + C / 2), legTop - C, f],
                [0, 1, 0],
            );
    }

    // Top. The slits let the phone cables come up behind it.
    const outlets = [Math.round(W * 0.43), Math.round(W * 0.69)];
    const topCuts = outlets.map((x) => [x, SLIT, SLIT]);
    add(
        'top',
        'Tabletop H',
        'top',
        {
            axis: 'y',
            from: legTop,
            to: H,
            poly: notched(0, W, 0, D, topCuts),
        },
        [0, 250, 0],
        { cuts: topCuts, grain: 'x', cut: 'Tabletop', material: `${T} mm plywood` },
    );

    // Door and hinge. The hinge lies in the inside corner, so none of it shows with the door closed.
    const axis = { y: s3 + 2, f: f0 + P + 2 };
    const doorX = [L + P + 2, W - L - P - 2];
    const doorY = [s3 + DOOR_GAP, legTop - DOOR_GAP];
    const back = f0 + P;
    const door = { door: true };
    const out = [0, 30, -190];
    const doorCuts = [[W / 2, 60, 15]];
    add(
        'door',
        'Drop-front door',
        'door',
        { axis: 'f', from: f0, to: back, poly: notched(...doorX, ...doorY, doorCuts) },
        out,
        { ...door, cuts: doorCuts, grain: 'x', cut: 'Door', material: `${P} mm plywood` },
    );
    const hingeX = [doorX[0] + 6, doorX[1] - 6];
    const circle = (y, f, r) =>
        Array.from({ length: 14 }, (_, i) => [
            y + r * Math.cos((i * Math.PI) / 7),
            f + r * Math.sin((i * Math.PI) / 7),
        ]);
    add(
        'hinge',
        'Piano hinge, fixed leaf',
        'metal',
        [
            box(...hingeX, s3, s3 + 1, axis.f + 2, axis.f + 14),
            { axis: 'x', from: hingeX[0], to: hingeX[1], poly: circle(axis.y, axis.f, 2) },
        ],
        [0, 75, -30],
        { hardware: true },
    );
    add(
        'hinge-door',
        'Piano hinge, door leaf',
        'metal',
        box(...hingeX, axis.y + 2, axis.y + 14, back, back + 1),
        [0, 30, -150],
        { ...door, hardware: true },
    );
    const hingeCount = Math.ceil((hingeX[1] - hingeX[0] - 30) / 60) + 1;
    for (let i = 0; i < hingeCount; i++) {
        const x = hingeX[0] + 15 + (i * (hingeX[1] - hingeX[0] - 30)) / (hingeCount - 1);
        screw('G', 'hinge', 'shelf-3', 2.5, 16, [x, s3 + 1, axis.f + 9], [0, -1, 0]);
        screw('G', 'hinge-door', 'door', 2.5, 10, [x, axis.y + 9, back + 1], [0, 0, -1], door);
    }

    // Folding stays, one pair of links per side.
    const pivot = { y: s3 + 130, f: Math.min(95, D - 50) };
    const doorPivot = { y: axis.y + 100, f: back + 8 };
    const stay = { axis, pivot, doorPivot };
    stay.link = Math.hypot(...Object.values(vec(stayEnds(stay, 90)))) / 2;
    for (const side of sides) {
        const inner = L + P;
        add(
            `stay-panel-${side.s}`,
            `Stay plate on the panel, ${side.s}`,
            'metal',
            box(
                ...span(side, inner, inner + 2),
                pivot.y - 18,
                pivot.y + 18,
                pivot.f - 8,
                pivot.f + 8,
            ),
            [side.out * -45, 130, 0],
            { hardware: true, stay: true },
        );
        add(
            `stay-door-${side.s}`,
            `Stay bracket on the door, ${side.s}`,
            'metal',
            [
                box(
                    ...span(side, inner + 3, inner + 15),
                    doorPivot.y - 18,
                    doorPivot.y + 18,
                    back,
                    back + 2,
                ),
                box(
                    ...span(side, inner + 7.5, inner + 9.5),
                    doorPivot.y - 6,
                    doorPivot.y + 6,
                    back + 2,
                    back + 13,
                ),
            ],
            [0, 30, -160],
            { ...door, hardware: true, stay: true },
        );
        for (const dy of [-13, 13]) {
            screw(
                'H',
                `stay-panel-${side.s}`,
                `panel-${side.s}`,
                3,
                10,
                [side.at(inner + 2), pivot.y + dy, pivot.f],
                [side.out, 0, 0],
            );
            screw(
                'H',
                `stay-door-${side.s}`,
                'door',
                3,
                10,
                [side.at(inner + 9), doorPivot.y + dy, back + 2],
                [0, 0, -1],
                door,
            );
        }
        for (const which of [0, 1])
            parts.push({
                id: `stay-link-${which}-${side.s}`,
                name: `Folding stay arm, ${side.s}`,
                type: 'metal',
                hardware: true,
                stay: true,
                link: { which, x: side.at(inner + 3.5 + which * 2.5) },
                solids: [],
                explode: [side.out * -45, 100, -40],
            });
    }

    // Magnetic catch.
    const cx = W - 130;
    add(
        'catch',
        'Magnetic catch',
        'metal',
        box(cx - 20, cx + 20, legTop - 14, legTop, back + 1, back + 17),
        [0, 170, -60],
        { hardware: true },
    );
    add(
        'catch-plate',
        'Catch plate',
        'metal',
        box(cx - 16, cx + 16, doorY[1] - 13, doorY[1] - 1, back, back + 1),
        [0, 30, -160],
        { ...door, hardware: true },
    );
    for (const dx of [-14, 14])
        screw('I', 'catch', 'top', 3, 20, [cx + dx, legTop - 12, back + 9], [0, 1, 0]);
    screw('I', 'catch-plate', 'door', 2.5, 10, [cx, doorY[1] - 7, back + 1], [0, 0, -1], door);

    // Picture strips on the back of the rear legs, two pairs above each other. They sit behind the 150 mm.
    for (const side of sides)
        for (const i of [0, 1]) {
            const y = legTop - 4 - i * 96;
            add(
                `wallstrip-${side.s}-${i + 1}`,
                `Picture strips, ${side.s}, ${i ? 'lower' : 'upper'} pair`,
                'metal',
                box(...span(side, L / 2 - 9.5, L / 2 + 9.5), y - 92, y, D, D + WALL_GAP),
                [0, 0, 60],
                { hardware: true, wall: true },
            );
        }

    addCharging({ add, p, outlets, s3 });

    return {
        p,
        sockets: SOCKETS,
        notch,
        parts,
        screws,
        axis,
        stay,
        levels,
        outlets,
        doorX,
        doorY,
        back,
        legTop,
        clear,
    };
}

/** Hook-and-loop tape, both halves pressed together. */
const TAPE = 3;

/** Loose items. None of them is made, they show how much room there is. */
function addCharging({ add, p, outlets, s3 }) {
    const { width: W, depth: D, height: H } = p;
    const loose = { loose: true };
    const base = s3 + TAPE;
    const wall = D + WALL_GAP;
    const [low, high] = [SOCKETS.from - PAD, SOCKETS.to - PAD];
    const middle = (low + high) / 2;
    // Two sockets in one frame are 71 mm apart, and the plug goes in the left one.
    const socket = W - SOCKETS.width / 2 - 35.5;
    for (const [i, x] of [90, 210].entries())
        add(
            `tape-${i + 1}`,
            `Hook-and-loop tape ${i + 1}`,
            'device',
            box(x, x + 100, s3, base, 87, 107),
            [0, 30, 150],
            loose,
        );
    add(
        'strip',
        'Power strip with switch',
        'device',
        box(70, 330, base, base + 40, 70, 125),
        [0, 60, 150],
        loose,
    );
    add(
        'switch',
        'Power strip switch',
        'red',
        box(296, 318, base + 40, base + 44, 88, 106),
        [0, 60, 150],
        loose,
    );
    for (const [i, x] of [130, 215].entries()) {
        add(
            `charger-${i + 1}`,
            `Phone charger ${i + 1}`,
            'device',
            box(x - 21, x + 21, base + 40, base + 92, 80, 112),
            [0, 110, 150],
            loose,
        );
        const sx = outlets[i];
        add(
            `clip-${i + 1}`,
            `Cable clip ${i + 1}`,
            'device',
            box(sx - 8, sx + 8, H, H + 9, D - 50, D - 36),
            [0, 330, 0],
            loose,
        );
        add(`cable-${i + 1}`, `Low-voltage USB-C cable ${i + 1}`, 'cable', [], [0, 330, 0], {
            ...loose,
            tube: {
                r: 2,
                points: [
                    [x, base + 92, 97],
                    [x + (sx - x) * 0.3, base + 118, 108],
                    [sx, H - 45, D - 7],
                    [sx, H, D - 7],
                    [sx, H + 5, D - 12],
                    [sx, H + 2.5, D - 35],
                    [sx, H + 2.5, 70],
                ],
            },
        });
    }
    add('cable-mains', 'Power strip mains lead', 'cable', [], [0, 60, 150], {
        ...loose,
        tube: {
            r: 3.5,
            points: [
                [330, base + 18, 97],
                [W - 95, s3 + 14, 112],
                [W - 85, s3 + 5, D - 10],
                [W - 85, s3 - 50, D - 10],
                [W - 85, high + 60, D - 10],
                [socket + 15, high + 12, D - 18],
                [socket, middle + 20, D - 20],
            ],
        },
    });
    add(
        'sockets',
        'Wall sockets',
        'device',
        box(W - SOCKETS.width, W, low, high, wall - SOCKETS.thick, wall),
        [0, 0, 150],
        loose,
    );
    add(
        'plug',
        'Plug in the left socket',
        'device',
        box(
            socket - 20,
            socket + 20,
            middle - 20,
            middle + 20,
            wall - SOCKETS.plug,
            wall - SOCKETS.thick,
        ),
        [0, 0, 110],
        loose,
    );
}

/** The parts of the furniture that a cable runs through, measured every 2 mm around its outside. */
function cableHits(m) {
    const inside = (poly, u, v) => {
        let hit = false;
        poly.forEach(([a, b], i) => {
            const [c, d] = poly.at(i - 1);
            if (b > v !== d > v && u < ((c - a) * (v - b)) / (d - b) + a) hit = !hit;
        });
        return hit;
    };
    const wood = m.parts.filter((q) => q.solids.length && !q.loose);
    const hits = new Set();
    for (const { name, tube } of m.parts.filter((q) => q.tube))
        for (let i = 1; i < tube.points.length; i++) {
            const [a, b] = [tube.points[i - 1], tube.points[i]];
            const steps = Math.ceil(Math.hypot(...a.map((v, k) => b[k] - v)) / 2);
            for (let j = 0; j <= steps; j++)
                for (const [dx, dy, df] of [
                    [1, 0, 0],
                    [-1, 0, 0],
                    [0, 1, 0],
                    [0, -1, 0],
                    [0, 0, 1],
                    [0, 0, -1],
                ]) {
                    const [x, y, f] = [dx, dy, df].map(
                        (d, k) => a[k] + ((b[k] - a[k]) * j) / steps + d * tube.r,
                    );
                    const at = { x: [x, y, f], y: [y, x, f], f: [f, x, y] };
                    for (const q of wood)
                        if (
                            q.solids.some((s) => {
                                const [w, u, v] = at[s.axis];
                                return w > s.from && w < s.to && inside(s.poly, u, v);
                            })
                        )
                            hits.add(`${name} runs through ${q.name}`);
                }
        }
    return [...hits];
}

/** Turns a point of the closed door to where it is with the door `deg` degrees open. */
export function swing(axis, y, f, deg) {
    const a = (deg * Math.PI) / 180;
    const dy = y - axis.y;
    const df = f - axis.f;
    return {
        y: axis.y + dy * Math.cos(a) + df * Math.sin(a),
        f: axis.f - dy * Math.sin(a) + df * Math.cos(a),
    };
}

export function stayEnds(stay, deg) {
    return { a: stay.pivot, b: swing(stay.axis, stay.doorPivot.y, stay.doorPivot.f, deg) };
}

const vec = ({ a, b }) => ({ y: a.y - b.y, f: a.f - b.f });

/** Where the middle joint of a folding stay sits. It always folds down and to the back. */
export function stayElbow(stay, deg) {
    const { a, b } = stayEnds(stay, deg);
    const d = vec({ a, b });
    const dist = Math.hypot(d.y, d.f);
    const off = Math.sqrt(Math.max(0, stay.link ** 2 - (dist / 2) ** 2));
    return {
        y: (a.y + b.y) / 2 - (off * d.f) / dist,
        f: (a.f + b.f) / 2 + (off * d.y) / dist,
        dist,
    };
}

const overlap = (a, b) => Math.min(a[1], b[1]) - Math.max(a[0], b[0]);

/** Weight in kg, for plywood at 680 and leg wood at 550 kg/m³. */
export function weight(m) {
    return m.parts
        .filter((q) => q.cut && !q.loose)
        .reduce((sum, q) => {
            const b = bounds(q);
            const volume = ['x', 'y', 'f'].reduce((v, k) => v * (b[k][1] - b[k][0]), 1e-9);
            return sum + volume * (q.material.includes('plywood') ? 680 : 550);
        }, 0);
}

/** Measures the model itself, so a changed size is judged by the same rules as the default one. */
export function checks(m) {
    const { p } = m;
    const list = [];
    const check = (ok, title, detail) => list.push({ ok, title, detail });
    const n = (v) => String(Math.round(v * 10) / 10);
    const fixed = m.parts.filter((q) => !q.loose && !q.wall && !q.pad && q.solids.length);
    const all = fixed.map((q) => ({ q, b: bounds(q) }));

    const size = ['x', 'y', 'f'].map((k) => [
        Math.min(...all.map(({ b }) => b[k][0])),
        Math.max(...all.map(({ b }) => b[k][1])),
    ]);
    const within =
        size[0][0] >= 0 &&
        size[0][1] <= 450 &&
        size[1][1] <= 950 &&
        size[2][0] >= 0 &&
        size[2][1] <= 150;
    check(
        within,
        'Fits inside 450 × 150 × 950 mm with the door closed',
        `Measured ${size.map(([a, b]) => n(b - a)).join(' × ')} mm (width × height × depth), hinge included. The felt pads add ${PAD} mm to the height. The picture strips hold it about 3 mm off the wall. Loose things on top are not counted.`,
    );

    // The sockets sit in the notch of a leg, so they have a check of their own.
    const solid = m.parts.filter((q) => q.solids.length && !['switch', 'sockets'].includes(q.id));
    const hits = [];
    for (const [i, a] of solid.entries())
        for (const b of solid.slice(i + 1)) {
            const [ba, bb] = [bounds(a), bounds(b)];
            if (['x', 'y', 'f'].every((k) => overlap(ba[k], bb[k]) > 0.01))
                hits.push(`${a.name} and ${b.name}`);
        }
    check(
        !hits.length,
        'No two parts take up the same space',
        hits.length ? hits.join('; ') : `${solid.length} parts compared with each other.`,
    );

    const shelfW = p.width - 2 * p.leg;
    const shelves = all.filter(({ q }) => q.type === 'shelf').map(({ b }) => b.x);
    const legsIn = [p.leg, p.width - p.leg];
    check(
        shelves.every(([a, b]) => a - legsIn[0] >= 0.5 && legsIn[1] - b >= 0.5),
        'Shelves fit between the legs',
        `${shelfW} mm between the legs, shelf ${shelfW - 2} mm, so 1 mm free on each side.`,
    );

    const onLeg = p.leg - SETBACK;
    const bearing = p.cleat - 1;
    check(
        onLeg >= 14 && bearing >= 12,
        'Supports touch the legs and carry the shelves',
        `Each support lies against ${onLeg} mm of the front leg and ${onLeg} mm of the rear leg. Each shelf end rests on ${bearing} mm of support.`,
    );

    const levelsOk = m.levels[1].top - m.levels[0].top >= 100 && p.shelf3 - p.shelf2 >= 200;
    check(
        levelsOk,
        'Shelves are far enough apart',
        `${p.shelf2 - p.shelf1 - p.ply} mm free above the bottom shelf, ${p.shelf3 - p.shelf2 - p.ply - p.cleat - 60} mm between the middle shelf and the rail F.`,
    );

    const bad = m.screws.filter((s) => !screwFits(m, s));
    check(
        !bad.length,
        'No screw tip comes out of the wood',
        bad.length
            ? bad.map((s) => `${s.from} into ${s.into}`).join('; ')
            : `${m.screws.length} screws measured. At least 1.5 mm of wood is left in front of every tip.`,
    );

    let near = 1e9;
    const real = m.screws.filter((s) => !s.door);
    for (const [i, a] of real.entries())
        for (const b of real.slice(i + 1)) near = Math.min(near, screwGap(a, b));
    check(
        near > 2,
        'Screws do not run into each other',
        `The closest two pass ${n(near)} mm apart.`,
    );

    // Door swing, sampled every degree along the edge of the door.
    const d = { y: m.doorY, f: [m.back - p.panel, m.back] };
    const edge = [];
    for (let y = d.y[0]; y <= d.y[1]; y += 1) edge.push([y, d.f[0]], [y, d.f[1]]);
    for (let f = d.f[0]; f <= d.f[1]; f += 1) edge.push([d.y[0], f], [d.y[1], f]);
    const doorHits = new Set();
    let highest = 0;
    const others = all.filter(
        ({ q, b }) => !q.door && q.id !== 'hinge' && overlap(b.x, m.doorX) > 0,
    );
    for (let deg = 0; deg <= 90; deg++)
        for (const [y, f] of edge) {
            const at = swing(m.axis, y, f, deg);
            highest = Math.max(highest, at.y);
            for (const { q, b } of others)
                if (
                    at.y > b.y[0] + 0.01 &&
                    at.y < b.y[1] - 0.01 &&
                    at.f > b.f[0] + 0.01 &&
                    at.f < b.f[1] - 0.01
                )
                    doorHits.add(q.name);
        }
    check(
        !doorHits.size,
        'Door opens without touching anything',
        doorHits.size
            ? [...doorHits].join('; ')
            : `Checked at every degree. The tightest spot is ${n(m.legTop - highest)} mm under the tabletop H, 2 mm to each side G. Open, the door reaches ${n(m.doorY[1] - m.axis.y - m.axis.f)} mm in front of the console.`,
    );

    let stayOk = true;
    let lowest = 1e9;
    let deepest = 0;
    let last = 0;
    for (let deg = 0; deg <= 90; deg++) {
        const e = stayElbow(m.stay, deg);
        lowest = Math.min(lowest, e.y);
        deepest = Math.max(deepest, e.f);
        if (e.dist < last - 0.01 || e.dist > 2 * m.stay.link + 0.01) stayOk = false;
        last = e.dist;
    }
    stayOk &&= lowest > p.shelf3 + 6 && deepest < p.depth - SETBACK - 6;
    check(
        stayOk,
        'Folding stays fit and stop the door level',
        `Two arms of ${n(m.stay.link)} mm, ${n(2 * m.stay.link)} mm when straight. While folding they stay ${n(lowest - p.shelf3)} mm above the shelf and ${n(p.depth - deepest)} mm from the wall.`,
    );

    const charger = bounds(m.parts.find((q) => q.id === 'charger-1'));
    const room = m.legTop - charger.y[1];
    check(
        room >= 40 && m.doorX[1] - 330 > 12,
        'Charging equipment fits',
        `Room for a strip of 260 × 55 × 40 mm. ${n(room)} mm is left above a 52 mm tall charger for the cable to bend.`,
    );

    const wires = m.parts.filter((q) => q.tube);
    const loops = wires.flatMap((q) =>
        q.tube.points
            .filter(([, y]) => y > p.shelf3 && y < m.legTop)
            .map(([, , f]) => f - q.tube.r),
    );
    const crossed = cableHits(m);
    const lead = Math.max(...wires.map((q) => 2 * q.tube.r));
    check(
        Math.min(...loops) > m.back + 20 && !crossed.length && lead + 4 <= p.leg,
        'Cables are not pinched',
        crossed.join('; ') ||
            'The phone cables rise through 10 × 10 mm slits in the back of the top. The mains lead drops straight down through a 10 × 10 mm slit in the back edge of the top shelf E and the middle shelf D, behind the rail F. It ends above the bottom shelf, at the sockets. The door never closes on a cable.',
    );

    const left = p.leg - SOCKETS.notch;
    const free = SOCKETS.notch - SOCKETS.thick + WALL_GAP;
    check(
        p.shelf1 + SOCKETS.spare <= SOCKETS.from - PAD &&
            p.shelf2 - p.ply - p.cleat >= SOCKETS.to - PAD + SOCKETS.spare &&
            free >= 1 &&
            left >= 15,
        'Sockets fit behind the console',
        `The frame is ${SOCKETS.from} to ${SOCKETS.to} mm above the floor, between the bottom shelf at ${p.shelf1 + PAD} mm and the middle one at ${p.shelf2 + PAD} mm, pads included. The notch in the back right leg leaves ${n(left)} mm of wood and ${n(free)} mm of air behind the frame.`,
    );

    const kg = weight(m);
    const hold = kg * 9.81 * (p.depth / 2);
    const push = hold / p.height / 9.81;
    // With the door open its weight moves forward, and a hand on its edge pulls the console over.
    const door = m.parts.filter((q) => q.id === 'door');
    const span = m.doorY[1] - m.axis.y;
    const middle = m.axis.f - (m.doorY[0] + m.doorY[1]) / 2 + m.axis.y;
    const lean =
        (hold + weight({ parts: door }) * 9.81 * (middle - (m.back - p.panel / 2))) /
        (span - m.axis.f) /
        9.81;
    list.push({
        ok: null,
        title: 'Tips easily, and picture strips are no tested protection',
        detail: `The wood weighs about ${n(kg)} kg on a ${p.depth} mm deep base. Without the strips, a push of about ${Math.round(push * 1000)} g at the top starts to tip it, or about ${n(lean)} kg on the edge of the open door. The strips are made for picture frames. They help against a bump, not against someone who leans, pulls or climbs. Do not rely on them where children can reach the console.`,
    });
    return list;
}

function screwFits(m, s) {
    const b = bounds(m.parts.find((q) => q.id === s.into));
    const tip = s.head.map((v, i) => v + s.dir[i] * s.len);
    return ['x', 'y', 'f'].every((k, i) => tip[i] >= b[k][0] + 1.4 && tip[i] <= b[k][1] - 1.4);
}

/** Closest distance between two axis-aligned screw shafts, taken along both as short steps. */
function screwGap(a, b) {
    let best = 1e9;
    if (Math.hypot(...a.head.map((v, i) => v - b.head[i])) > 120) return best;
    for (let i = 0; i <= a.len; i += 1)
        for (let j = 0; j <= b.len; j += 1)
            best = Math.min(
                best,
                Math.hypot(...a.head.map((v, k) => v + a.dir[k] * i - b.head[k] - b.dir[k] * j)),
            );
    return best - (a.d + b.d) / 2;
}

/** Longest side first, the way a cutting list is read. */
export function sizeOf(part) {
    if (part.size) return part.size;
    const b = bounds(part);
    return ['x', 'y', 'f']
        .map((k) => Math.round((b[k][1] - b[k][0]) * 10) / 10)
        .sort((a, c) => c - a);
}
