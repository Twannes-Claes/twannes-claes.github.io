import { LETTER, PILOT } from './guide.js';
import { bounds, stayElbow, stayEnds, swing } from './model.js';

const FILL = {
    leg: '#d9b98f',
    cleat: '#f0a35e',
    shelf: '#c9d9e6',
    top: '#e6d3b3',
    panel: '#cfdcc4',
    door: '#e3cfe0',
    rail: '#e8d58f',
    metal: '#9aa3ab',
};

const n = (v) => Math.round(v * 10) / 10;
const line = (a, b, c, d, cls = 'dim') =>
    `<line class="${cls}" x1="${a}" y1="${b}" x2="${c}" y2="${d}"/>`;
const text = (x, y, s, anchor = 'middle', extra = '') =>
    `<text x="${x}" y="${y}" text-anchor="${anchor}" ${extra}>${s}</text>`;

/** One dimension line with end ticks. `ref` is where the measured edge is, so a thin line can lead to it. */
function hDim(a, b, y, ref, label, before = false) {
    const w = Math.abs(b - a);
    const inside = w > String(label).length * 9.5 + 6;
    return (
        line(a, ref, a, y, 'ext') +
        line(b, ref, b, y, 'ext') +
        line(a, y, b, y) +
        line(a - 4, y + 4, a + 4, y - 4) +
        line(b - 4, y + 4, b + 4, y - 4) +
        text(
            inside ? (a + b) / 2 : before ? Math.min(a, b) - 6 : Math.max(a, b) + 6,
            inside ? y - 5 : y + 4,
            label,
            inside ? 'middle' : before ? 'end' : 'start',
        )
    );
}

function vDim(a, b, x, ref, label) {
    const h = Math.abs(b - a);
    const mid = (a + b) / 2;
    return (
        line(ref, a, x, a, 'ext') +
        line(ref, b, x, b, 'ext') +
        line(x, a, x, b) +
        line(x - 4, a + 4, x + 4, a - 4) +
        line(x - 4, b + 4, x + 4, b - 4) +
        (h > 36
            ? text(x - 5, mid, label, 'middle', `transform="rotate(-90 ${x - 5} ${mid})"`)
            : text(x + 7, mid + 4, label, 'start'))
    );
}

const svg = (x, y, w, h, body, label) =>
    `<svg viewBox="${x} ${y} ${w} ${h}" role="img" aria-label="${label}" style="max-width:${Math.round(w * 1.25)}px">${body}</svg>`;

const VIEWS = {
    front: { u: (x) => x, a: 'x', b: 'y', depth: (b) => -b.f[0] },
    rear: { u: (x, W) => W - x, a: 'x', b: 'y', depth: (b) => b.f[1] },
    side: { u: (f) => f, a: 'f', b: 'y', depth: (b) => b.x[1] },
    top: { u: (x) => x, a: 'x', b: 'f', depth: (b) => b.y[1] },
};

/** The parts that get their letter in a drawing, and how far up it stands on them. */
const LETTERED = {
    front: [
        ['leg-left-front', 0.35],
        ['leg-right-front', 0.35],
        ['shelf-1'],
        ['shelf-2'],
        ['shelf-3'],
        ['rail'],
        ['top'],
        ['door', 0.65],
        ['cleat-1-left'],
        ['cleat-2-left'],
        ['cleat-3-left'],
    ],
    rear: [
        ['leg-left-rear', 0.35],
        ['leg-right-rear', 0.35],
        ['shelf-1'],
        ['shelf-2'],
        ['shelf-3'],
        ['rail'],
        ['top'],
        ['topcleat-left'],
        ['topcleat-right'],
    ],
    side: [
        ['leg-right-front', 0.55],
        ['leg-right-rear', 0.55],
        ['panel-right'],
        ['cleat-1-right'],
        ['cleat-2-right'],
        ['cleat-3-right'],
        ['top'],
    ],
    section: [
        ['panel-left', 0.3],
        ['topcleat-left'],
        ['shelf-3'],
        ['cleat-3-left'],
        ['rail'],
        ['top'],
    ],
    top: [['top']],
};
const lettered = (m, name) =>
    LETTERED[name]
        .map(([id, up = 0.5]) => {
            const view = VIEWS[name] ?? VIEWS.side;
            const q = m.parts.find((r) => r.id === id);
            const b = bounds(q);
            const at = (k, t) => b[k][0] + (b[k][1] - b[k][0]) * t;
            const y = name === 'top' ? m.p.depth - at('f', up) : m.p.height - at('y', up);
            return text(
                view.u(at(view.a, 0.5), m.p.width),
                y + 5,
                LETTER[q.cut][0],
                'middle',
                'font-weight="700"',
            );
        })
        .join('');

