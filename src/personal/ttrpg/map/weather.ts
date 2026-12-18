import type { Point, Weather } from '../types';

import { defaultIntensity } from '../content/weather.ts';
import { toScreen, toWorld, type Camera } from './camera.ts';
import { programOf } from './shader.ts';

/*
 * The weather over a map, see Weather in types.ts, drawn by a fragment shader on a canvas of its own
 * over the map's, so the map never redraws for it, see components/MapCanvas.tsx. It knows nothing of
 * walls or fog and falls the same everywhere, so it never hints at what is unexplored. Each weather
 * is a few layers of cells, far to near, with at most one drop or flake in a cell, over a drifting
 * veil. So it costs the same whatever the intensity, but for a snowstorm, and a screen without WebGL2 goes without.
 */

/** At most this many frames a second. At 30 a flake close by jumps pixels at a time and stutters. */
const weatherFps = 60;

/** All of it is soft, so sharper only costs a phone work, and the most it ever draws, as each pixel costs. */
const maxDpr = 1;
const maxPixels = 1_200_000;

/** Cells repeat after this many, so a layer's place can start over long before it loses precision. */
const period = 256;

interface Layer
{
    /** How big its cells and flakes are beside the others. */
    scale: number;
    /** Pixels a second, across and along the way it falls. */
    across: number;
    along: number;
}

interface Look
{
    /** A cell at scale 1 in pixels, across and along the way it falls. */
    cell: [number, number];
    layers: Layer[];
    /** The veil's cell, long along the wind for sand, and its way. */
    veil: { cell: [number, number]; across: number; along: number };
    /** How far a slow breeze carries everything sideways, in pixels. */
    breeze: number;
}

const looks: Record<Weather, Look> = {
    rain: {
        cell: [11, 125],
        layers: [0.5, 0.65, 0.85, 1.1, 1.5].map((scale) => ({ scale, across: 0, along: 600 + scale * 900 })),
        veil: { cell: [150, 420], across: 20, along: 700 },
        breeze: 0,
    },
    snow: {
        cell: [46, 46],
        layers: [0.32, 0.45, 0.65, 0.95, 1.5, 2.6].map((scale) => ({ scale, across: 6 + scale * 10, along: 18 + scale * 48 })),
        veil: { cell: [300, 220], across: 34, along: 26 },
        breeze: 70,
    },
    ash: {
        cell: [44, 44],
        layers: [0.5, 0.7, 1, 1.4, 2].map((scale) => ({ scale, across: 14 + scale * 16, along: 10 + scale * 26 })),
        veil: { cell: [280, 220], across: 26, along: 10 },
        breeze: 60,
    },
    sand: {
        cell: [11, 110],
        layers: [0.5, 0.7, 0.95, 1.3, 1.8].map((scale) => ({ scale, across: 0, along: 500 + scale * 620 })),
        veil: { cell: [120, 520], across: 14, along: 520 },
        breeze: 24,
    },
    fireflies: {
        cell: [96, 96],
        layers: [0.7, 1.15].map((scale) => ({ scale, across: 0, along: 0 })),
        veil: { cell: [320, 320], across: 5, along: 4 },
        breeze: 0,
    },
};

/** Which way a snowstorm blows, and how hard: pixels a second for all of it, and more for what is close. */
const gale = { x: 0.93, y: 0.37, all: 340, close: 600 };

const kinds = Object.keys(looks) as Weather[];

/** A little aslant, as the wind takes it. Sand flies sideways, so its way down is to the right. */
const lean: Record<Weather, (point: Point) => Point> = {
    rain: ({ x, y }) => ({ x: x + y * 0.17, y }),
    snow: (point) => point,
    ash: (point) => point,
    sand: ({ x, y }) => ({ x: y - x * 0.1, y: x }),
    fireflies: (point) => point,
};

/**
 * How far something has moved, seconds in, with the map panned by drift, starting over each time its
 * cells repeat. Worked out here, as the shader's numbers are too coarse for rain after a while.
 */
