/* The words of the guide, with sizes and screw counts read from the model. */

/** The letter and the plain name a part has in the manual, by its name on the cutting list. */
export const LETTER = {
    Leg: ['A', 'Leg'],
    'Shelf cleat': ['B', 'Long support'],
    'Top cleat': ['C', 'Short support'],
    'Lower shelf': ['D', 'Shelf'],
    'Upper shelf': ['E', 'Top shelf'],
    'Rear rail': ['F', 'Rail'],
    'Side panel': ['G', 'Side'],
    Tabletop: ['H', 'Tabletop'],
    Door: ['J', 'Door'],
};

export const PILOT = { 4: 2.5, 3.5: 2.5, 3: 2, 2.5: 1.5 };

const n = (v) => Math.round(v * 10) / 10;

export function guide(m) {
    const { p } = m;
    const { width: W, depth: D, height: H, leg: L, ply: T, panel: P, cleat: C } = p;
    const u = m.levels.map((l) => l.top - T);
    const legLen = m.legTop;
    const of = (joint) => m.screws.filter((s) => s.joint === joint);
    const spec = (s) => `${s.d} × ${s.len} mm`;
    const A = spec(of('A')[0]);
    const B = spec(of('B')[0]);
    const E = spec(of('E')[0]);
    const F = spec(of('F')[0]);

    const legs = m.parts.filter((q) => q.type === 'leg').map((q) => q.id);
    const leftLegs = legs.filter((id) => id.includes('left'));
    const shelfCleats = m.parts.filter((q) => /^cleat-/.test(q.id)).map((q) => q.id);
    const frame = [...legs, ...shelfCleats];
    const shelves = ['shelf-1', 'shelf-2', 'shelf-3'];
    const panels = ['panel-left', 'panel-right'];
    const topCleats = ['topcleat-left', 'topcleat-right'];
    const doorParts = ['door', 'hinge', 'hinge-door'];
    const stays = m.parts.filter((q) => q.stay).map((q) => q.id);
    const catches = ['catch', 'catch-plate'];
    const wallStrips = m.parts.filter((q) => q.wall).map((q) => q.id);
    const pads = m.parts.filter((q) => q.pad).map((q) => q.id);
    const wood = [...frame, ...shelves, 'rail', ...panels, ...topCleats];
    const carcass = [...wood, 'top'];
    const furniture = [...carcass, ...doorParts, ...stays, ...catches, ...pads, ...wallStrips];
    const [notchFrom, notchTo] = [-1, 1].map((d) => m.notch[0] + (d * m.notch[1]) / 2);
    const tapes = ['tape-1', 'tape-2'];
    const loose = m.parts.filter((q) => q.loose).map((q) => q.id);

    const onWall = ['sockets', 'plug'];
    const charging = loose.filter((id) => !onWall.includes(id));

    const near = [0, L + 70, u[1] - C - 45, u[1] + T + 35, -5, 60];
    const inside = [L + C, u[1] - C / 2];

    const cleats = [
        {
            title: 'Why the 98 mm support had to change',
            text: `The gap between a front and a rear leg is ${D - 2 * L} mm. A 98 mm support on the inside of the legs fits in that gap and touches neither leg, so there is nothing to screw it to. The support has to be longer than the gap. At ${D - 10} mm it lies against ${L - 5} mm of each leg.`,
            scene: {
                show: [...leftLegs, 'demo', 'cleat-2-left'],
                offsets: { 'cleat-2-left': [0, -70, 0] },
                focusBox: [0, L + 40, u[1] - C - 95, u[1] + 40, 0, D],
                dir: [1, 0.35, -0.25],
                colour: true,
                labels: [
                    { at: [L + C, u[1] - 7, D / 2], text: '98 mm: touches no leg', dx: 0, dy: -70 },
                    {
                        at: [L + C, u[1] - 77, D / 2],
                        text: `${D - 10} mm: lies against both legs`,
                        dx: 0,
                        dy: 70,
                    },
                ],
            },
        },
        {
            title: '1. One support on the inside of a leg',
            text: `A support is a ${C} × ${C} mm strip of solid wood. Its side lies flat against the inside face of the leg, which is the face that looks towards the other pair of legs. It starts 5 mm behind the front of the leg, so its end does not stand out.`,
            scene: {
                show: ['leg-left-front', 'cleat-2-left'],
                focusBox: near,
                dir: [1, 0.55, -0.75],
                colour: true,
                labels: [
                    { at: [L / 2, u[1] + 25, 0], text: 'Leg', dx: -90, dy: -30 },
                    { at: [L + C, u[1] - C / 2, 45], text: 'Support', dx: 70, dy: 40 },
                    {
                        at: [L + C / 2, u[1], 35],
                        text: 'The shelf will rest on this face',
                        dx: 60,
                        dy: -90,
                    },
                ],
            },
        },
        {
            title: '2. The shelf resting on the support',
            text: `The weight goes from the shelf into the support, and from the support into the legs. The end of the shelf rests on ${C - 1} mm of support. The screws only keep it from moving, they do not carry it.`,
            scene: {
                show: ['leg-left-front', 'cleat-2-left', 'shelf-2'],
                focusBox: near,
                dir: [0.55, -0.3, -1],
                colour: true,
                labels: [
                    { at: [L / 2, u[1] + 40, 0], text: 'Leg', dx: -90, dy: -10 },
                    { at: [L + 55, u[1] + T / 2, 5], text: 'Shelf', dx: 60, dy: -90 },
                    {
                        at: [L + C / 2, u[1] - C / 2, 5],
                        text: 'Support, under the shelf',
                        dx: 80,
                        dy: 90,
                    },
                ],
            },
        },
        {
            title: '3. Taken apart',
            text: 'Orange is support, blue is shelf, brown is leg. The supports go on the legs first. The shelf is then lowered onto them.',
            scene: {
                show: [...legs, 'cleat-2-left', 'cleat-2-right', 'shelf-2'],
                offsets: {
                    'shelf-2': [0, 90, 0],
                    'cleat-2-left': [35, 0, 0],
                    'cleat-2-right': [-35, 0, 0],
                },
                focusBox: [0, W, u[1] - 60, u[1] + 130, 0, D],
                dir: [0.45, 0.5, -1],
                colour: true,
                labels: [
                    {
                        at: [W / 2, u[1] + 90 + T, D / 2],
                        text: 'Shelf, lowered onto both supports',
                        dx: 0,
                        dy: -60,
                    },
                    { at: [L + 42, u[1] - 7, 5], text: 'Left support', dx: 60, dy: 80 },
                    { at: [W - L - 42, u[1] - 7, 5], text: 'Right support', dx: -70, dy: 80 },
                ],
                arrows: [
                    { from: [L + 80, u[1] + 85, 5], to: [L + 80, u[1] + 5, 5] },
                    { from: [W - L - 80, u[1] + 85, 5], to: [W - L - 80, u[1] + 5, 5] },
                ],
            },
        },
        {
            title: '4. Where the screws go, and which way',
            text: `Seen from below, with the wood see-through. Two ${A} screws go sideways through the support into the legs, 10 mm from each support end. Two ${B} screws go straight up through the support into the shelf, ${n(D / 2 - 35)} mm from each support end. They are at different places along the support, so they never meet.`,
            scene: {
                show: [...leftLegs, 'cleat-2-left', 'shelf-2'],
                focusBox: [0, L + 75, u[1] - 70, u[1] + 40, 0, D],
                dir: [1, -0.45, -0.35],
                colour: true,
                xray: 'all',
                screws: ['A', 'B'],
                screwPart: 'cleat-2-left',
                pull: 1.1,
                arrows: 'screws',
                labels: [
                    {
                        at: [L + C + 45, inside[1], 15],
                        text: `${A}, sideways into the leg`,
                        dx: 40,
                        dy: -80,
                    },
                    {
                        at: [L + C / 2, u[1] - C - 40, D / 2 - 30],
                        text: `${B}, up into the shelf`,
                        dx: 30,
                        dy: 60,
                    },
                ],
            },
        },
        {
            title: '5. Fixing a support to its two legs',
            text: `Lay both legs flat with the inside faces up and ${D - 2 * L} mm apart. Put glue on the leg where the support will sit, line the top of the support up with your pencil line, and drive one screw into each leg.`,
            scene: {
                show: [...leftLegs, 'cleat-2-left'],
                offsets: { 'cleat-2-left': [45, 0, 0] },
                focusBox: [0, L + 100, u[1] - 70, u[1] + 45, 0, D],
                dir: [1, 0.6, -0.65],
                colour: true,
                screws: ['A'],
                pull: 1,
                arrows: 'screws',
                labels: [
                    { at: [L, u[1] - C / 2, 14], text: 'Glue here', dx: -70, dy: 70 },
                    { at: [L, u[1] - C / 2, D - 14], text: 'Glue here', dx: 30, dy: -90 },
                    { at: [L + 45, u[1] - C / 2, D / 2], text: 'Support', dx: 0, dy: 80 },
                ],
            },
        },
        {
            title: '6. All six supports B in place',
            text: `Three on the left pair of legs and three on the right pair. The top faces of the supports are ${u.join(', ')} mm above the floor. Two extra supports C, not shown here, hold the tabletop H.`,
            scene: {
                show: frame,
                dir: [0.75, 0.35, -1],
                colour: true,
                xray: legs,
                dims: u.map((v, i) => ({
                    a: [-30 - i * 50, 0, 0],
                    b: [-30 - i * 50, v, 0],
                    text: `${v}`,
                    atEnd: true,
                })),
            },
        },
    ];

    const joints = [
        {
            id: 'A',
            title: 'Support B to leg A',
            parts: 'Each of the 6 supports B to a front and a rear leg',
            where: `Inside faces of the legs. Support top faces ${u.join(', ')} mm above the floor. Holes 10 mm from each support end, in the middle of its height.`,
            how: 'Sideways, from the middle of the console outwards into the leg. Wood glue as well.',
            scene: { ...cleats[5].scene },
        },
        {
            id: 'B',
            title: 'Shelf D or E to support B',
            parts: 'Each of the 3 shelves to its 2 supports',
            where: `Underside of the shelf. Holes ${n(D / 2 - 35)} mm from each support end, in the middle of the support.`,
            how: 'Straight up from below, through the support into the shelf. Wood glue on the support.',
            scene: {
                show: [...frame, 'shelf-2'],
                focusBox: [0, 150, u[1] - 80, u[1] + 50, 0, D],
                dir: [1, -0.7, -0.8],
                xray: [...legs, 'shelf-2'],
                colour: true,
                screws: ['B'],
                screwPart: 'cleat-2-left',
                pull: 1,
                arrows: 'screws',
            },
        },
        {
            id: 'C',
            title: 'Rail F to rear legs A',
            parts: 'Rail F to both rear legs',
            where: `Front faces of the rear legs, right under the top supports B: rail from ${m.legTop && u[2] - C - 60} to ${u[2] - C} mm above the floor. Two holes per end, 12 mm from the top and bottom edge and ${L / 2} mm from the end.`,
            how: 'From the front towards the wall. Wood glue as well.',
            scene: {
                show: [...legs, 'cleat-3-left', 'cleat-3-right', 'rail'],
                focusBox: [0, W, u[2] - 130, u[2] + 40, 20, D],
                dir: [0.5, 0.35, -1],
                hide: ['leg-left-front', 'leg-right-front'],
                colour: true,
                screws: ['C'],
                pull: 1,
                arrows: 'screws',
            },
        },
        {
            id: 'D',
            title: 'Side G to legs A',
            parts: 'Each side G to a front and a rear leg',
            where: `Inside faces of the legs, standing on the top shelf E. Holes 10 mm from the front and rear edge, three above each other.`,
            how: 'Sideways, from inside the compartment into the leg. Wood glue on the legs and on the bottom edge.',
            scene: {
                show: [...leftLegs, 'cleat-3-left', 'shelf-3', 'panel-left', 'topcleat-left'],
                focusBox: [0, 130, p.shelf3 - 30, legLen + 10, 0, D],
                dir: [1, 0.35, -0.65],
                xray: ['shelf-3'],
                colour: true,
                screws: ['D'],
                pull: 1,
                arrows: 'screws',
            },
        },
        {
            id: 'E',
            title: 'Support C to side G',
            parts: 'Each of the 2 supports C to its side G',
            where: `Inside face of G, flush with its top edge. The front of the support is ${n(m.back - 5 + 3)} mm behind the front edge of G, to leave room for the door.`,
            how: 'Sideways through C into G. Wood glue as well. Only 2 mm of G is left in front of the tip, so set a drill stop.',
            scene: {
                show: ['panel-left', 'topcleat-left'],
                dir: [1, 0.3, -0.6],
                colour: true,
                screws: ['E'],
                pull: 1,
                arrows: 'screws',
            },
        },
        {
            id: 'F',
            title: 'Tabletop H to supports C',
            parts: 'Tabletop H to both supports C',
            where: 'Underside of the top, two screws per side.',
            how: 'Straight up from inside the compartment. Wood glue on the supports, the panel edges and the leg ends.',
            scene: {
                show: [...leftLegs, 'panel-left', 'topcleat-left', 'top'],
                focusBox: [0, 170, legLen - 90, H + 5, 0, D],
                dir: [1, -0.6, -0.75],
                xray: ['top', ...leftLegs],
                colour: true,
                screws: ['F'],
                pull: 1,
                arrows: 'screws',
            },
        },
        {
            id: 'G',
            title: 'Piano hinge, on the inside',
            parts: 'Inside of the door J to the top face of the top shelf E',
            where: 'In the inside corner between door and shelf. One leaf lies on the shelf, the other on the inside of the door. With the door closed, nothing of the hinge shows on the outside.',
            how: 'Long screws straight down into the shelf, short screws into the inside of the door. No glue. Use only the first, last and middle screw until the door swings freely.',
            scene: {
                show: ['shelf-3', ...doorParts],
                focusBox: [60, 230, p.shelf3 - 30, p.shelf3 + 40, -40, 60],
                dir: [0.5, 0.7, -1],
                door: 1,
                colour: true,
                screws: ['G'],
                pull: 1.6,
                arrows: 'screws',
            },
        },
        {
            id: 'H',
            title: 'Folding stays',
            parts: 'One stay on each side, from the side G to the inside of the door J',
            where: `Panel pivot ${n(m.stay.pivot.y - p.shelf3)} mm above the shelf and ${n(m.stay.pivot.f - 5)} mm behind the front edge of the panel. Door pivot ${n(m.stay.doorPivot.y - m.doorY[0])} mm above the bottom edge of the door. Each arm is ${n(m.stay.link)} mm between its pivots.`,
            how: 'Sideways into the panel, and square into the inside of the door. No glue. Screws of 10 mm at most, longer ones come through.',
            scene: {
                show: [
                    'shelf-3',
                    'panel-left',
                    'leg-left-rear',
                    ...doorParts,
                    ...stays.filter((id) => id.includes('left')),
                ],
                focusBox: [0, 120, p.shelf3 - 10, legLen, -120, D],
                dir: [1, 0.45, -0.45],
                door: 1,
                colour: true,
                screws: ['H'],
                screwPart: 'left',
                pull: 1.6,
                arrows: 'screws',
            },
        },
        {
            id: 'I',
            title: 'Magnetic catch',
            parts: 'Catch to the underside of the tabletop H, plate to the inside of the door J',
            where: `Centre of the catch ${W - 130} mm from the left side, 1 mm behind the closed door.`,
            how: 'Catch straight up into the top, plate into the inside of the door. No glue.',
            scene: {
                show: ['top', 'door', ...catches],
                focusBox: [W - 210, W - 60, legLen - 70, H, 0, 80],
                dir: [-0.5, -0.45, 1],
                colour: true,
                screws: ['I'],
                pull: 1,
                arrows: 'screws',
            },
        },
        {
            id: 'J',
            title: 'Picture strips on the wall',
            parts: 'Back of both rear legs A to the wall, two pairs per leg',
            where: `As high as possible, the upper pair 4 mm under the top, the lower pair 4 mm below that. The sides G stop 5 mm before the wall, so strips on them would not touch it.`,
            how: 'Pressed straight against the wall. Only on smooth, clean, painted walls. No tested protection against tipping.',
            scene: {
                show: [...carcass, ...wallStrips],
                focusBox: [0, W, legLen - 230, H, D - 30, D + 20],
                dir: [-0.6, 0.3, 1],
                colour: true,
                highlight: wallStrips,
            },
        },
    ].map((j) => {
        const groups = {};
        for (const s of of(j.id))
            groups[`${s.d} × ${s.len}`] = [(groups[`${s.d} × ${s.len}`]?.[0] ?? 0) + 1, s];
        return {
            ...j,
            screws: Object.entries(groups).map(([size, [qty, s]]) => ({
                size,
                qty,
                d: s.d,
                len: s.len,
            })),
        };
    });

    /** Steps like a flat-pack manual: `do` is all you need, `help` is for when something is unclear.
     * `part` names the group that starts there. */
    const pull = { pull: 1, arrows: 'screws' };
    const steps = [
        {
            part: 'Prepare',
            title: 'Cut the slits and the finger notch',
            tools: '10 mm drill, saw, jigsaw',
            media: 'cuts',
            do: [
                'Slit: drill a 10 mm hole, 5 mm from the back edge. Saw it open.',
                'Only one D gets a slit. Leave the other D whole.',
                'Finger notch in J: saw it with the jigsaw.',
                'Round all sharp edges with sandpaper.',
            ],
            help: [
                'The four slits are for the cables: two in H, one in E and one in one D.',
                'The notch in J is your door handle.',
            ],
        },
        {
            title: 'Drill the wide holes',
            tools: 'Drill, countersink',
            media: 'holes',
            do: [
                'Drill all the way through.',
                'Make a small funnel with the countersink, so the screw head sinks in.',
                'Make C and G in pairs: one left, one right, like a mirror.',
            ],
            help: [
                'Only B, C, F and G get holes now. You drill the thin holes later, while you build.',
            ],
        },
        {
            title: 'Draw 4 lines on each leg A',
            tools: 'Pencil, square, tape measure',
            media: 'lines',
            parts: ['4A'],
            do: [
                `Measure from the floor end: ${[...u, p.shelf3].join(', ')} mm.`,
                'Lay all 4 legs side by side and draw the lines in one go.',
            ],
            help: [
                `Lines 1, 2 and 3 are the top of each support B. Line 4 is the bottom of the side G.`,
                'Write on each leg: left or right, front or back.',
            ],
        },
        {
            title: 'Cut the notch in one leg A',
            parts: ['1A'],
            tools: 'Pencil, square, fine saw, chisel',
            do: [
                'Take 1 leg A. Stand it up with the 4 lines towards you.',
                'The side on your left is the back. Write on it: back right.',
                `On its back, draw a line ${notchFrom} mm and one ${notchTo} mm from the floor end.`,
                `Saw ${m.notch[2]} mm deep on both lines, and every 5 mm between them. Chisel it flat.`,
            ],
            help: [
                'The frame of the wall sockets goes into this notch.',
                `Pick a leg without knots here, because only ${L - m.notch[2]} mm of wood is left.`,
                'Before you saw, hold the leg against the sockets with a felt pad under it.',
            ],
            scene: {
                show: ['leg-right-rear'],
                focusBox: [W - L, W, notchFrom - 60, notchTo + 60, D - L, D],
                dir: [-0.35, 0.5, 1],
                up: [-1, 0, 0],
                marks: [['leg-right-rear', 0.42]],
                highlight: ['leg-right-rear'],
            },
        },
        {
            part: 'Frame',
            title: 'Make the left frame',
            tools: 'Glue, clamps, square',
            joints: ['A'],
            parts: ['2A', '3B'],
            side: 'left',
            do: [
                `Lay 2 legs A on the floor. Outside to outside: ${D} mm.`,
                'Glue 3 supports B with their top on lines 1, 2 and 3. Then screw.',
            ],
            help: [
                'The ends of B stay 5 mm inside the legs, at the front and at the back.',
                'Measure both diagonals before the glue dries. The same length means it is straight.',
            ],
            scene: {
                show: [...leftLegs, 'cleat-1-left', 'cleat-2-left', 'cleat-3-left'],
                offsets: Object.fromEntries([1, 2, 3].map((i) => [`cleat-${i}-left`, [45, 0, 0]])),
                dir: [1, 0.3, -0.45],
                up: [0, 0, -1],
                screws: ['A'],
                ...pull,
                marks: [
                    ['leg-left-front', 0.6],
                    ['leg-left-rear', 0.6],
                    ['cleat-1-left'],
                    ['cleat-2-left'],
                    ['cleat-3-left'],
                ],
                highlight: ['cleat-1-left', 'cleat-2-left', 'cleat-3-left'],
            },
        },
        {
            title: 'Make the right frame',
            tools: 'Glue, clamps, square',
            joints: ['A'],
            parts: ['2A', '3B'],
            side: 'right',
            do: [
                'The same as step 5, but as a mirror image.',
                'The leg A with the notch goes at the back. The notch points to the back too.',
                'Let the glue of both frames dry.',
            ],
            help: ['Lay both frames next to each other. All lines must meet.'],
            scene: {
                show: frame.filter((id) => id.includes('right')),
                offsets: Object.fromEntries(
                    [1, 2, 3].map((i) => [`cleat-${i}-right`, [-45, 0, 0]]),
                ),
                dir: [-1, 0.3, -0.45],
                up: [0, 0, -1],
                screws: ['A'],
                screwPart: 'right',
                ...pull,
                marks: [['cleat-1-right'], ['cleat-2-right'], ['cleat-3-right']],
                highlight: ['cleat-1-right', 'cleat-2-right', 'cleat-3-right'],
            },
        },
        {
            title: 'Add the shelves D and E',
            tools: 'Glue, clamps',
            joints: ['B'],
            parts: ['2D', '1E'],
            do: [
                'E goes at the top, the D with the slit in the middle, the whole D at the bottom.',
                'Slits at the back, on the right when you look from the front.',
                'Glue on the supports B, shelves on top. Screw from below.',
            ],
            help: [
                `Easiest with the frames lying on their back legs, ${W - 2 * L} mm apart.`,
                'The back edge of each shelf stays 5 mm inside the back legs. A 5 mm piece of wood under it helps.',
                `Stand it up. It may not rock, and must be ${W} mm wide at the top and at the bottom.`,
            ],
            scene: {
                show: [...frame, ...shelves],
                dir: [0.75, -0.4, -1],
                screws: ['B'],
                ...pull,
                marks: [['shelf-1'], ['shelf-2'], ['shelf-3']],
                highlight: shelves,
            },
        },
        {
            title: 'Add the rail F',
            tools: 'Glue, clamps, square',
            joints: ['C'],
            parts: ['1F'],
            do: [
                'Put F in front of the back legs A, right under the top supports B.',
                'Check that the legs are straight. Then screw.',
            ],
            help: [
                'F ends level with the outside of the legs.',
                'Never leave F out. It stops the console from leaning sideways.',
            ],
            scene: {
                show: [...frame, ...shelves, 'rail'],
                offsets: { rail: [0, 0, -30] },
                focusBox: [0, W, u[2] - 190, u[2] + 60, -20, D],
                dir: [0.55, -0.12, -1],
                screws: ['C'],
                ...pull,
                xray: ['leg-left-front', 'leg-right-front'],
                marks: [['rail']],
                highlight: ['rail'],
            },
        },
        {
            part: 'Top',
            title: 'Put C on both sides G',
            tools: 'Glue, clamp',
            joints: ['E'],
            parts: ['2C', '2G'],
            do: [
                'C is level with the top and the back of G.',
                'Make one left and one right, like a mirror.',
            ],
            help: ['G is thin. Be careful not to drill through it.'],
            scene: {
                show: ['panel-left', 'topcleat-left'],
                offsets: { 'topcleat-left': [40, 0, 0] },
                dir: [1, 0.3, -0.6],
                screws: ['E'],
                ...pull,
                marks: [['panel-left', 0.35], ['topcleat-left']],
                highlight: ['topcleat-left'],
            },
        },
        {
            title: 'Put the sides G in',
            tools: 'Glue, clamps',
            joints: ['D'],
            parts: ['2G'],
            do: [
                'Slide G down between the legs, onto shelf E.',
                'Screw from the inside into the legs A.',
            ],
            help: [
                'The top of G is level with the top of the legs.',
                'G stays 5 mm behind the front of the legs.',
            ],
            scene: {
                show: wood,
                offsets: Object.fromEntries(
                    [...panels, ...topCleats].map((id) => [id, [0, 70, 0]]),
                ),
                focusBox: [0, W, p.shelf3 - 90, legLen + 75, 0, D],
                dir: [0.45, 0.45, -1],
                screws: ['D'],
                ...pull,
                marks: [['panel-left'], ['panel-right']],
                highlight: [...panels, ...topCleats],
            },
        },
        {
            title: 'Put the top H on',
            tools: 'Glue, clamps',
            joints: ['F'],
            parts: ['1H'],
            do: ['Slits in H at the back.', 'Screw from below, so you see no screws on top.'],
            help: ['H is level with the outside of the legs all around.'],
            scene: {
                show: carcass,
                offsets: { top: [0, 60, 0] },
                focusBox: [0, W, p.shelf3 - 60, H + 65, 0, D],
                dir: [0.5, -0.32, -1],
                screws: ['F'],
                ...pull,
                marks: [['top']],
                highlight: ['top'],
            },
        },
        {
            part: 'Door',
            title: 'Sand and lacquer',
            tools: 'Sandpaper 180 and 240, brush, lacquer',
            do: ['Also do the door J, on all sides.', 'Let it dry completely.'],
            help: [
                'Use lacquer, not oil or wax. The wall strips may not stick to oil or wax.',
                'The same number of coats on both sides keeps the door flat.',
            ],
            scene: {
                show: [...carcass, 'door'],
                offsets: { door: [0, 0, -160] },
                dir: [0.7, 0.35, -1],
                marks: [['door']],
                highlight: [...carcass, 'door'],
            },
        },
        {
            title: 'Hang the door J',
            tools: 'Small screwdriver, books, hacksaw',
            joints: ['G'],
            parts: ['1J'],
            do: [
                `Saw the hinge to ${n(m.doorX[1] - m.doorX[0] - 12)} mm.`,
                'Lay J flat on books, level with shelf E. Leave a 1 mm gap.',
                'Hinge over the gap. Long screws in E, short screws in J.',
            ],
            help: [
                'The round part of the hinge points up. The finger notch points towards you.',
                'First use 3 screws per side and close the door slowly. Does it scrape? Move the screws. Then put in the rest.',
            ],
            scene: {
                show: [...carcass, ...doorParts],
                focusBox: [0, W, p.shelf3 - 40, H + 5, -160, D],
                dir: [0.4, 0.6, -1],
                door: 1,
                screws: ['G'],
                ...pull,
                marks: [
                    ['door', 0.4],
                    ['shelf-3', 0.5, 0.75],
                ],
                highlight: doorParts,
            },
        },
        {
            title: 'Add the two door arms',
            tools: 'Small screwdriver, someone to help',
            joints: ['H'],
            do: [
                'Hold the door level. First screw the arm to the door J.',
                'Pull the arm straight, then screw it to the side G.',
            ],
            help: [
                'Your arms may be a bit different from the picture. A level door with a straight arm is what counts.',
                'Close the door slowly. The arm must fold down and to the back, without touching the shelf.',
                'Drill at most 7 mm deep.',
            ],
            scene: {
                show: [...carcass, ...doorParts, ...stays],
                focusBox: [0, W, p.shelf3 - 40, H + 5, -180, D],
                dir: [0.55, 0.4, -1],
                door: 1,
                screws: ['H'],
                xray: ['top'],
                ...pull,
                highlight: stays,
            },
        },
        {
            title: 'Add the magnet',
            tools: 'Small screwdriver',
            joints: ['I'],
            do: [
                'Screw the magnet under the top H.',
                'Click the metal plate on it and close the door J. Screw the plate where it touches.',
            ],
            help: ['The magnet sits just right of the finger notch, 1 mm behind the closed door.'],
            scene: {
                show: [...carcass, ...doorParts, ...catches],
                focusBox: [W * 0.35, W, p.shelf3 + 20, H + 5, -150, D],
                dir: [0.4, 0.45, -1],
                door: 1,
                screws: ['I'],
                xray: ['top'],
                ...pull,
                highlight: catches,
            },
        },
        {
            part: 'Place it',
            title: 'Stick a felt pad under each leg',
            tools: 'Dry cloth',
            do: [
                'Lay the console on its back. Wipe the bottom of the legs clean.',
                'Stick 1 pad under each leg A.',
            ],
            help: [
                'All 4 pads must be about 3 mm thick. The notch for the sockets counts on that.',
                'Do this before the console is on the wall.',
            ],
            scene: {
                show: [...carcass, ...doorParts, ...pads],
                offsets: Object.fromEntries(pads.map((id) => [id, [0, -25, 0]])),
                focusBox: [0, W, -40, p.shelf1 + 40, 0, D],
                dir: [0.5, -0.55, -1],
                highlight: pads,
            },
        },
        {
            title: 'Fix the power strip',
            tools: 'Hook-and-loop tape, scissors',
            do: [
                'Cut 2 pieces of 10 cm. Press the hook and the loop side together.',
                'Stick them under the power strip. Then press it on shelf E.',
            ],
            help: [
                'Hook-and-loop tape is what most people call Velcro. You can pull the power strip off again.',
                'Do not cover the label or any air holes.',
            ],
            scene: {
                show: [...carcass, ...tapes, 'strip', 'switch'],
                offsets: {
                    strip: [0, 60, 0],
                    switch: [0, 60, 0],
                    'tape-1': [0, 25, 0],
                    'tape-2': [0, 25, 0],
                },
                focusBox: [0, W, p.shelf3 - 40, H + 5, 0, D],
                dir: [-0.4, 0.3, 1],
                highlight: [...tapes, 'strip', 'switch'],
            },
        },
        {
            title: 'Put the cables in',
            tools: 'Someone to help',
            do: [
                'Press the cables into the slits from behind.',
                'Stick 2 clips on top, behind the phones. Click the thin cables in.',
                'Someone holds the console. It tips over easily.',
            ],
            help: [
                'The thick power cable goes down behind the rail F, through the slits in E and the middle D, to the sockets above the bottom shelf.',
                'Only the thin phone cables go up through the top.',
                'Never cut, screw or open the power strip.',
            ],
            scene: {
                show: [...furniture.filter((id) => !wallStrips.includes(id)), ...charging],
                dir: [-0.5, 0.25, 1],
                highlight: charging,
            },
        },
        {
            title: 'Stick 4 pairs of strips on the back',
            tools: 'Cloth, rubbing alcohol',
            do: [
                'Clean the legs and the black panel. Let them dry.',
                'Two pairs on each back leg A, as high as possible.',
            ],
            help: [
                'Click two strips together first. That is one pair.',
                'They need a smooth surface. Try one pair on the black panel first.',
            ],
            scene: {
                show: furniture,
                focusBox: [0, W, p.shelf3 - 40, H + 5, 0, D + 40],
                dir: [-0.5, 0.25, 1],
                highlight: wallStrips,
            },
        },
        {
            title: 'Press it against the black panel',
            tools: 'Spirit level',
            do: [
                'Peel off the last paper. Put the notch over the sockets.',
                'Press both back legs hard against the panel.',
                'Wait as long as the package says. Then put the plug in the left socket.',
            ],
            help: ['Use only the left socket. The leg covers the right one.'],
            scene: {
                show: [...furniture, ...onWall, 'cable-mains'],
                dir: [0.65, 0.3, -1],
                arrows: [30, W - 30].map((x) => ({
                    from: [x, legLen - 70, -190],
                    to: [x, legLen - 70, -8],
                })),
                highlight: onWall,
            },
        },
        {
            title: 'Test it',
            tools: 'Bottles of water',
            do: [
                'Someone holds the console. Put 10 kg on each shelf for a day.',
                'Charge 2 phones for an hour with the door closed. Warm is fine, too hot to touch is not.',
            ],
            help: [
                'Look for cracks, gaps and bending.',
                'Open and close the door ten times. No cable may get caught.',
                'Check every month that the wall strips still hold.',
            ],
            scene: {
                show: furniture,
                dir: [0.65, 0.3, -1],
                arrows: [p.shelf1, p.shelf2].map((y) => ({
                    from: [W / 2, y + 170, D / 2],
                    to: [W / 2, y + 8, D / 2],
                })),
                highlight: ['shelf-1', 'shelf-2', 'shelf-3'],
            },
        },
    ];
    for (const s of steps)
        s.screws = m.screws.filter(
            (q) => s.joints?.includes(q.joint) && (!s.side || q.from.includes(s.side)),
        );

    const issues = [
        [
            'Support length',
            '98 mm',
            `Shorter than the ${D - 2 * L} mm gap between the legs, so it touches neither leg.`,
            `${D - 10} mm. It crosses both legs.`,
        ],
        [
            'Shelf depth',
            '98 mm',
            'The shelf sits between the left and the right legs, so front and rear legs do not limit its depth. At 98 mm it leaves 26 mm open at the front and back, and the door has nothing to hinge on.',
            `${D - 10} mm for the two lower shelves, which can still be 98 mm, see Change sizes. The top shelf E is ${D - 13 - P} mm deep, because the open door lies in front of it.`,
        ],
        [
            'Sides G',
            '100 × 182 mm',
            'Exactly as long as the gap between the legs, so without room to fit. It could only be fixed through its thin plywood edges.',
            `${D - 10} × ${m.clear} mm, on the inside of the legs. It is screwed flat to both and makes the frame much stiffer.`,
        ],
        [
            'Door width',
            '396 mm',
            'The sides G now stand inside the legs, which narrows the opening.',
            `${n(m.doorX[1] - m.doorX[0])} mm, 2 mm free on each side.`,
        ],
        [
            'Fixing the top',
            'Not described',
            'Screws from above would show and would only hold in the end grain of the legs.',
            'Two extra supports C under the top. So 8 supports in total: 6 for the shelves, 2 for the top.',
        ],
        [
            'Sideways strength',
            'Not described',
            'With an open back, nothing stops the console from leaning left or right.',
            `One rail F of ${W} × 60 × ${T} mm behind and under the top shelf E. The compartment itself stays open.`,
        ],
        [
            'Knob',
            'Knob in the image',
            `The door is 5 mm behind the front, so a knob makes the console deeper than ${D} mm.`,
            'A finger notch in the top edge of the door. It also lets warm air out.',
        ],
        [
            'Door in the image',
            'Wider than the opening',
            'The drawn door covers the left leg but not the right one. Both cannot be true.',
            'The door sits between the legs.',
        ],
        [
            'Back in the image',
            'Slats behind the compartment',
            'You asked for an open back.',
            'No slats. The rail F is below the compartment.',
        ],
        [
            'The 20 cm in the image',
            '20 cm compartment',
            'That size includes the tabletop H.',
            `${m.clear} mm free inside plus ${T} mm of top.`,
        ],
        [
            'Fixing to the wall',
            'No screws in the wall',
            'The console tips easily, and picture strips are not made to stop that.',
            'Two pairs of strips on the back of each rear leg, with a warning under Checks.',
        ],
        [
            'Phone stands and NFC tile',
            'Shown, and in your first list',
            'You asked to leave them out.',
            'Not in the model. The two small cable slits in the back edge stay.',
        ],
        [
            'Key tray in the image',
            'Shown, not in the list',
            'It is a loose item.',
            'Left out. There is room for it on top.',
        ],
    ];

    const confirm = [
        [
            'Real wood thickness',
            `Shops often sell 27 × 27 mm instead of ${L} × ${L}, and 18 mm plywood can be 17.5 mm. Measure first, then fill it in under Change sizes.`,
        ],
        [
            'Your folding stays',
            `The model uses two arms of ${n(m.stay.link)} mm. Buy the stays before you drill. They must be about ${n(m.stay.link * 2)} mm long when straight and lie flat when folded.`,
        ],
        [
            'Your power strip',
            'There is room for 260 × 55 × 40 mm. Longer strips can hit the stays.',
        ],
        [
            'Your mains cable',
            'The slits are 10 mm wide and take a cable of up to 8 mm thick. Measure yours. For a thicker one, drill 2 mm wider than the cable.',
        ],
        [
            'Your chargers',
            `Up to ${n(m.clear - 40 - 40 - 3)} mm tall, measured from the top of the strip.`,
        ],
        [
            'Your black panel',
            'Strips need a smooth, clean surface. Yours looks lightly textured in the photo, so try one pair first.',
        ],
        [
            'Your sockets',
            `The model uses your sizes: ${m.sockets.from} to ${m.sockets.to} mm above the floor, ${m.sockets.width} mm wide, ${m.sockets.thick} mm thick, level with the right side. Hold the leg against them, with a felt pad under it, before you saw the notch.`,
        ],
        [
            'Strength',
            'Nothing here is certified. Do the 10 kg test per shelf in the last step, and check the side-to-side movement by hand after step 8 and step 11.',
        ],
        [
            'Children',
            'If a child can reach the console, do not rely on picture strips. Use screwed brackets, or ask for a stick-on furniture strap that passed ASTM F3096.',
        ],
        [
            'Heat',
            'Not calculated. Do the charging test in the last step, and leave the open back free.',
        ],
    ];

    const tools = [
        ['Drill', 'bits of 1.5, 2, 2.5, 4, 4.5 and 10 mm, and a countersink'],
        ['Screwdriver', 'or a bit for the drill'],
        ['Fine saw', ''],
        ['Jigsaw', 'for the notch in the door'],
        ['Chisel', '20 mm or wider, for the notch in the leg'],
        ['Hacksaw and file', 'for the hinge'],
        ['Square, tape measure, pencil', ''],
        ['Spirit level', ''],
        ['6 clamps', '4 that open to 200 mm, 2 to 500 mm'],
        ['Sandpaper', '120, 180 and 240'],
        ['Rubbing alcohol and a cloth', ''],
        ['Spacers', '5 mm wood and a 1 mm card'],
        ['Safety glasses and dust mask', ''],
    ];

    return { cleats, joints, steps, issues, confirm, tools, sets: { furniture, loose } };
}