function project(m, name, filter = () => true) {
    const view = VIEWS[name];
    const third = { front: 'f', rear: 'f', side: 'x', top: 'y' }[name];
    const v = (k) => (name === 'top' ? m.p.depth - k : m.p.height - k);
    return m.parts
        .filter((q) => q.solids.length && !q.loose && !q.demo && filter(q))
        .sort((a, b) => view.depth(bounds(a)) - view.depth(bounds(b)))
        .map((q) => {
            const b = bounds(q);
            const single = q.solids.length === 1 && q.solids[0].axis === third;
            const pts = single
                ? // Seen from the side, a leg is drawn by height first.
                  q.solids[0].poly.map((c) => (third === 'x' ? [c[1], c[0]] : c))
                : [
                      [b[view.a][0], b[view.b][0]],
                      [b[view.a][1], b[view.b][0]],
                      [b[view.a][1], b[view.b][1]],
                      [b[view.a][0], b[view.b][1]],
                  ];
            return `<polygon fill="${FILL[q.type]}" points="${pts.map(([a, c]) => `${n(view.u(a, m.p.width))},${n(v(c))}`).join(' ')}"><title>${q.name}</title></polygon>`;
        })
        .join('');
}

export function orthographic(m) {
    const { p } = m;
    const { width: W, depth: D, height: H, leg: L, ply: T, cleat: C } = p;
    const Y = (y) => H - y;
    const s = m.levels.map((l) => l.top);
    const railTop = s[2] - T - C;
    const heights = (x, ref) =>
        vDim(Y(0), Y(H), x - 120, ref, H) +
        s.map((v, i) => vDim(Y(0), Y(v), x - 30 * i, ref, v)).join('');

    const front =
        project(m, 'front') +
        lettered(m, 'front') +
        heights(-25, 0) +
        hDim(0, W, H + 100, H, W) +
        hDim(0, L, H + 30, H, L, true) +
        hDim(L, W - L, H + 30, H, W - 2 * L) +
        hDim(L + 1, W - L - 1, Y(s[0]) + 50, Y(s[0] - T), `D ${W - 2 * L - 2}`) +
        hDim(
            m.doorX[0],
            m.doorX[1],
            Y(s[2]) - 60,
            Y(s[2]) - 60,
            `J ${n(m.doorX[1] - m.doorX[0])}`,
        ) +
        vDim(Y(m.doorY[0]), Y(m.doorY[1]), W + 35, m.doorX[1], `J ${n(m.doorY[1] - m.doorY[0])}`) +
        vDim(Y(m.legTop), Y(H), W + 35, W, T) +
        vDim(Y(s[2] - T), Y(s[2]), W + 80, W - L, T) +
        vDim(Y(0), Y(m.legTop), W + 125, W, `A ${m.legTop}`) +
        vDim(Y(s[1] - T - C), Y(s[1] - T), W + 35, W - L, `B ${C}`);

    const rear =
        project(m, 'rear') +
        lettered(m, 'rear') +
        vDim(Y(railTop - 60), Y(railTop), -25, 0, 'F 60') +
        vDim(Y(0), Y(railTop - 60), -25, 0, n(railTop - 60)) +
        vDim(Y(s[2]), Y(m.legTop), -25, L + p.panel, m.clear) +
        vDim(Y(0), Y(H), -75, 0, H) +
        hDim(0, W, H + 60, H, W) +
        hDim(
            L + p.panel,
            W - L - p.panel,
            Y(s[2]) - 40,
            Y(s[2]) - 40,
            `open ${W - 2 * (L + p.panel)}`,
        ) +
        vDim(Y(m.legTop - 4), Y(m.legTop - 192), W + 35, W, `strips ${188}`) +
        vDim(Y(m.legTop - 192), Y(0), W + 35, W, n(m.legTop - 192));

    const side =
        project(m, 'side') +
        lettered(m, 'side') +
        heights(-25, 0) +
        hDim(0, D, H + 65, H, D) +
        hDim(0, L, H + 28, H, L, true) +
        hDim(L, D - L, H + 28, H, D - 2 * L) +
        hDim(5, D - 5, Y(s[0] - T - C) + 35, Y(s[0] - T - C), `B ${D - 10}`) +
        vDim(Y(railTop - 60), Y(railTop), D + 30, D, 60);

    // Cut through the middle, looking at the left half, which shows what the legs hide.
    const cut = m.parts
        .filter((q) => q.solids.length && !q.loose && !/right/.test(q.id))
        .map((q) => q.id);
    const doorPts = [
        [m.doorY[0], 5],
        [m.doorY[1], 5],
        [m.doorY[1], m.back],
        [m.doorY[0], m.back],
    ]
        .map(([y, f]) => swing(m.axis, y, f, 90))
        .map((q) => `${n(q.f)},${n(Y(q.y))}`)
        .join(' ');
    const arm = (deg) => {
        const { a, b } = stayEnds(m.stay, deg);
        const e = stayElbow(m.stay, deg);
        return `<polyline class="arm${deg ? ' ghost' : ''}" points="${[a, e, b].map((q) => `${n(q.f)},${n(Y(q.y))}`).join(' ')}"/>${[a, e, b].map((q) => `<circle class="pin" cx="${n(q.f)}" cy="${n(Y(q.y))}" r="3"/>`).join('')}`;
    };
    const { pivot, doorPivot } = m.stay;
    const section =
        project(m, 'side', (q) => cut.includes(q.id) && q.id !== 'leg-left-front') +
        lettered(m, 'section') +
        `<polygon class="ghost" points="${doorPts}"/>` +
        arm(0) +
        arm(90) +
        hDim(5, pivot.f, Y(H) - 20, Y(pivot.y), `${n(pivot.f - 5)} to pivot`) +
        vDim(Y(s[2]), Y(pivot.y), D + 30, pivot.f, n(pivot.y - s[2])) +
        vDim(Y(s[2]), Y(m.legTop), D + 65, D, `clear ${m.clear}`) +
        vDim(Y(m.doorY[0]), Y(doorPivot.y), -25, doorPivot.f, n(doorPivot.y - m.doorY[0])) +
        hDim(
            swing(m.axis, m.doorY[1], 5, 90).f,
            0,
            Y(s[2]) + 60,
            Y(s[2]),
            `open door ${n(-swing(m.axis, m.doorY[1], 5, 90).f)}`,
        );

    const topView =
        project(m, 'top', (q) => q.id === 'top') +
        lettered(m, 'top') +
        hDim(0, W, D + 60, D, W) +
        vDim(0, D, -30, 0, D) +
        m.outlets.map((x, i) => hDim(0, x, -25 - i * 28, 0, x)).join('') +
        text(W / 2, D + 22, 'front edge');

    return [
        ['Front', svg(-195, -30, W + 390, H + 150, front, 'Front view with sizes')],
        ['Right side', svg(-195, -30, D + 290, H + 120, side, 'Right side view with sizes')],
        [
            'Rear, without a back panel',
            svg(-120, -30, W + 230, H + 110, rear, 'Rear view with sizes'),
        ],
        [
            'Top, with the cable slits',
            svg(-60, -75, W + 120, D + 150, topView, 'Top view with sizes'),
        ],
        [
            'Section through the compartment, open door dashed',
            svg(-205, -45, D + 320, H - s[2] + 150, section, 'Section with hinge and folding stay'),
        ],
    ];
}