export function shiftOf(kind: Weather, { cell, across, along }: { cell: [number, number]; across: number; along: number }, seconds: number, drift: Point): [number, number]
{
    const ground = lean[kind](drift);
    const breeze = Math.sin(seconds * 0.21) * looks[kind].breeze;

    return [(ground.x + across * seconds + breeze) % (cell[0] * period), (ground.y + along * seconds) % (cell[1] * period)];
}

// A triangle over the whole canvas, with no buffers.
const vertexSource = `#version 300 es
void main()
{
    gl_Position = vec4(vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)) * 2.0 - 1.0, 0.0, 1.0);
}`;

// Every drop and flake lies on a faint shade, so it reads on a pale map and a dark one alike.
// The colours are premultiplied: little alpha adds light, as a glow does.
const fragmentSource = `#version 300 es
precision highp float;
precision highp int;

out vec4 colour;

uniform int u_kind;
uniform vec2 u_size;
uniform float u_scale;
uniform float u_time;
uniform float u_amount;
uniform float u_storm;
uniform vec2 u_cell;
uniform int u_count;
uniform vec3 u_layers[6];
uniform vec4 u_veil;
uniform vec2 u_ground;

vec3 random(ivec2 id, int seed)
{
    uvec3 v = uvec3(uvec2(id & ${period - 1}), uint(seed)) * 1664525u + 1013904223u;

    v.x += v.y * v.z;
    v.y += v.z * v.x;
    v.z += v.x * v.y;
    v ^= v >> 16u;
    v.x += v.y * v.z;
    v.y += v.z * v.x;
    v.z += v.x * v.y;

    return vec3(v >> 8u) / 16777215.0;
}

float noise(vec2 p, int seed)
{
    ivec2 id = ivec2(floor(p));
    vec2 f = fract(p);

    f = f * f * (3.0 - 2.0 * f);

    return mix(mix(random(id, seed).x, random(id + ivec2(1, 0), seed).x, f.x), mix(random(id + ivec2(0, 1), seed).x, random(id + ivec2(1, 1), seed).x, f.x), f.y);
}

/** The veil: billows that roll as they drift. */
float billows(vec2 p)
{
    vec2 q = (p - u_veil.xy) / u_veil.zw;
    float slow = u_time * 0.06;

    return noise(q + vec2(noise(q + slow, 1), noise(q - slow, 2)) * 0.9, 3) * 0.55 + noise(q * 2.0 + slow, 4) * 0.3 + noise(q * 4.0 - slow, 5) * 0.15;
}

vec4 over(vec4 under, vec3 tone, float alpha)
{
    return vec4(tone * alpha, alpha) + under * (1.0 - alpha);
}

/** How much of a drop or flake shows, by its luck, so more fade in rather than pop up. */
float shown(float luck, float density)
{
    return 1.0 - smoothstep(density * 0.7, density, luck);
}

/** A grain in flight: round at its head, thin at its tail. The line, and its shade. */
vec2 streak(vec2 p, int layer, float density, float width)
{
    vec3 at = u_layers[layer];
    vec2 cell = u_cell * at.z;
    vec2 q = (p - at.xy) / cell;

    // Each column starts elsewhere, so no rows show.
    q.y += random(ivec2(int(floor(q.x)), 9), layer).x;

    ivec2 id = ivec2(floor(q));
    vec3 r = random(id, layer + 10);
    vec3 s = random(id, layer + 20);

    if (r.x > density)
        return vec2(0.0);

    vec2 f = fract(q);
    float tail = (0.96 - s.x * 0.3 - f.y) / (0.28 + 0.36 * s.y);

    if (tail < 0.0 || tail > 1.0)
        return vec2(0.0);

    float body = (1.0 - tail) * smoothstep(0.0, 0.05, tail);
    // Each a touch aslant of its own, or they would look ruled.
    float off = abs(f.x - 0.25 - 0.5 * r.y - (s.z - 0.5) * 0.5 * (f.y - 0.5)) * cell.x;
    float half_ = width * at.z * (1.0 - tail * 0.6);

    return vec2(1.0 - smoothstep(half_ * 0.4, half_ + 0.7, off), 1.0 - smoothstep(half_, half_ + 1.8, off)) * body * (0.6 + 0.4 * r.z) * shown(r.x, density);
}

/** A raindrop, as long as it falls in a blink and clear as glass: the light down one side, the dark down the other. */
vec2 raindrop(vec2 p, int layer, float density, float close)
{
    vec2 cell = u_cell * u_layers[layer].z;
    vec2 q = (p - u_layers[layer].xy) / cell;

    q.y += random(ivec2(int(floor(q.x)), 9), layer).x;

    ivec2 id = ivec2(floor(q));
    vec3 r = random(id, layer + 10);
    vec3 s = random(id, layer + 20);

    if (r.x > density)
        return vec2(0.0);

    vec2 f = fract(q);
    float size = 0.28 + 0.3 * s.y;
    float down = (f.y - s.x * (1.0 - size)) / size;
    float body = smoothstep(0.0, 0.65, down) * (1.0 - smoothstep(0.7, 1.0, down));
    // Each a touch aslant of its own, or they would look ruled.
    float side = (f.x - 0.3 - 0.4 * r.y - (s.z - 0.5) * 0.3 * (f.y - 0.5)) * cell.x;
    float wide = mix(0.55, 0.95, close);
    vec2 off = vec2(side + wide * 0.4, side - wide * 0.8) / wide;

    return exp(-off * off) * body * (0.25 + 0.75 * r.z * r.z) * shown(r.x, density);
}

/** Where a flake in this cell is from here, in pixels, with its luck. Returns how much of it shows. */
float flake(vec2 p, int layer, float density, out vec2 from, out vec3 r, out vec3 s)
{
    vec3 at = u_layers[layer];
    vec2 cell = u_cell * at.z;
    vec2 q = (p - at.xy) / cell;

    q.y += random(ivec2(int(floor(q.x)), 9), layer).x;

    ivec2 id = ivec2(floor(q));

    r = random(id, layer + 10);
    s = random(id, layer + 20);

    vec2 centre = vec2(0.5) + (s.xy - 0.5) * 0.4 + 0.1 * vec2(sin(u_time * (0.5 + r.y) + r.z * 40.0), cos(u_time * (0.4 + r.z) + r.y * 40.0));

    from = (fract(q) - centre) * cell;

    return shown(r.x, density);
}

vec2 turned(vec2 p, float angle)
{
    return vec2(cos(angle) * p.x + sin(angle) * p.y, cos(angle) * p.y - sin(angle) * p.x);
}

/** Eddies in the air, so flakes swirl past each other instead of falling as one sheet. */
vec2 eddy(vec2 p)
{
    vec2 q = p - u_ground;

    return vec2(sin(q.y / 130.0 + u_time * 0.5) + 0.5 * sin(q.y / 57.0 - u_time * 0.8), 0.7 * sin(q.x / 160.0 - u_time * 0.4)) * 11.0;
}

void main()
{
    vec2 p = vec2(gl_FragCoord.x, u_size.y * u_scale - gl_FragCoord.y) / u_scale;
    vec4 c = vec4(0.0);
    float strong = u_amount * u_amount;
    float thin = min(1.0, u_amount * 2.0);
    vec2 from;
    vec3 r;
    vec3 s;

    if (u_kind == 0)
    {
        // Rain, in gusts that sweep over, with drops splashing where they land.
        vec2 q = vec2(p.x + p.y * 0.17, p.y);
        float gust = billows(q);
        // The rain too fine to tell apart, in the gusts.
        float combed = noise((q - u_veil.xy) / u_veil.zw * vec2(60.0, 6.0), 7);

        c = over(c, vec3(0.66, 0.74, 0.83), smoothstep(0.35, 0.85, gust) * (0.5 + combed) * (0.08 * thin + 0.3 * strong));

        for (int ring = 0; ring < 2; ring++)
        {
            float size = ring == 0 ? 27.0 : 41.0;
            vec2 g = (p - u_ground) / size + float(ring) * 0.5;
            ivec2 id = ivec2(floor(g));
            vec3 luck = random(id, 30 + ring);
            float turns = mod(u_time * (1.8 + luck.y * 0.8) + luck.x, 256.0);
            float age = fract(turns);

            r = random(id, 40 + ring + int(turns) * 2);

            if (r.x > u_amount * 0.9)
                continue;

            vec2 spot = (fract(g) - 0.32 - 0.36 * r.yz) * size;
            float away = length(spot);
            float open = 0.5 + sqrt(age) * size * (0.07 + 0.1 * luck.z);
            // Broken up, as a splash is never a clean ring.
            float torn = 0.6 + 0.4 * sin(atan(spot.y, spot.x) * 3.0 + luck.z * 40.0);
            float fade = (1.0 - age) * (1.0 - age) * shown(r.x, u_amount * 0.9);

            c = over(c, vec3(0.1, 0.15, 0.24), (1.0 - smoothstep(0.4, 2.6, abs(away - open - 0.8))) * fade * 0.22);
            c = over(c, vec3(0.86, 0.93, 1.0), (1.0 - smoothstep(0.1, 1.4, abs(away - open))) * fade * torn * 0.5);
        }

        // One slow curve over the whole screen, as rain does not sway.
        float bend = 34.0 * sin(p.y / 620.0 + p.x / 1100.0 + u_time * 0.15);

        for (int layer = 0; layer < u_count; layer++)
        {
            float close = float(layer) / float(u_count - 1);
            float leaning = (fract(float(layer) * 0.618) - 0.5) * 0.05;
            vec2 drop = raindrop(q + vec2(bend + p.y * leaning, 0.0), layer, u_amount * (0.6 + gust * 0.8), close);

            c = over(c, vec3(0.07, 0.12, 0.2), drop.y * mix(0.1, 0.2, close));
            c = over(c, vec3(0.9, 0.96, 1.0), drop.x * mix(0.35, 0.6, close));
        }
    }
    else if (u_kind == 1)
    {
        // Snow, from specks far off to big flakes right in front, out of focus.
        vec2 air = eddy(p);

        c = over(c, vec3(0.93, 0.96, 1.0), smoothstep(0.3, 0.85, billows(p)) * (0.06 * thin + 0.44 * strong) + u_storm * 0.28);

        // A storm has every flake twice, from so many cells on that no screen shows the same two.
        int passes = u_storm > 0.0 ? u_count * 2 : u_count;

        for (int each = 0; each < passes; each++)
        {
            bool again = each >= u_count;
            int layer = again ? each - u_count : each;
            float scale = u_layers[layer].z;
            float seen = flake(p + air * scale + (again ? 97.5 * u_cell * scale : vec2(0.0)), layer, again ? u_storm : u_amount, from, r, s);

            if (seen <= 0.0)
                continue;

            float near = smoothstep(1.1, 2.6, scale);
            float radius = (1.7 + 1.9 * s.z * s.z) * scale;
            // A speck under a pixel is drawn bigger but fainter, or it would flicker as it moves.
            float wide = max(radius, 1.0);

            // A touch drawn out along the wind, any more and it looks like rain.
            from = turned(from, ${Math.atan2(gale.y, gale.x).toFixed(4)}) * mix(vec2(1.0), vec2(0.9, 1.2), u_storm);

            vec2 q = turned(from, (u_time * (r.y - 0.5) + r.z * 9.0) * step(u_storm, 0.0));
            float angle = atan(q.y, q.x);
            // A clump of crystals, so never quite round.
            float lump = 1.0 + 0.09 * sin(angle * 3.0 + s.x * 20.0) + 0.07 * sin(angle * 5.0 + s.y * 30.0);
            float away = length(q * vec2(1.0, 1.0 + 0.4 * s.x)) / (wide * lump);

            seen *= radius / wide;
            c = over(c, vec3(0.16, 0.22, 0.34), exp(-away * away * 0.35) * seen * mix(0.22, 0.08, near));
            c = over(c, vec3(0.98, 0.99, 1.0), exp(-pow(away, mix(3.0, 2.0, near))) * seen * mix(0.95, 0.5, near));
        }
    }
    else if (u_kind == 2)
    {
        // Ash: thin flakes, charred to pale, turning over in the smoke, and a few embers that still glow.
        vec2 air = eddy(p);

        c = over(c, vec3(0.25, 0.22, 0.21), smoothstep(0.3, 0.85, billows(p)) * (0.08 * thin + 0.5 * strong));

        for (int layer = 0; layer < u_count; layer++)
        {
            float scale = u_layers[layer].z;
            float seen = flake(p + air * scale, layer, u_amount, from, r, s);

            if (seen <= 0.0)
                continue;

            if (r.z > 0.86)
            {
                float heat = 0.55 + 0.3 * sin(u_time * (2.0 + r.y * 3.0) + r.y * 60.0) + 0.15 * sin(u_time * 11.0 + r.y * 90.0);
                float away = length(from) / scale;

                c += vec4(1.0, 0.3, 0.05, 0.3) * (exp(-away * away * 0.035) * 0.22 + exp(-away * away * 0.25) * 0.4) * heat * seen;
                c = over(c, vec3(1.0, 0.5 + 0.35 * heat, 0.2 + 0.25 * heat), exp(-away * away * 1.3) * (0.4 + 0.6 * heat) * seen);
                continue;
            }

            vec2 q = turned(from, r.y * 6.3 + u_time * (r.z - 0.4));

            // Seen from the side as it turns over, and longer than wide.
            q.x /= 0.25 + 0.75 * abs(cos(u_time * (0.6 + r.y) + r.y * 30.0));
            q.y *= 1.2 + 0.8 * s.y;

            float angle = atan(q.y, q.x);
            float radius = (1.8 + 2.6 * s.z * s.z) * scale;
            float wide = max(radius, 1.0);
            float away = length(q) / (wide * (1.0 + 0.2 * sin(angle * 2.0 + r.y * 20.0) + 0.14 * sin(angle * 5.0 + r.y * 50.0)));
            float near = smoothstep(1.0, 2.0, scale);
            vec3 tone = mix(vec3(0.15, 0.14, 0.14), vec3(0.72, 0.7, 0.68), s.x);

            seen *= radius / wide;
            c = over(c, vec3(0.08), exp(-away * away * 0.35) * seen * 0.15);
            c = over(c, tone * (1.0 + 0.25 * sin(q.x * 1.4 / scale + s.y * 9.0)), exp(-pow(away, mix(4.0, 2.5, near))) * seen * mix(0.92, 0.7, near));
        }
    }
    else if (u_kind == 3)
    {
        // Sand: long sheets racing over the ground, and grains streaking through them.
        vec2 q = vec2(p.y - p.x * 0.1, p.x);

        q.x += (noise(vec2(q.y, q.x) / 170.0 + u_time * 0.35, 6) - 0.5) * 34.0;

        float sheet = billows(q);
        float ridge = smoothstep(0.42, 0.78, sheet);
        vec2 fine = (q - u_veil.xy) / u_veil.zw;
        // The dust in it, combed out long by the wind.
        float combed = noise(fine * vec2(30.0, 5.0), 7) * 0.6 + noise(fine * vec2(60.0, 9.0), 8) * 0.4;

        c = over(c, mix(vec3(0.68, 0.51, 0.31), vec3(0.93, 0.8, 0.58), ridge * 0.6 + combed * 0.4), (0.25 + 0.75 * ridge) * (0.55 + 0.9 * combed) * (0.16 * thin + 0.6 * strong));

        for (int layer = 0; layer < u_count; layer++)
        {
            vec2 line = streak(q, layer, u_amount * (0.35 + sheet * 1.1), 0.5);

            c = over(c, vec3(0.36, 0.23, 0.1), line.y * 0.18);
            c = over(c, vec3(0.97, 0.86, 0.65), line.x * 0.5);
        }
    }
    else
    {
        // Fireflies, each lighting up at once and dying down slowly as it wanders.
        // Most are dark at any moment, so a few are there even at the least.
        float crowd = 0.12 + u_amount * 0.75;

        for (int layer = 0; layer < u_count; layer++)
        {
            vec3 at = u_layers[layer];
            vec2 cell = u_cell * at.z;
            vec2 q = (p - at.xy) / cell;
            ivec2 home = ivec2(floor(q));

            // They roam and glow past their own cell, so the ones around count too.
            for (int near = 0; near < 9; near++)
            {
                ivec2 id = home + ivec2(near % 3, near / 3) - 1;

                r = random(id, layer + 10);
                s = random(id, layer + 20);

                if (r.x > crowd)
                    continue;

                float own = u_time * (0.35 + 0.3 * r.y);
                vec2 centre = vec2(id) + 0.2 + 0.6 * s.xy + 0.24 * vec2(sin(own + r.z * 40.0) + 0.4 * sin(own * 2.7 + r.y * 9.0), cos(own * 0.8 + r.y * 40.0) + 0.4 * cos(own * 2.1 + r.z * 9.0));
                float away = length((q - centre) * cell);
                float turn = fract(u_time * (0.16 + 0.12 * s.z) + s.z * 40.0);
                float lit = smoothstep(0.0, 0.1, turn) * (1.0 - smoothstep(0.15, 0.75, turn)) * shown(r.x, crowd);
                float edge = max(0.0, 1.0 - away / (40.0 * at.z));
                float halo = edge * edge / (1.0 + away * away / (28.0 * at.z));

                // A little dusk around it, or its light would be lost on a pale map.
                c = over(c, vec3(0.1, 0.11, 0.03), edge * edge * lit * 0.22);
                c += vec4(0.88, 0.8, 0.2, 0.3) * (halo * 0.75 + edge * edge * 0.12) * lit;
                c = over(c, vec3(1.0, 0.98, 0.72), exp(-away * away / (2.2 * at.z)) * lit);
            }
        }
    }

    // A grain finer than a colour step, or the veils would show bands.
    colour = min(c + (random(ivec2(gl_FragCoord.xy), 50).x - 0.5) / 255.0 * c.a, 1.0);
}`;

