import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

import { cutouts, drilling, orthographic } from './drawings.js';
import { guide, LETTER, PILOT } from './guide.js';
import {
    bounds,
    build,
    checks,
    defaults,
    paramInfo,
    sizeOf,
    stayElbow,
    stayEnds,
} from './model.js';

const $ = (s) => document.querySelector(s);
const n = (v) => Math.round(v * 10) / 10;

const WOOD = {
    leg: 0xc69c6d,
    cleat: 0xb98a58,
    shelf: 0xd2ab7c,
    top: 0xd2ab7c,
    panel: 0xcca577,
    door: 0xd8b387,
    rail: 0xc69c6d,
};
const CODED = {
    leg: 0x9a6b43,
    cleat: 0xf07f1b,
    shelf: 0x5b9bd0,
    top: 0xe0c48c,
    panel: 0x7fae6b,
    door: 0xb584b5,
    rail: 0xd9b52f,
};
/** Radius of the letters on the model. The parts that a step is about get a bigger one. */
const LETTER_SIZE = 11;
/** The manual shows new parts in colour and everything that is already there in white. */
const MANUAL = { old: 0xffffff, wood: 0xf2b366, metal: 0x4a90c8 };
const PLAIN = {
    metal: 0x8a9299,
    device: 0xe9e7e2,
    red: 0xc0392b,
    cable: 0x3c4148,
    demo: 0xd43a2f,
};
const GROUPS = {
    leg: 'Legs',
    cleat: 'Supports',
    shelf: 'Shelves',
    rail: 'Rail',
    panel: 'Sides',
    top: 'Tabletop',
    door: 'Door',
    metal: 'Hardware',
    loose: 'Charging items, loose',
};

let params = { ...defaults };
let model;
let words;
let objects = new Map();
let screwObjects = [];

/** What is on screen. Guide pictures are the same scene drawn with another state. */
const blank = {
    show: null,
    hide: [],
    explode: 0,
    offsets: {},
    door: 0,
    colour: false,
    xray: [],
    screws: [],
    screwPart: '',
    pull: 0,
    arrows: null,
    labels: [],
    dims: [],
    highlight: [],
    marks: [],
    /** 'all' puts a letter on every wooden part, 'each' on one part of every kind. */
    letters: '',
    manual: false,
    dir: [0.62, 0.35, -1],
    focusBox: null,
};
let live = { ...blank };
let selected = null;
let openScene = null;

const canvas = $('#gl');
const overlay = $('#overlay');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setClearColor(0xf3f5f4);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(26, 1, 30, 20000);
const controls = new OrbitControls(camera, canvas);
const world = new THREE.Group();
scene.add(world, camera, new THREE.HemisphereLight(0xffffff, 0xb9b2a6, 2.1));
// Tied to the camera, because many joints are looked at from below.
const lamp = new THREE.DirectionalLight(0xffffff, 1.7);
lamp.position.set(-400, 700, 600);
camera.add(lamp, lamp.target);
lamp.target.position.set(0, 0, -800);

const grain = (() => {
    const c = Object.assign(document.createElement('canvas'), { width: 256, height: 512 });
    const g = c.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, 256, 512);
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 150; i++) {
        const x = rnd() * 256;
        g.strokeStyle = `rgba(95,55,20,${0.04 + rnd() * 0.13})`;
        g.lineWidth = 0.5 + rnd() * 2;
        g.beginPath();
        g.moveTo(x, 0);
        g.bezierCurveTo(x + rnd() * 10 - 5, 170, x + rnd() * 10 - 5, 340, x, 512);
        g.stroke();
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
})();

const v3 = ([x, y, f]) => new THREE.Vector3(x, y, -f);

/** Maps the texture by position, so the grain runs along the board whatever way it was extruded. */
function woodUv(geometry, along) {
    const { position, normal } = geometry.attributes;
    const uv = new Float32Array(position.count * 2);
    const axis = { x: 0, y: 1, f: 2 }[along ?? 'y'];
    for (let i = 0; i < position.count; i++) {
        const at = [position.getX(i), position.getY(i), position.getZ(i)];
        const nn = [normal.getX(i), normal.getY(i), normal.getZ(i)].map(Math.abs);
        const face = nn.indexOf(Math.max(...nn));
        const rest = [0, 1, 2].filter((k) => k !== face);
        const v = rest.includes(axis) ? axis : rest[1];
        uv[i * 2] = at[rest.find((k) => k !== v)] / 110;
        uv[i * 2 + 1] = at[v] / 420;
    }
    geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

function solidGeometry(s) {
    const points = {
        y: ([x, f]) => [-f, x],
        f: ([x, y]) => [x, y],
        x: ([y, f]) => [y, -f],
    }[s.axis];
    const shape = new THREE.Shape(s.poly.map((q) => new THREE.Vector2(...points(q))));
    const g = new THREE.ExtrudeGeometry(shape, { depth: s.to - s.from, bevelEnabled: false });
    const [ex, ey, ez] = [
        new THREE.Vector3(1, 0, 0),
        new THREE.Vector3(0, 1, 0),
        new THREE.Vector3(0, 0, 1),
    ];
    const basis = { y: [ez, ex, ey], f: [ex, ey, ez], x: [ey, ez, ex] }[s.axis];
    g.applyMatrix4(new THREE.Matrix4().makeBasis(...basis));
    const start = s.axis === 'f' ? -s.to : s.from;
    g.translate(s.axis === 'x' ? start : 0, s.axis === 'y' ? start : 0, s.axis === 'f' ? start : 0);
    return g;
}

const edgeMaterial = new THREE.LineBasicMaterial({
    color: 0x3d2a17,
    transparent: true,
    opacity: 0.75,
});

function makePart(part) {
    const group = new THREE.Group();
    const wood = part.type in WOOD;
    const material = new THREE.MeshStandardMaterial({
        color: WOOD[part.type] ?? PLAIN[part.type],
        roughness: part.type === 'metal' ? 0.4 : 0.8,
        metalness: part.type === 'metal' ? 0.35 : 0,
        map: wood ? grain : null,
        // Keeps the drawn edges and the screw heads clear of the face they lie in.
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1,
    });
    const geometries = part.solids.map(solidGeometry);
    if (part.link) geometries.push(new THREE.BoxGeometry(2, 8, model.stay.link + 8));
    if (part.tube)
        geometries.push(
            new THREE.TubeGeometry(
                new THREE.CatmullRomCurve3(part.tube.points.map(v3), false, 'centripetal'),
                90,
                part.tube.r,
                8,
            ),
        );
    for (const g of geometries) {
        if (wood) woodUv(g, part.grain);
        const mesh = new THREE.Mesh(g, material);
        mesh.userData.id = part.id;
        group.add(mesh);
        if (!part.tube)
            group.add(new THREE.LineSegments(new THREE.EdgesGeometry(g, 30), edgeMaterial));
    }
    world.add(group);
    objects.set(part.id, { part, group, material });
}

const screwMaterial = new THREE.MeshStandardMaterial({
    color: 0x4b5157,
    metalness: 0.4,
    roughness: 0.35,
});

function makeScrew(s) {
    const group = new THREE.Group();
    const inner = new THREE.Group();
    const shaft = new THREE.Mesh(
        new THREE.CylinderGeometry(s.d * 0.42, s.d * 0.32, s.len - s.d, 12),
        screwMaterial,
    );
    shaft.position.y = -s.len / 2;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(s.d * 0.32, s.d, 12), screwMaterial);
    tip.rotation.x = Math.PI;
    tip.position.y = -s.len + s.d / 2;
    const head = new THREE.Mesh(
        new THREE.CylinderGeometry(s.d, s.d * 0.42, s.d * 0.6, 16),
        screwMaterial,
    );
    // A hair above the wood: exactly level with it, the two would flicker.
    head.position.y = 0.2 - s.d * 0.3;
    inner.add(shaft, tip, head);
    for (let y = s.d; y < s.len - s.d; y += 1.8) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(s.d * 0.4, 0.28, 5, 12), screwMaterial);
        ring.rotation.x = Math.PI / 2 + 0.15;
        ring.position.y = -y;
        inner.add(ring);
    }
    inner.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), v3(s.dir).normalize());
    inner.position.copy(v3(s.head));
    group.add(inner);
    world.add(group);
    screwObjects.push({ s, group });
}