/** The boards with cut-outs, seen from above, or from the front for the door. */
export function cutouts(m) {
    return [
        ['top', 'Tabletop H, from above, back edge at the top'],
        ['shelf-3', 'Top shelf E, from above, back edge at the top'],
        [
            'shelf-2',
            'Middle shelf D, from above, back edge at the top. The bottom shelf D is the same, without the slit',
        ],
        ['door', 'Door J, from the front'],
    ].map(([id, title]) => {
        const q = m.parts.find((r) => r.id === id);
        const b = bounds(q);
        const [x0] = b.x;
        const k = id === 'door' ? 'y' : 'f';
        const w = b.x[1] - x0;
        const h = b[k][1] - b[k][0];
        const { poly } = q.solids[0];
        const pts = poly.map(([a, c]) => [n(a - x0), n(b[k][1] - c)]);
        const cuts = q.cuts.map(([c, wide, deep]) => [n(c - x0), wide, deep]);
        const body =
            `<polygon fill="${FILL[q.type]}" points="${pts.map((c) => c.join()).join(' ')}"/>` +
            hDim(0, w, h + 35, h, n(w)) +
            vDim(0, h, -25, 0, n(h)) +
            cuts
                .map(
                    ([c, wide, deep], i) =>
                        hDim(0, c, -20 - i * 26, 0, c) +
                        text(
                            c,
                            deep + 18 + i * 20,
                            wide === deep ? `slit ${wide} × ${deep}` : `${wide} wide, ${deep} deep`,
                        ),
                )
                .join('');
        return [title, svg(-55, -75, w + 110, h + 125, body, title)];
    });
}