const uniformNames = ['u_kind', 'u_size', 'u_scale', 'u_time', 'u_amount', 'u_storm', 'u_cell', 'u_count', 'u_layers', 'u_veil', 'u_ground'] as const;

export interface WeatherView
{
    /** Keeps the weather over the same ground as the map is panned. */
    follow: (camera: Camera) => void;
    /** How much of it there is, see cleanIntensity in content/weather.ts. */
    setIntensity: (intensity: number) => void;
    destroy: () => void;
}

/**
 * Plays the weather on a canvas that fills the screen, until destroyed. The browser gives a hidden
 * tab no frames, so it stops there by itself, and everything follows from the clock, so nothing has
 * to catch up after. Null where the browser has no WebGL2.
 */
export function createWeather(canvas: HTMLCanvasElement, kind: Weather): WeatherView | null
{
    // Its last frame is kept, to fade out once it is taken off, see useLeaving in Shell.tsx.
    const gl = canvas.getContext('webgl2', { antialias: false, depth: false, preserveDrawingBuffer: true });

    if (!gl)
        return null;

    const { cell, layers, veil } = looks[kind];
    const started = performance.now();
    const drift = { x: 0, y: 0 };
    let program: WebGLProgram | null = null;
    let uniforms: Record<(typeof uniformNames)[number], WebGLUniformLocation | null> | null = null;
    let intensity = defaultIntensity;
    let last: Camera | null = null;
    let width = 0;
    let height = 0;
    let frame = 0;
    let drawnAt = 0;
    let blown = 0;

    const prepare = async () =>
    {
        const made = await programOf(gl, vertexSource, fragmentSource);

        program = made;
        uniforms = made && Object.fromEntries(uniformNames.map((name) => [name, gl.getUniformLocation(made, name)])) as typeof uniforms;
    };

    const draw = (time: number) =>
    {
        frame = requestAnimationFrame(draw);

        // A little early counts, or a 60 Hz screen would skip every other frame.
        if (!uniforms || width === 0 || time - drawnAt < 1000 / weatherFps - 4)
            return;

        // From ten minutes in, so it starts in full flow.
        const seconds = 600 + (time - started) / 1000;
        // Snow from half on turns into a storm.
        const storm = kind === 'snow' ? Math.max(0, intensity * 2 - 1) : 0;

        // Added up, as the wind comes in gusts and the slider changes it, and nothing may jump.
        blown += storm * (0.8 + 0.2 * Math.sin(seconds * 0.9)) * (time - drawnAt) / 1000;
        drawnAt = time;

        const blownBy = (scale: number) =>
        {
            const far = blown * (gale.all + gale.close * scale);

            return { x: drift.x + far * gale.x, y: drift.y + far * gale.y };
        };

        const placed = layers.flatMap((layer) => [...shiftOf(kind, { ...layer, cell: [cell[0] * layer.scale, cell[1] * layer.scale] }, seconds, blownBy(layer.scale)), layer.scale]);

        // Each time, as React's strict mode has two views make one on the same canvas.
        gl.useProgram(program);
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.uniform1i(uniforms.u_kind, kinds.indexOf(kind));
        gl.uniform2f(uniforms.u_size, width, height);
        gl.uniform1f(uniforms.u_scale, canvas.height / height);
        gl.uniform1f(uniforms.u_time, seconds);
        gl.uniform1f(uniforms.u_amount, intensity);
        gl.uniform1f(uniforms.u_storm, storm);
        gl.uniform2fv(uniforms.u_cell, cell);
        gl.uniform1i(uniforms.u_count, layers.length);
        gl.uniform3fv(uniforms.u_layers, placed);
        gl.uniform4f(uniforms.u_veil, ...shiftOf(kind, veil, seconds, blownBy(0.6)), ...veil.cell);
        gl.uniform2f(uniforms.u_ground, drift.x, drift.y);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        // Only now does it fade in, see .ttrpg-weather in styles/ttrpg.css.
        canvas.dataset.ready = '';
    };

    const observer = new ResizeObserver(() =>
    {
        width = canvas.clientWidth;
        height = canvas.clientHeight;

        const scale = Math.min(maxDpr, window.devicePixelRatio || 1, Math.sqrt(maxPixels / Math.max(1, width * height)));

        canvas.width = Math.round(width * scale);
        canvas.height = Math.round(height * scale);
    });

    // A phone may take the graphics away from a page in the background, and give them back after.
    canvas.addEventListener('webglcontextlost', (event) => event.preventDefault());
    canvas.addEventListener('webglcontextrestored', () => void prepare());
    void prepare();
    observer.observe(canvas);
    frame = requestAnimationFrame(draw);

    return {
        follow: (camera) =>
        {
            // By how far the ground in the middle of the screen moved, so a zoom leaves it be.
            const middle = { x: width / 2, y: height / 2 };
            const moved = last ? toScreen(camera, toWorld(last, middle)) : middle;

            drift.x += moved.x - middle.x;
            drift.y += moved.y - middle.y;
            last = camera;
        },
        setIntensity: (next) =>
        {
            intensity = next;
        },
        destroy: () =>
        {
            cancelAnimationFrame(frame);
            observer.disconnect();
            // A browser keeps only a few of these, so it goes back once it has faded out. Not while the
            // canvas is still on the page, as React's strict mode starts a second view on it.
            setTimeout(() =>
            {
                if (!canvas.isConnected)
                    gl.getExtension('WEBGL_lose_context')?.loseContext();

            }, 1000);
        },
    };
}