function rebuild() {
    model = build(params);
    const report = checks(model);
    const { leg: L, cleat: C, ply: T, shelf2, depth: D } = params;
    const y = shelf2 - T;
    model.parts.push({
        id: 'demo',
        name: 'The 98 mm support',
        type: 'demo',
        demo: true,
        explode: [0, 0, 0],
        solids: [
            {
                axis: 'y',
                from: y - C,
                to: y,
                poly: [
                    [L, D / 2 - 49],
                    [L + C, D / 2 - 49],
                    [L + C, D / 2 + 49],
                    [L, D / 2 + 49],
                ],
            },
        ],
    });
    words = guide(model);
    world.traverse((o) => o.geometry?.dispose());
    world.clear();
    objects = new Map();
    screwObjects = [];
    model.parts.forEach(makePart);
    model.screws.forEach(makeScrew);
    renderChecks(report);
    drawn.clear();
    buildPartList();
}

const offsetOf = (part, st) =>
    part.explode.map((e, i) => e * st.explode + (st.offsets[part.id]?.[i] ?? 0));
const pivot = () => new THREE.Vector3(0, model.axis.y, -model.axis.f);

function place(group, off, turned, st) {
    const angle = turned ? (st.door * Math.PI) / 2 : 0;
    const c = pivot();
    group.rotation.x = angle;
    group.position
        .copy(v3(off))
        .add(c)
        .sub(c.clone().applyAxisAngle(new THREE.Vector3(1, 0, 0), angle));
}

const isShown = (id, st) => {
    const { part } = objects.get(id);
    return (st.show ? st.show.includes(id) : !part.demo) && !st.hide.includes(id);
};

function apply(st) {
    for (const [id, { part, group, material }] of objects) {
        group.visible = isShown(id, st);
        if (part.link) {
            const e = stayElbow(model.stay, st.door * 90);
            const { a, b } = stayEnds(model.stay, st.door * 90);
            const end = part.link.which ? b : a;
            group.position
                .copy(v3([part.link.x, (e.y + end.y) / 2, (e.f + end.f) / 2]))
                .add(v3(offsetOf(part, st)));
            group.rotation.x = Math.atan2(-(e.y - end.y), -(e.f - end.f));
        } else place(group, offsetOf(part, st), part.door, st);
        const isNew = st.highlight.includes(id);
        material.color.set(
            st.manual
                ? MANUAL[isNew ? (part.type in WOOD ? 'wood' : 'metal') : 'old']
                : ((st.colour ? CODED : WOOD)[part.type] ?? PLAIN[part.type]),
        );
        const map = part.type in WOOD && !st.manual ? grain : null;
        if (material.map !== map) material.needsUpdate = true;
        material.map = map;
        const ghost = st.xray === 'all' ? part.type in WOOD : st.xray.includes(id);
        if (material.transparent !== ghost) material.needsUpdate = true;
        material.transparent = ghost;
        material.opacity = ghost ? 0.28 : 1;
        material.depthWrite = !ghost;
        const lit = (isNew && !st.manual) || id === st.selected;
        material.emissive.set(id === st.selected ? 0x1f5f8b : 0xd06a00);
        material.emissiveIntensity = lit ? (id === st.selected ? 0.45 : 0.22) : 0;
    }
    for (const { s, group } of screwObjects) {
        const into = isShown(s.into, st);
        group.visible =
            st.screws.includes(s.joint) &&
            into &&
            isShown(s.from, st) &&
            s.from.includes(st.screwPart);
        const off = offsetOf(objects.get(s.from).part, st);
        const out = st.pull * (s.len + 10);
        place(
            group,
            off.map((o, i) => o - s.dir[i] * out),
            s.door,
            st,
        );
    }
    renderer.setClearColor(st.manual ? 0xffffff : 0xf3f5f4);
    world.updateMatrixWorld(true);
}

/** Moves the camera so that the given box just fills the picture. */
function frame(st, aspect, cam = camera) {
    const box = new THREE.Box3();
    if (st.focusBox) {
        const [x0, x1, y0, y1, f0, f1] = st.focusBox;
        box.setFromPoints([v3([x0, y0, f0]), v3([x1, y1, f1])]);
    } else {
        for (const { group } of objects.values()) if (group.visible) box.expandByObject(group);
        for (const { group } of screwObjects) if (group.visible) box.expandByObject(group);
        for (const d of st.dims) box.expandByPoint(v3(d.a)).expandByPoint(v3(d.b));
    }
    const centre = box.getCenter(new THREE.Vector3());
    const dir = v3(st.dir).normalize();
    cam.aspect = aspect;
    cam.position.copy(centre).add(dir);
    cam.lookAt(centre);
    cam.updateMatrixWorld(true);
    const inverse = cam.quaternion.clone().invert();
    const tv = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    let dist = 0;
    for (let i = 0; i < 8; i++) {
        const c = new THREE.Vector3(
            i & 1 ? box.max.x : box.min.x,
            i & 2 ? box.max.y : box.min.y,
            i & 4 ? box.max.z : box.min.z,
        );
        c.sub(centre).applyQuaternion(inverse);
        dist = Math.max(dist, Math.abs(c.y) / tv + c.z, Math.abs(c.x) / (tv * aspect) + c.z);
    }
    cam.position.copy(centre).addScaledVector(dir, dist * 1.14);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true);
    return centre;
}