/** Hole patterns, read from the same screws the 3D model shows. */
const DRILLED = [
    ['leg-left-front', 'Front leg A, 2 pieces (right one mirrored)'],
    ['leg-left-rear', 'Rear leg A, 2 pieces (right one mirrored)'],
    ['cleat-2-left', 'Support B, 6 pieces'],
    ['topcleat-left', 'Support C, 2 pieces (one mirrored)'],
    ['shelf-1', 'Bottom and middle shelf D'],
    ['shelf-3', 'Top shelf E'],
    ['panel-left', 'Side G, 2 pieces (one mirrored)'],
    ['rail', 'Rail F'],
    ['top', 'Tabletop H'],
];

/** With `wide`, only the holes under the screw heads. The manual drills the others through those. */
export function drilling(m, wanted = DRILLED, wide = false) {
    const out = [];
    for (const [id, title] of wanted) {
        const q = m.parts.find((r) => r.id === id);
        const b = bounds(q);
        const names = {
            x: 'the left edge',
            y: q.type === 'leg' ? 'the floor end' : 'the bottom edge',
            f: 'the front edge',
        };
        for (const [i, k] of ['x', 'y', 'f'].entries()) {
            const holes = m.screws
                .filter(
                    (s) =>
                        s.dir[i] &&
                        (s.from === id || (!wide && s.into === id)) &&
                        !/hinge|stay|catch/.test(s.from),
                )
                .map((s) => ({
                    s,
                    own: s.from === id,
                    at: { x: s.head[0], y: s.head[1], f: s.head[2] },
                }));
            if (!holes.length) continue;
            const [u, v] = ['x', 'y', 'f']
                .filter((a) => a !== k)
                .sort((a, c) => b[c][1] - b[c][0] - (b[a][1] - b[a][0]));
            const lu = b[u][1] - b[u][0];
            const lv = b[v][1] - b[v][0];
            const z = Math.min((wide ? 400 : 800) / lu, 4);
            // The bottom of a part is also the bottom of its drawing.
            const down = (c) => (v === 'y' ? lv - c : c) * z;
            const uniq = (a) =>
                [...new Set(holes.map((h) => n(h.at[a] - b[a][0])))].sort((c, d) => c - d);
            // Labels alternate between rows, because holes near each other would write over each other.
            const last = [-99, -99, -99];
            const us = uniq(u)
                .map((c) => {
                    const row = Math.max(
                        0,
                        last.findIndex((e) => c * z - e > 46),
                    );
                    last[row] = c * z;
                    const y = lv * z + 22 + row * 17;
                    return line(c * z, 0, c * z, y - 11, 'ext') + text(c * z, y, c);
                })
                .join('');
            let lastV = -99;
            const vs = uniq(v)
                .sort((c, d) => down(c) - down(d))
                .map((c) => {
                    const y = Math.max(down(c), lastV + 16);
                    lastV = y;
                    return (
                        line(0, down(c), lu * z + 6, down(c), 'ext') +
                        text(lu * z + 10, y + 4, c, 'start')
                    );
                })
                .join('');
            const dots = holes
                .map(
                    (h) =>
                        `<circle class="${h.own ? 'through' : 'pilot'}" cx="${n((h.at[u] - b[u][0]) * z)}" cy="${n(down(h.at[v] - b[v][0]))}" r="${h.own ? 5 : 3}"/>`,
                )
                .join('');
            const kinds = [
                ...new Set(
                    holes.map((h) => {
                        const thick = b[k][1] - b[k][0];
                        if (h.own)
                            return `<b class="k-through"></b>${h.s.d + 0.5} mm, all the way through, countersunk`;
                        const from = bounds(m.parts.find((r) => r.id === h.s.from));
                        return `<b class="k-pilot"></b>${PILOT[h.s.d]} mm, ${Math.min(thick - 2, h.s.len - (from[k][1] - from[k][0]))} mm deep`;
                    }),
                ),
            ];
            const face = {
                x: q.type === 'leg' || q.type === 'panel' ? 'inside face' : 'side',
                y: 'underside',
                f: 'front face',
            }[k];
            out.push({
                title: `${title}: ${face}`,
                note: `Numbers below: mm from ${names[u]}. Numbers on the right: mm from ${names[v]}, which is the ${v === 'y' ? 'lower' : 'upper'} edge in the drawing.`,
                from: [names[u], names[v]],
                kinds,
                svg: svg(
                    -12,
                    -12,
                    lu * z + 70,
                    lv * z + 80,
                    `<rect fill="${FILL[q.type]}" width="${lu * z}" height="${lv * z}"/>${us}${vs}${dots}`,
                    title,
                ),
            });
        }
    }
    return out;
}