function annotate(ctx, w, h, st, cam, k = 1) {
    const px = (v) => {
        const q = v.clone().project(cam);
        return [((q.x + 1) / 2) * w, ((1 - q.y) / 2) * h];
    };
    const boxes = [];
    const tag = (x, y, s, colour) => {
        ctx.font = `600 ${13 * k}px system-ui, sans-serif`;
        const tw = ctx.measureText(s).width + 12 * k;
        const th = 21 * k;
        const r = {
            x: Math.min(Math.max(x - tw / 2, 3), w - tw - 3),
            y: Math.min(Math.max(y - th / 2, 3), h - th - 3),
            w: tw,
            h: th,
        };
        for (const b of boxes)
            if (r.x < b.x + b.w && r.x + r.w > b.x && r.y < b.y + b.h && r.y + r.h > b.y)
                r.y = b.y + b.h + 3 * k;
        boxes.push(r);
        ctx.fillStyle = 'rgba(255,255,255,0.94)';
        ctx.strokeStyle = colour;
        ctx.lineWidth = k;
        ctx.beginPath();
        ctx.roundRect(r.x, r.y, r.w, r.h, 4 * k);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#16232b';
        ctx.textBaseline = 'middle';
        ctx.fillText(s, r.x + 6 * k, r.y + r.h / 2 + k);
    };
    const stroke = (a, b, colour, width) => {
        ctx.strokeStyle = colour;
        ctx.lineWidth = width * k;
        ctx.beginPath();
        ctx.moveTo(...a);
        ctx.lineTo(...b);
        ctx.stroke();
    };
    const tipAt = (a, b, colour, size) => {
        const t = Math.atan2(b[1] - a[1], b[0] - a[0]);
        ctx.fillStyle = colour;
        ctx.beginPath();
        ctx.moveTo(...b);
        for (const s of [-1, 1])
            ctx.lineTo(
                b[0] - size * k * Math.cos(t + s * 0.42),
                b[1] - size * k * Math.sin(t + s * 0.42),
            );
        ctx.fill();
    };
    const arrows =
        st.arrows === 'screws'
            ? screwObjects
                  .filter(({ group }) => group.visible)
                  .map(({ s, group }) => {
                      const at = (d) =>
                          group.localToWorld(v3(s.head.map((c, i) => c - s.dir[i] * d)));
                      return [at(26), at(4)];
                  })
            : (st.arrows ?? []).map((a) => [v3(a.from), v3(a.to)]);
    for (const [from, to] of arrows) {
        const [a, b] = [px(from), px(to)];
        stroke(a, b, '#d11f1f', 2.5);
        tipAt(a, b, '#d11f1f', 11);
    }
    for (const d of st.dims) {
        const [a, b] = [px(d.a.isVector3 ? d.a : v3(d.a)), px(d.b.isVector3 ? d.b : v3(d.b))];
        stroke(a, b, '#0b63a5', 1.6);
        tipAt(a, b, '#0b63a5', 9);
        tipAt(b, a, '#0b63a5', 9);
        const at = d.atEnd ? b : [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        tag(at[0], at[1] - (d.atEnd ? 14 * k : 0), `${d.text} mm`, '#0b63a5');
    }
    const placed = [];
    for (const [id, along = 0.5, deep = 0.5] of st.marks) {
        const { part, group } = objects.get(id);
        const box = bounds(part);
        const at = (key, t) => box[key][0] + (box[key][1] - box[key][0]) * t;
        const tall = part.type === 'leg' || part.type === 'panel';
        const spot = [at('x', tall ? 0.5 : along), at('y', tall ? along : 0.5), at('f', deep)];
        const [x, y] = px(group.localToWorld(v3(spot)));
        placed.push({ x, y, letter: LETTER[part.cut][0], big: true });
    }
    if (st.letters) addLetters(st, cam, w, h, k, placed);
    for (const { x: left, y: top, letter, big, seen = 1 } of placed) {
        // Text snaps to whole pixels, so the circle has to as well or the letter shakes inside it.
        const [x, y] = [Math.round(left), Math.round(top)];
        ctx.globalAlpha = seen;
        const r = (big ? 15 : LETTER_SIZE) * k;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, 7);
        ctx.fillStyle = '#fff';
        ctx.fill();
        ctx.strokeStyle = '#16232b';
        ctx.lineWidth = (big ? 2 : 1.5) * k;
        ctx.stroke();
        ctx.fillStyle = '#16232b';
        ctx.font = `700 ${r * 1.13}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(letter, x, y + k);
        ctx.textAlign = 'start';
        ctx.globalAlpha = 1;
    }
    for (const l of st.labels) {
        const a = px(v3(l.at));
        const b = [a[0] + l.dx * k, a[1] + l.dy * k];
        stroke(a, b, '#16232b', 1.3);
        ctx.fillStyle = '#16232b';
        ctx.beginPath();
        ctx.arc(...a, 3.5 * k, 0, 7);
        ctx.fill();
        tag(...b, l.text, '#16232b');
    }
}

/** The spot along its part that every letter on the live model has now, and how far it has faded in. */
const kept = new Map();
let turning = false;
let lastPaint = 0;

/**
 * Finds a place for the letters that a scene does not place itself, where the part is really in view.
 * On the live model a letter keeps its spot until that is hidden, and then fades out before it moves.
 */
function addLetters(st, cam, w, h, k, placed) {
    const isLive = cam === camera;
    const now = performance.now();
    // After a pause the first step would be the whole fade.
    const step = Math.min(now - lastPaint, 34) / 140;
    if (isLive) lastPaint = now;
    const all = [...objects.values()].filter((o) => o.group.visible);
    if (isLive) {
        for (const id of kept.keys()) if (!objects.get(id)?.group.visible) kept.delete(id);
        // With one letter for every kind of part, the part that has it keeps it.
        all.sort((p, q) => kept.has(q.part.id) - kept.has(p.part.id));
    }
    // You look through a see-through part, unless it is the one that gets the letter.
    const solid = all.filter((o) => !o.material.transparent);
    const ray = new THREE.Raycaster();
    const done = new Set(st.marks.map(([id]) => objects.get(id).part.cut));
    const room = LETTER_SIZE * 2.3 * k;
    for (const o of all) {
        const { part, group } = o;
        const [letter] = LETTER[part.cut] ?? [];
        if (!letter || part.demo) continue;
        const own = isLive ? kept.get(part.id) : null;
        const box = bounds(part);
        const long = ['x', 'y', 'f'].sort(
            (a, b) => box[b][1] - box[b][0] - (box[a][1] - box[a][0]),
        )[0];
        const meshes = [...new Set([...solid, o])].flatMap((q) =>
            q.group.children.filter((c) => c.isMesh),
        );
        const project = (t) => {
            const spot = ['x', 'y', 'f'].map(
                (key) => box[key][0] + (box[key][1] - box[key][0]) * (key === long ? t : 0.5),
            );
            const q = group.localToWorld(v3(spot)).project(cam);
            return { q, x: ((q.x + 1) / 2) * w, y: ((1 - q.y) / 2) * h };
        };
        const fits = (t) => {
            const { q, x, y } = project(t);
            if (Math.abs(q.x) > 0.96 || Math.abs(q.y) > 0.96) return false;
            const free = placed.every((c) => Math.hypot(c.x - x, c.y - y) >= room);
            if (!free && !(turning && t === own?.t)) return false;
            ray.setFromCamera(new THREE.Vector2(q.x, q.y), cam);
            return ray.intersectObjects(meshes, false)[0]?.object.userData.id === part.id;
        };
        const taken = st.letters === 'each' && done.has(part.cut);
        const spots = [0.5, 0.35, 0.65, 0.2, 0.8, 0.08, 0.92];
        const t = taken ? undefined : (own ? [own.t, ...spots] : spots).find(fits);
        if (t !== undefined) done.add(part.cut);
        if (!isLive) {
            if (t !== undefined) placed.push({ ...project(t), letter });
            continue;
        }
        if (!own && t === undefined) continue;
        const next = own ?? { t, seen: 0 };
        next.seen = Math.min(1, next.seen + (next.t === t ? step : -step));
        if (next.seen <= 0 && next.t !== t) kept.delete(part.id);
        else {
            kept.set(part.id, next);
            placed.push({ ...project(next.t), letter, seen: next.seen });
        }
        if (next.seen < 1) draw();
    }
}

let queued = false;
function draw() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
        queued = false;
        paint();
    });
}

function paint() {
    const { clientWidth: w, clientHeight: h } = canvas.parentElement;
    if (!w || !h) return;
    const ratio = Math.min(devicePixelRatio, 2);
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const st = { ...live, selected, dims: [...live.dims, ...sizeLines()] };
    apply(st);
    renderer.render(scene, camera);
    overlay.width = w * ratio;
    overlay.height = h * ratio;
    annotate(overlay.getContext('2d'), overlay.width, overlay.height, st, camera, ratio);
}

/** Size lines for the clicked part, and for the whole console when that is switched on. */
function sizeLines() {
    const lines = [];
    const around = (b, turn, gap) => {
        const at = (x, y, f) => turn(v3([x, y, f]));
        lines.push(
            {
                a: at(b.x[0], b.y[0] - gap, b.f[0]),
                b: at(b.x[1], b.y[0] - gap, b.f[0]),
                text: n(b.x[1] - b.x[0]),
            },
            {
                a: at(b.x[1] + gap, b.y[0], b.f[0]),
                b: at(b.x[1] + gap, b.y[1], b.f[0]),
                text: n(b.y[1] - b.y[0]),
            },
            {
                a: at(b.x[1] + gap, b.y[0] - gap, b.f[0]),
                b: at(b.x[1] + gap, b.y[0] - gap, b.f[1]),
                text: n(b.f[1] - b.f[0]),
            },
        );
    };
    if ($('#opt-dims').checked)
        around({ x: [0, params.width], y: [0, params.height], f: [0, params.depth] }, (v) => v, 25);
    const o = selected && objects.get(selected);
    if (o && o.part.solids.length && isShown(selected, live)) {
        apply(live);
        around(bounds(o.part), (v) => o.group.localToWorld(v), 6);
    }
    return lines;
}

/** Draws a scene of the guide once, off to the side, and hands it back as a picture. */
function picture(st, w = 720, h = 500) {
    const full = { ...blank, ...st };
    const cam = camera.clone();
    if (st.up) cam.up.set(...st.up);
    renderer.setPixelRatio(1);
    renderer.setSize(w * 1.5, h * 1.5, false);
    apply(full);
    frame(full, w / h, cam);
    // The lamp hangs on the live camera, so that one has to stand in the same place.
    const kept = [camera.position.clone(), camera.quaternion.clone()];
    camera.position.copy(cam.position);
    camera.quaternion.copy(cam.quaternion);
    renderer.render(scene, cam);
    camera.position.copy(kept[0]);
    camera.quaternion.copy(kept[1]);
    const c = Object.assign(document.createElement('canvas'), { width: w * 1.5, height: h * 1.5 });
    const ctx = c.getContext('2d');
    ctx.drawImage(canvas, 0, 0);
    annotate(ctx, c.width, c.height, full, cam, 1.5);
    return c.toDataURL('image/jpeg', 0.88);
}

const scenes = new Map();
function figure(key, title, scene) {
    const st = { letters: 'each', ...scene };
    scenes.set(key, { title, st });
    // Parts that lie on the floor are wide and low.
    const h = st.up ? 330 : 500;
    return `<figure><img src="${picture(st, 720, h)}" width="720" height="${h}" alt="${title}"><button class="open" data-scene="${key}">See in 3D</button></figure>`;
}

/** Puts every part letter in a text in a circle. A is also a word, so it only counts after "leg". */
const letters = (s) =>
    s.replace(/\b[B-HJ]\b|(?<=\b[Ll]egs? )A\b/g, (c) => `<b class="tag">${c}</b>`);

/** Screw sizes, numbered from big to small. The number is the same everywhere in the manual. */
const sizeKey = (s) => `${s.d} × ${s.len}`;
const screwSizes = () =>
    [...new Map(model.screws.map((s) => [sizeKey(s), s])).values()].sort(
        (a, b) => b.d - a.d || b.len - a.len,
    );
const screwIcon = ({ d, len }) =>
    `<svg class="screw" viewBox="0 0 ${len + 2} 10" style="width:${len * 2.6}px" aria-hidden="true"><path d="M1 ${5 - d} L${1 + d * 0.7} ${5 - d / 2.6} H${len - d} L${len + 1} 5 L${len - d} ${5 + d / 2.6} H${1 + d * 0.7} L1 ${5 + d} Z"/>${Array.from({ length: Math.floor((len - 2 * d) / 2) }, (_, i) => `<path d="M${d + 2 + i * 2} ${5 - d / 2} l1 ${d}"/>`).join('')}</svg>`;

function partChip([qty, letter]) {
    const [, name] = Object.values(LETTER).find(([l]) => l === letter);
    return `<span class="chip"><b class="tag">${letter}</b><strong>${qty}×</strong><small>${name}</small></span>`;
}

function screwChips(screws) {
    return screwSizes()
        .map((s, i) => [s, i + 1, screws.filter((q) => sizeKey(q) === sizeKey(s)).length])
        .filter(([, , qty]) => qty)
        .map(
            ([s, no, qty]) =>
                `<span class="chip"><b class="no">${no}</b>${screwIcon(s)}<strong>${qty}×</strong><small>thin drill ${PILOT[s.d]} mm</small></span>`,
        )
        .join('');
}

/** How a screw goes in, drawn once so that no step has to explain it. */
function howTo() {
    const text = (x, y, s) => `<text x="${x}" y="${y}">${s}</text>`;
    const wood = (extra) =>
        `<svg viewBox="0 -62 240 220"><rect class="one" x="10" y="50" width="220" height="38"/><rect class="two" x="10" y="88" width="220" height="62"/><path class="hole" d="M108 50 H132 L126 58 V88 H114 V58 Z"/>${extra}</svg>`;
    const thin = '<path class="hole" d="M117 88 H123 V126 L120 130 L117 126 Z"/>';
    const screw = (y) =>
        `<g transform="translate(0 ${y})"><path class="metal" d="M108 0 H132 L124 9 V72 L120 84 L116 72 V9 Z"/><path class="thread" d="${[...Array(8)].map((_, i) => `M114 ${22 + i * 7} L126 ${18 + i * 7}`).join(' ')}"/></g>`;
    const cells = [
        [
            'Glue',
            'Put glue between the parts and clamp them. The wide hole from step 2 is on the outside.',
            wood(
                `<path class="glue" d="M10 88 H114 M126 88 H230"/>${text(140, 74, 'wide hole')}${text(18, 108, 'glue')}`,
            ),
        ],
        [
            'Drill',
            'Drill a thin hole through the wide one. Tape on the drill marks the depth: a bit less than the screw is long.',
            wood(
                `${thin}<rect class="chuck" x="104" y="-56" width="32" height="40" rx="4"/><path class="metal" d="M117 -16 H123 V126 L120 130 L117 126 Z"/><rect class="tape" x="112" y="34" width="16" height="15"/>${text(140, 32, 'stop when the')}${text(140, 46, 'tape is here')}${text(130, 120, 'thin hole')}`,
            ),
        ],
        [
            'Screw',
            'Take the drill out. Turn the screw in slowly.',
            wood(
                `${thin}${screw(-46)}<path class="turn" d="M160 -30 V22 M152 12 L160 24 L168 12"/>`,
            ),
        ],
        ['Done', 'The head is level with the wood. Stop there.', wood(thin + screw(50))],
    ];
    return `<h3>How to put in a screw</h3><p>The wood is drawn cut open, so you can see inside.</p><div class="how">${cells
        .map(([name, t, s], i) => `<div>${s}<h4>${i + 1}. ${name}</h4><p>${t}</p></div>`)
        .join('')}</div><details><summary>Why drill first?</summary>${list([
        '<strong>The thin hole stops the wood from splitting.</strong> The supports are thin and the screws sit close to the ends.',
        '<strong>The wide hole pulls the parts tight.</strong> The screw slides through the first part and pulls it against the second. Without it, a gap can stay and the glue holds less.',
        '<strong>Small screws for the hinge, door arms and magnet:</strong> in soft wood, a small prick with a nail is enough. In oak or other hard wood, drill these too, or they can snap.',
        '<strong>Not sure?</strong> Try one screw without drilling in a leftover piece, close to the end.',
    ])}</details>`;
}

const media = {
    lines: () => {
        const top = model.legTop;
        const levels = [...model.levels.map((l) => l.top - model.p.ply), model.p.shelf3];
        return `<svg viewBox="-10 0 ${top + 20} 190"><rect x="0" y="60" width="${top}" height="40" fill="#f2b366" stroke="#16232b" stroke-width="2"/><text x="6" y="88" font-size="20" font-weight="700">A</text><text x="0" y="130" font-size="18">floor end</text>${levels
            .map(
                (v, i) =>
                    `<path d="M${v} 46 V114" stroke="#d11f1f" stroke-width="3"/><text x="${i === 2 ? v - 6 : i === 3 ? v + 6 : v}" y="38" font-size="24" font-weight="700" text-anchor="${i === 2 ? 'end' : i === 3 ? 'start' : 'middle'}">${n(v)} mm</text><text x="${i === 2 ? v - 6 : i === 3 ? v + 6 : v}" y="136" font-size="18" text-anchor="${i === 2 ? 'end' : i === 3 ? 'start' : 'middle'}">line ${i + 1}</text>`,
            )
            .join('')}</svg>`;
    },
    cuts: () =>
        `<div class="mini">${cutouts(model)
            .map(([, s], i) => `<div><b class="letter">${'HEDJ'[i]}</b>${s}</div>`)
            .join('')}</div>`,
    holes: () =>
        `<div class="mini big-mini">${drilling(
            model,
            [
                ['cleat-2-left', 'B'],
                ['topcleat-left', 'C'],
                ['rail', 'F'],
                ['panel-left', 'G'],
            ],
            true,
        )
            .map(
                (d) =>
                    `<div><b class="letter">${d.title[0]}</b> ${d.title.slice(3)}, ${d.kinds[0].match(/[\d.]+ mm/)[0]} drill${d.svg}<small>Below: mm from ${d.from[0]}. Right: mm from ${d.from[1]}.</small></div>`,
            )
            .join('')}</div>`,
};

function stepPanel(s, i) {
    const no = i + 1;
    return `<section class="panel step${s.media ? ' wide' : ''}"><h3><span class="big">${no}</span><span>${letters(s.title)}</span></h3>
        <div class="pic">${s.media ? media[s.media]() : figure(`step${i}`, `Step ${no}. ${s.title}`, { manual: true, ...s.scene })}</div>
        <div class="body"><div class="chips">${(s.parts ?? []).map(partChip).join('')}${screwChips(s.screws)}</div>
        <ul class="do">${s.do.map((t) => `<li>${letters(t)}</li>`).join('')}</ul>
        <p class="small">You need: ${s.tools}</p>
        ${s.help ? `<details><summary>More help</summary>${letters(list(s.help))}</details>` : ''}</div></section>`;
}

/** The steps come one at a time. Step 0 is the page to read first. */
let at = 0;
function showStep(i) {
    at = Math.max(0, Math.min(words.steps.length, i));
    for (const [k, el] of document.querySelectorAll('#build .panel').entries())
        el.classList.toggle('now', k === at);
    for (const b of document.querySelectorAll('#build .dots button')) {
        b.toggleAttribute('aria-current', Number(b.dataset.step) === at);
        b.classList.toggle('done', Number(b.dataset.step) < at);
    }
    $('#prev').disabled = at === 0;
    $('#next').disabled = at === words.steps.length;
    $('#next').textContent = at ? 'Next' : 'Start';
    $('#count').textContent = at ? `Step ${at} of ${words.steps.length}` : '';
    scrollTo(0, 0);
}

function stepDots() {
    const groups = [];
    words.steps.forEach((s, i) => {
        if (s.part) groups.push([s.part, []]);
        groups.at(-1)[1].push(i + 1);
    });
    return groups
        .map(
            ([name, steps]) =>
                `<li><span>${name}</span>${steps.map((k) => `<button data-step="${k}" aria-label="Step ${k}">${k}</button>`).join('')}</li>`,
        )
        .join('');
}

const list = (items) => `<ul>${items.map((i) => `<li>${i}</li>`).join('')}</ul>`;
const table = (head, rows) =>
    `<div class="scroll"><table><thead><tr>${head.map((c) => `<th scope="col">${c}</th>`).join('')}</tr></thead><tbody>${rows
        .map(
            (r) =>
                `<tr>${r.map((c, i) => (i ? `<td>${c}</td>` : `<th scope="row">${c}</th>`)).join('')}</tr>`,
        )
        .join('')}</tbody></table></div>`;

/** The wood, grouped by what you ask for in the shop. */
function partCards() {
    const dir = { leg: [0.3, 0.1, 1], panel: [1, 0.3, -0.6] };
    const groups = new Map();
    for (const [cut, [letter, name]] of Object.entries(LETTER)) {
        const same = model.parts.filter((q) => q.cut === cut);
        const q = same.find((r) => r.cuts?.length) ?? same[0];
        const st = {
            manual: true,
            show: [q.id],
            highlight: [q.id],
            up: q.type === 'leg' ? [1, 0, 0] : undefined,
            dir: dir[q.type] ?? [0.35, 0.75, -1],
        };
        const [long, wide] = sizeOf(q);
        const size = q.material.includes('plywood') ? `${long} × ${wide} mm` : `${long} mm long`;
        const card = `<li class="part"><b class="letter">${letter}</b><img src="${picture(st, 300, 170)}" width="300" height="170" alt=""><b class="qty">${same.length}×</b><strong>${size}</strong><small>${name}</small></li>`;
        groups.set(q.material, [...(groups.get(q.material) ?? []), card]);
    }
    return [...groups]
        .map(
            ([material, cards]) =>
                `<section><h3>${material}${material.includes('plywood') ? '' : ' mm'}</h3><ul class="parts">${cards.join('')}</ul></section>`,
        )
        .join('');
}

function shopList() {
    const hinge = n(model.doorX[1] - model.doorX[0] - 12);
    const other = [
        [1, 'Piano hinge', `about 25 mm wide when open, at least ${hinge} mm long`],
        [2, 'Folding door arms', `about ${Math.round(model.stay.link * 2)} mm long when straight`],
        [1, 'Small magnetic catch with plate', '40 × 14 × 16 mm'],
        ['4 pairs', 'Large picture hanging strips', '19 mm wide at most, removable'],
        [1, 'Wood glue', ''],
        [1, 'Water-based lacquer', 'not oil or wax'],
        [4, 'Felt pads', '20 × 20 mm, about 3 mm thick, self-adhesive'],
        [2, 'Cable clips', 'self-adhesive, for a phone cable of about 4 mm'],
        [1, 'Hook-and-loop tape (Velcro)', '30 cm, 20 mm wide, self-adhesive'],
    ];
    const box = (html, note = '') =>
        `<li><label><input type="checkbox"> <span>${html}${note && `<small>${note}</small>`}</span></label></li>`;
    return `<div class="lists"><section><h3>Screws</h3><ul class="shop">${screwSizes()
        .map((s, i) =>
            box(
                `<b class="no">${i + 1}</b> <strong>${model.screws.filter((q) => sizeKey(q) === sizeKey(s)).length}×</strong> ${sizeKey(s)} mm ${screwIcon(s)}`,
            ),
        )
        .join(
            '',
        )}</ul><p class="small">Countersunk wood screws. Buy a few more than you need.</p></section>
        <section><h3>Other things</h3><ul class="shop">${other
            .map(([q, name, note]) => box(`${typeof q === 'number' ? `${q}×` : q} ${name}`, note))
            .join('')}</ul></section>
        <section><h3>Tools</h3><ul class="shop">${words.tools.map((t) => box(...t)).join('')}</ul></section></div>`;
}

const pages = {
    cleats: () => {
        const [change, ...rest] = words.cleats;
        return `<h2>How the supports work</h2><p class="lead">A support is a small strip of wood that is fixed to the legs and carries the shelf. Look at the six pictures in order.</p>
        ${rest.map((c, i) => `<section class="card"><div><h3>${letters(c.title)}</h3><p>${letters(c.text)}</p></div>${figure(`cleat${i}`, c.title, c.scene)}</section>`).join('')}
        <section class="card warn"><div><h3>${change.title}</h3><p>${change.text}</p></div>${figure('cleatx', change.title, change.scene)}</section>`;
    },
    joints: () => `<h2>Every joint</h2><p class="lead">Red arrows show which way a screw goes in. The hole in the first part is as wide as the screw, the pilot hole in the second part is narrower. In hardwood, make pilot holes 0.5 mm wider.</p>
        ${words.joints
            .map(
                (j) =>
                    `<section class="card"><div><h3>${letters(j.title)}</h3><dl><dt>Connects</dt><dd>${letters(j.parts)}</dd><dt>Where</dt><dd>${letters(j.where)}</dd><dt>Screws</dt><dd>${
                        j.screws
                            .map(
                                (s) =>
                                    `${s.qty} screws of ${s.size} mm, pilot hole ${PILOT[s.d]} mm`,
                            )
                            .join('<br>') || 'None'
                    }</dd><dt>Direction</dt><dd>${letters(j.how)}</dd></dl></div>${figure(`joint${j.id}`, j.title, j.scene)}</section>`,
            )
            .join('')}`,
    drawings:
        () => `<h2>Drawings</h2><p class="lead">All sizes in mm. The drawings are not to scale on paper, so read the numbers.</p>
        <div class="sheets">${orthographic(model)
            .map(([t, s]) => `<section class="sheet"><h3>${letters(t)}</h3>${s}</section>`)
            .join('')}</div>
        <h2>Cut-outs</h2><div class="sheets">${cutouts(model)
            .map(([t, s]) => `<section class="sheet"><h3>${letters(t)}</h3>${s}</section>`)
            .join('')}</div>
        <h2 id="drilling">Drilling</h2><p class="lead">Mark hinge, stay and catch holes through the hardware itself, because brands differ.</p>
        ${drilling(model)
            .map(
                (d) =>
                    `<section class="sheet"><h3>${letters(d.title)}</h3>${d.svg}<p class="kinds">${d.kinds.map((k) => `<span>${k}</span>`).join('')}</p><p class="small">${d.note}</p></section>`,
            )
            .join('')}`,
    build: () => `<ol class="dots"><li><span>Read first</span><button data-step="0" aria-label="Read this first">!</button></li>${stepDots()}</ol>
        <div class="panels"><section class="panel first"><h3>Read this first</h3><ul class="do"><li><strong>Work with two people.</strong> The console tips over easily until it is on the wall.</li><li><strong>Never lean on the open door,</strong> also not when it is on the wall.</li><li><strong>Can children reach it?</strong> Then do not trust wall strips. It needs a real wall fixing.</li><li><strong>Put heavy things on the bottom shelf.</strong></li><li><strong>Try each step without glue first.</strong></li></ul><p>In the pictures, orange and blue is new. White is already there.</p>${howTo()}</section>
        ${words.steps.map(stepPanel).join('')}</div>
        <div class="walk"><button id="prev">Previous</button><span id="count" aria-live="polite"></span><button id="next">Next</button></div>`,
    shop: () => `<h2>Wood</h2><p class="lead">Ask the shop to cut it. Write the letter on every piece with a pencil.</p>
        <div class="woods">${partCards()}</div>
        <p class="tip"><strong>Measure the wood in the shop first.</strong> If the thickness is different, fill it in under <a href="#model">3D model</a>, Change sizes. This list then changes too.</p>
        <h2>Also buy or borrow</h2>${shopList()}`,
    more: () => `<h2>Details</h2><p class="lead">You do not need these pages to build it. They are here when you want to know why.</p>
        <ul class="more"><li><a href="#cleats">Supports</a> Why they are there and how they hold a shelf.</li><li><a href="#joints">Joints</a> Every connection up close.</li><li><a href="#drawings">Drawings</a> All sizes and every hole.</li><li><a href="#checks">Checks</a> What was measured, what changed from your plan and what you still have to check.</li></ul>`,
};

/** Goes last on the Checks page and is filled on every change, since the badge in the menu needs it too. */
let reportHtml = '';
function renderChecks(report) {
    const failed = report.filter((c) => c.ok === false).length;
    $('#badge').textContent = failed || '';
    $('#badge').hidden = !failed;
    $('#param-state').textContent = failed
        ? `${failed} check${failed > 1 ? 's' : ''} failed: ${report
              .filter((c) => c.ok === false)
              .map((c) => c.title)
              .join(', ')}.`
        : 'All checks pass with these sizes.';
    $('#param-state').className = failed ? 'bad' : 'good';
    reportHtml = report
        .map(
            (c) =>
                `<li class="${c.ok === null ? 'note' : c.ok ? 'good' : 'bad'}"><strong>${c.ok === null ? 'Warning' : c.ok ? 'Pass' : 'Fail'}: ${letters(c.title)}</strong><span>${letters(c.detail)}</span></li>`,
        )
        .join('');
}
pages.checks =
    () => `<h2>What was changed, and why</h2><p class="lead">Your sizes and the image did not fit together in these places.</p>
    ${table(
        ['Subject', 'You gave', 'Problem', 'In this model'],
        words.issues.map((r) => r.map(letters)),
    )}
    <h2>Checks on the model</h2><p class="lead">Measured on the 3D model with the sizes that are set now. This is geometry and simple sums, not a certified strength calculation.</p><ul class="report">${reportHtml}</ul>
    <h2>Still to confirm by you</h2>${table(
        ['What', 'Why'],
        words.confirm.map((r) => r.map(letters)),
    )}`;

const drawn = new Set();
function fill(name) {
    if (!pages[name] || drawn.has(name)) return;
    $(`#${name}`).innerHTML = pages[name]();
    drawn.add(name);
    if (name === 'build') showStep(at);
}

function go() {
    const name = document.getElementById(location.hash.slice(1))?.matches('.page')
        ? location.hash.slice(1)
        : 'model';
    fill(name);
    for (const page of document.querySelectorAll('.page')) page.hidden = page.id !== name;
    for (const a of document.querySelectorAll('nav a'))
        a.toggleAttribute(
            'aria-current',
            a.hash === (a.closest('nav').querySelector(`[href="#${name}"]`) ? `#${name}` : '#more'),
        );
    scrollTo(0, 0);
    draw();
}

function look(dir) {
    live.dir = dir;
    apply(live);
    const { clientWidth: w, clientHeight: h } = canvas.parentElement;
    controls.target.copy(
        frame({ ...live, dims: [...live.dims, ...sizeLines()] }, w && h ? w / h : 1.3),
    );
    controls.update();
    draw();
}

const SCREW_JOINTS = [...'ABCDEFGHIJ'];

/** Reads the controls beside the model. A guide scene keeps its own parts and labels until it is closed. */
function readControls() {
    const explode = $('#explode').value / 100;
    const door = $('#door-open').value / 100;
    if (openScene) Object.assign(live, { door });
    else {
        const hidden = [...document.querySelectorAll('#parts input[data-id]')]
            .filter((i) => !i.checked)
            .map((i) => i.dataset.id);
        const all = [...objects.keys()];
        live = {
            ...blank,
            dir: live.dir,
            hide: hidden,
            explode,
            door,
            screws: $('#opt-screws').checked ? SCREW_JOINTS : [],
            pull: explode * 0.8,
            letters: $('#opt-letters').checked ? 'all' : '',
            colour: $('#opt-colour').checked,
            xray: $('#opt-xray').checked
                ? all.filter((id) => objects.get(id).part.type in WOOD)
                : [],
        };
    }
    $('#explode-out').textContent = `${$('#explode').value}%`;
    $('#door-out').textContent = `${Math.round(door * 90)}°`;
    draw();
}

function showScene(key) {
    const { title, st } = scenes.get(key);
    openScene = { key, back: location.hash };
    live = { ...blank, ...st };
    selected = null;
    showInfo();
    $('#door-open').value = live.door * 100;
    $('#scene-title').textContent = title;
    document.body.classList.add('in-scene');
    location.hash = '#model';
    go();
    look(live.dir);
    readControls();
}

function closeScene(back) {
    if (!openScene) return;
    const from = openScene;
    openScene = null;
    document.body.classList.remove('in-scene');
    live = { ...blank };
    readControls();
    look(blank.dir);
    if (!back) return;
    location.hash = from.back;
    go();
    const step = from.key.match(/^step(\d+)$/);
    if (step) {
        showStep(Number(step[1]) + 1);
        return;
    }
    document
        .querySelector(`[data-scene="${from.key}"]`)
        ?.closest('.card')
        .scrollIntoView({ block: 'center' });
}

function stepScene(by) {
    const keys = [...scenes.keys()].filter(
        (k) => k.replace(/\d+$|[A-Z]$|x$/, '') === openScene.key.replace(/\d+$|[A-Z]$|x$/, ''),
    );
    const next = keys[keys.indexOf(openScene.key) + by];
    if (!next) return;
    const { back } = openScene;
    showScene(next);
    openScene.back = back;
}

function showInfo() {
    const part = selected && objects.get(selected)?.part;
    for (const b of document.querySelectorAll('#parts button'))
        b.toggleAttribute('aria-current', b.dataset.pick === selected);
    if (!part) {
        $('#info').innerHTML =
            '<p>Click a part in the picture or in the list to see its name and size.</p>';
        return;
    }
    const joints = [
        ...new Set(
            model.screws
                .filter((s) => s.from === part.id || s.into === part.id)
                .map((s) => s.joint),
        ),
    ];
    const size = part.cut
        ? `${sizeOf(part).join(' × ')} mm`
        : part.solids.length
          ? `${['x', 'y', 'f'].map((k) => n(bounds(part)[k][1] - bounds(part)[k][0])).join(' × ')} mm (width × height × depth)`
          : 'Flexible or moving part';
    $('#info').innerHTML =
        `<h3>${letters(part.name)}</h3><dl><dt>Size</dt><dd>${size}</dd>${part.material ? `<dt>Material</dt><dd>${part.material}</dd>` : ''}${
            joints.length
                ? `<dt>Joints</dt><dd>${joints
                      .map((j) => words.joints.find((q) => q.id === j))
                      .map((j) => letters(j.title))
                      .join('<br>')}</dd>`
                : ''
        }</dl>`;
}

function select(id) {
    selected = id;
    showInfo();
    draw();
}

function buildPartList() {
    const off = new Set(
        [...document.querySelectorAll('#parts input[data-id]')]
            .filter((i) => !i.checked)
            .map((i) => i.dataset.id),
    );
    $('#parts').innerHTML = Object.entries(GROUPS)
        .map(([type, name]) => {
            const parts = model.parts.filter(
                (q) => !q.demo && (q.loose ? 'loose' : q.type) === type,
            );
            return `<fieldset><legend><label><input type="checkbox" data-group checked> ${name}</label></legend>${parts
                .map(
                    (q) =>
                        `<div><input type="checkbox" data-id="${q.id}" aria-label="Show ${q.name}" ${off.has(q.id) ? '' : 'checked'}><button data-pick="${q.id}">${letters(q.name)}</button></div>`,
                )
                .join('')}</fieldset>`;
        })
        .join('');
}

const VIEW = {
    corner: blank.dir,
    front: [0, 0, -1],
    back: [0, 0, 1],
    left: [-1, 0, 0],
    right: [1, 0, 0],
    top: [0, 1, -0.001],
};

$('#views').addEventListener(
    'click',
    (e) => e.target.dataset.view && look(VIEW[e.target.dataset.view]),
);
for (const id of [
    '#explode',
    '#door-open',
    '#opt-letters',
    '#opt-screws',
    '#opt-colour',
    '#opt-xray',
    '#opt-dims',
])
    $(id).addEventListener('input', readControls);
$('#explode').addEventListener('change', () => look(live.dir));
$('#parts').addEventListener('change', (e) => {
    const set = e.target.closest('fieldset');
    if ('group' in e.target.dataset)
        for (const i of set.querySelectorAll('[data-id]')) i.checked = e.target.checked;
    set.querySelector('[data-group]').checked = [...set.querySelectorAll('[data-id]')].some(
        (i) => i.checked,
    );
    readControls();
});
$('#parts').addEventListener('click', (e) => {
    const id = e.target.closest('[data-pick]')?.dataset.pick;
    if (id) select(id);
});
$('#show-all').addEventListener('click', () => {
    for (const i of document.querySelectorAll('#parts input')) i.checked = true;
    readControls();
});
$('#scene-back').addEventListener('click', () => closeScene(true));
$('#scene-close').addEventListener('click', () => closeScene(false));
$('#scene-prev').addEventListener('click', () => stepScene(-1));
$('#scene-next').addEventListener('click', () => stepScene(1));
document.addEventListener(
    'click',
    (e) => e.target.dataset?.scene && showScene(e.target.dataset.scene),
);

$('#build').addEventListener('click', ({ target }) => {
    if (target.dataset.step) showStep(Number(target.dataset.step));
    if (target.id === 'prev') showStep(at - 1);
    if (target.id === 'next') showStep(at + 1);
});

$('#params').innerHTML = paramInfo
    .map(
        ([key, name, min, max]) =>
            `<label>${name}<span><input type="number" name="${key}" min="${min}" max="${max}" step="0.5" value="${params[key]}"> mm <small>${min} to ${max}</small></span></label>`,
    )
    .join('');
function applyParams() {
    closeScene(false);
    rebuild();
    showInfo();
    readControls();
}
$('#params').addEventListener('change', (e) => {
    if (!e.target.checkValidity() || e.target.value === '') {
        e.target.reportValidity();
        return;
    }
    params[e.target.name] = Number(e.target.value);
    applyParams();
});
$('#params-reset').addEventListener('click', () => {
    params = { ...defaults };
    for (const i of document.querySelectorAll('#params input')) i.value = params[i.name];
    applyParams();
});

let down = null;
canvas.addEventListener('pointerdown', (e) => (down = [e.clientX, e.clientY]));
canvas.addEventListener('pointerup', (e) => {
    // Turning the model ends with the same event as a click.
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
    const r = canvas.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(
        new THREE.Vector2(
            ((e.clientX - r.left) / r.width) * 2 - 1,
            1 - ((e.clientY - r.top) / r.height) * 2,
        ),
        camera,
    );
    const meshes = [...objects.values()]
        .filter((o) => o.group.visible)
        .flatMap((o) => o.group.children.filter((c) => c.isMesh));
    select(ray.intersectObjects(meshes, false)[0]?.object.userData.id ?? null);
});
controls.addEventListener('change', draw);
controls.addEventListener('start', () => (turning = true));
controls.addEventListener('end', () => {
    turning = false;
    draw();
});
addEventListener('hashchange', go);
new ResizeObserver(draw).observe(canvas.parentElement);

$('#print').addEventListener('click', () => {
    for (const name of ['shop', 'build']) fill(name);
    for (const d of document.querySelectorAll('#build details')) d.open = true;
    document.body.classList.add('printing');
    print();
    document.body.classList.remove('printing');
});

rebuild();
showInfo();
readControls();
go();
look(blank.dir);
