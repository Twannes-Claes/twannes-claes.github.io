import type { Point, Weather } from '../types';

import { defaultIntensity } from '../content/weather.ts';
import { toScreen, toWorld, type Camera } from './camera.ts';
import { programOf } from './shader.ts';

/*
 * The weather over a map, see Weather in types.ts, drawn by a fragment shader on a canvas of its own
 * over the map's, so the map never redraws for it, see components/MapCanvas.tsx. It knows nothing of
 * walls or fog and falls the same everywhere, so it never hints at what is unexplored. Each weather
 * is a few layers of cells, far to near, with at most one drop or flake in a cell, over a drifting
 * veil. So it costs the same whatever the intensity, and a screen without WebGL2 goes without.
 */

/** Frames a second, enough for something this soft, and half the work on a phone. */
const weatherFps = 30;

/** Sharper than this costs a phone pixels nobody sees, and the most it ever draws, as each pixel costs. */
const maxDpr = 1.5;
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
        cell: [22, 190],
        layers: [0.5, 0.65, 0.85, 1.1, 1.5].map((scale) => ({ scale, across: 0, along: 420 + scale * 780 })),
        veil: { cell: [150, 420], across: 20, along: 700 },
        breeze: 0,
    },
    snow: {
        cell: [58, 58],
        layers: [0.4, 0.55, 0.8, 1.15, 1.6, 2.5].map((scale) => ({ scale, across: 6 + scale * 10, along: 18 + scale * 48 })),
        veil: { cell: [300, 220], across: 34, along: 26 },
        breeze: 70,
    },
    ash: {
        cell: [66, 66],
        layers: [0.5, 0.7, 1, 1.4, 2].map((scale) => ({ scale, across: 14 + scale * 16, along: 10 + scale * 26 })),
        veil: { cell: [280, 220], across: 26, along: 10 },
        breeze: 60,
    },
    sand: {
        cell: [15, 120],
        layers: [0.5, 0.7, 0.95, 1.3, 1.8].map((scale) => ({ scale, across: 0, along: 500 + scale * 620 })),
        veil: { cell: [120, 520], across: 14, along: 520 },
        breeze: 24,
    },
    fireflies: {
        cell: [120, 120],
        layers: [0.75, 1.2].map((scale) => ({ scale, across: 0, along: 0 })),
        veil: { cell: [320, 320], across: 5, along: 4 },
        breeze: 0,
    },
};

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

// Every drop and flake has a darker or paler edge, so it reads on a pale map and a dark one alike.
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

/** A drop or grain in flight: round at its head, thin at its tail. The line, and its edge. */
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
    float off = abs(f.x - 0.25 - 0.5 * r.y) * cell.x;
    float half_ = width * at.z * (1.0 - tail * 0.6);

    return vec2(1.0 - smoothstep(half_ * 0.4, half_ + 0.7, off), 1.0 - smoothstep(half_, half_ + 1.8, off)) * body * (0.6 + 0.4 * r.z);
}

/** Where a flake in this cell is from here, in pixels, with its luck. False for an empty cell. */
bool flake(vec2 p, int layer, float density, out vec2 from, out vec3 r, out vec3 s)
{
    vec3 at = u_layers[layer];
    vec2 cell = u_cell * at.z;
    vec2 q = (p - at.xy) / cell;

    q.y += random(ivec2(int(floor(q.x)), 9), layer).x;

    ivec2 id = ivec2(floor(q));

    r = random(id, layer + 10);
    s = random(id, layer + 20);

    vec2 centre = vec2(0.5) + (s.xy - 0.5) * 0.36 + 0.1 * vec2(sin(u_time * (0.5 + r.y) + r.z * 40.0), cos(u_time * (0.4 + r.z) + r.y * 40.0));

    from = (fract(q) - centre) * cell;

    return r.x <= density;
}

vec2 turned(vec2 p, float angle)
{
    return vec2(cos(angle) * p.x + sin(angle) * p.y, cos(angle) * p.y - sin(angle) * p.x);
}

/** How far from a drawn out snowflake, six arms with two twigs each. */
float crystal(vec2 p, float radius)
{
    float angle = mod(atan(p.y, p.x), 1.0471976) - 0.5235988;
    vec2 q = length(p) * vec2(cos(angle), abs(sin(angle)));
    float arm = length(vec2(q.x - clamp(q.x, 0.0, radius), q.y));
    vec2 twig = q - vec2(radius * 0.5, 0.0);
    float along = clamp(dot(twig, vec2(0.6, 0.8)), 0.0, radius * 0.36);

    return min(arm, length(twig - vec2(0.6, 0.8) * along));
}

void main()
{
    vec2 p = vec2(gl_FragCoord.x, u_size.y * u_scale - gl_FragCoord.y) / u_scale;
    vec4 c = vec4(0.0);
    float strong = u_amount * u_amount;
    vec2 from;
    vec3 r;
    vec3 s;

    if (u_kind == 0)
    {
        // Rain, in gusts that sweep over, with drops splashing where they land.
        vec2 q = vec2(p.x + p.y * 0.17, p.y);
        float gust = billows(q);

        c = over(c, vec3(0.66, 0.74, 0.83), smoothstep(0.35, 0.85, gust) * (0.05 + 0.3 * strong));

        for (int ring = 0; ring < 2; ring++)
        {
            float size = ring == 0 ? 34.0 : 52.0;
            vec2 g = (p - u_ground) / size + float(ring) * 0.5;
            ivec2 id = ivec2(floor(g));
            vec3 luck = random(id, 30 + ring);
            float turns = mod(u_time * (1.3 + luck.y * 0.6) + luck.x, 256.0);
            float age = fract(turns);

            r = random(id, 40 + ring + int(turns) * 2);

            if (r.x > u_amount * 0.9)
                continue;

            float away = length((fract(g) - 0.32 - 0.36 * r.yz) * size);
            float open = 1.0 + age * size * 0.26;
            float fade = (1.0 - age) * (1.0 - age);

            c = over(c, vec3(0.1, 0.15, 0.24), (1.0 - smoothstep(0.8, 2.4, abs(away - open))) * fade * 0.4);
            c = over(c, vec3(0.86, 0.93, 1.0), (1.0 - smoothstep(0.2, 1.3, abs(away - open))) * fade * 0.85);
            c = over(c, vec3(0.92, 0.97, 1.0), (1.0 - smoothstep(0.6, 2.0, away)) * (1.0 - smoothstep(0.0, 0.25, age)) * 0.9);
        }

        for (int layer = 0; layer < u_count; layer++)
        {
            float close = float(layer) / float(u_count - 1);
            vec2 line = streak(q, layer, u_amount * (0.75 + gust * 0.5), 0.85) * (0.5 + 0.4 * close);

            c = over(c, vec3(0.1, 0.15, 0.24), line.y * 0.4);
            c = over(c, vec3(0.83, 0.9, 0.98), line.x);
        }
    }
    else if (u_kind == 1)
    {
        // Snow, from specks far off to big soft flakes right in front, some drawn out in the middle.
        c = over(c, vec3(0.93, 0.96, 1.0), smoothstep(0.3, 0.85, billows(p)) * (0.04 + 0.46 * strong));

        for (int layer = 0; layer < u_count; layer++)
        {
            if (!flake(p, layer, u_amount, from, r, s))
                continue;

            float scale = u_layers[layer].z;
            bool soft = scale > 2.0;
            float radius = (1.6 + 1.6 * s.z) * scale * (soft ? 1.5 : 1.0);
            float away;

            if (scale > 0.7 && !soft && r.z > 0.45)
            {
                radius *= 2.1;
                away = crystal(turned(from, u_time * (r.y - 0.5) + r.z * 9.0), radius) - 0.35 * scale;
            }
            else
                away = length(from) - radius * (soft ? 0.2 : 0.75);

            c = over(c, vec3(0.16, 0.22, 0.34), (1.0 - smoothstep(0.0, 2.0 + scale * 0.6, away)) * (soft ? 0.12 : 0.34));
            c = over(c, vec3(0.98, 0.99, 1.0), (1.0 - smoothstep(soft ? 0.0 : -0.3, soft ? radius * 0.9 : 0.8, away)) * (soft ? 0.5 : 0.94));
        }
    }
    else if (u_kind == 2)
    {
        // Ash: thin dark flakes turning over in the smoke, and embers that still glow.
        c = over(c, vec3(0.25, 0.22, 0.21), smoothstep(0.3, 0.85, billows(p)) * (0.06 + 0.52 * strong));

        for (int layer = 0; layer < u_count; layer++)
        {
            if (!flake(p, layer, u_amount, from, r, s))
                continue;

            float scale = u_layers[layer].z;

            if (r.z > 0.72)
            {
                float heat = 0.6 + 0.4 * sin(u_time * (2.0 + r.y * 3.0) + r.y * 60.0);
                float away = length(from);
                float glow = 1.0 - smoothstep(0.0, 15.0 * scale, away);

                c += vec4(1.0, 0.36, 0.07, 0.25) * glow * glow * heat * 0.75;
                c = over(c, vec3(1.0, 0.72 + 0.2 * heat, 0.4), (1.0 - smoothstep(0.5 * scale, 1.2 * scale + 0.5, away)) * (0.6 + 0.4 * heat));
                continue;
            }

            vec2 q = turned(from, r.y * 6.3 + u_time * (r.z - 0.35));

            q.x /= 0.3 + 0.7 * abs(cos(u_time * (0.6 + r.y) + r.y * 30.0));

            float angle = atan(q.y, q.x);
            float away = length(q) - (1.3 + 1.9 * s.z) * scale * (0.8 + 0.16 * sin(angle * 3.0 + r.y * 20.0) + 0.1 * sin(angle * 5.0 + r.y * 50.0));

            c = over(c, vec3(0.9, 0.87, 0.84), (1.0 - smoothstep(0.2, 1.9, away)) * 0.42);
            c = over(c, mix(vec3(0.2, 0.18, 0.17), vec3(0.42, 0.39, 0.37), s.x), (1.0 - smoothstep(-0.4, 0.7, away)) * 0.94);
        }
    }
    else if (u_kind == 3)
    {
        // Sand: long sheets racing over the ground, and grains streaking through them.
        vec2 q = vec2(p.y - p.x * 0.1, p.x);

        q.x += (noise(vec2(q.y, q.x) / 170.0 + u_time * 0.35, 6) - 0.5) * 34.0;

        float sheet = billows(q);
        float ridge = smoothstep(0.42, 0.78, sheet);

        c = over(c, mix(vec3(0.66, 0.47, 0.26), vec3(0.93, 0.78, 0.52), ridge), (0.25 + 0.75 * ridge) * (0.14 + 0.62 * strong));

        for (int layer = 0; layer < u_count; layer++)
        {
            vec2 line = streak(q, layer, u_amount * (0.55 + sheet * 0.8), 0.8);

            c = over(c, vec3(0.36, 0.23, 0.1), line.y * 0.35);
            c = over(c, vec3(0.99, 0.88, 0.64), line.x * 0.8);
        }
    }
    else
    {
        // Fireflies, each glowing up and going dark in its own time as it wanders.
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

                if (r.x > u_amount * 0.85)
                    continue;

                float own = u_time * (0.35 + 0.3 * r.y);
                vec2 centre = vec2(id) + 0.2 + 0.6 * s.xy + 0.24 * vec2(sin(own + r.z * 40.0) + 0.4 * sin(own * 2.7 + r.y * 9.0), cos(own * 0.8 + r.y * 40.0) + 0.4 * cos(own * 2.1 + r.z * 9.0));
                float away = length((q - centre) * cell);
                float lit = smoothstep(-0.35, 0.8, sin(u_time * (0.7 + 0.5 * s.z) + s.z * 40.0));
                float halo = max(0.0, 1.0 - away / (46.0 * at.z));

                halo *= halo;
                c += vec4(0.95, 0.8, 0.22, 0.35) * (halo * halo * 0.8 + halo * 0.14) * lit;
                c = over(c, vec3(0.2, 0.17, 0.03), (1.0 - smoothstep(1.6 * at.z, 3.6 * at.z, away)) * lit * 0.45);
                c = over(c, vec3(1.0, 0.98, 0.76), (1.0 - smoothstep(0.9 * at.z, 2.3 * at.z, away)) * lit);
            }
        }
    }

    // A grain finer than a colour step, or the veils would show bands.
    colour = min(c + (random(ivec2(gl_FragCoord.xy), 50).x - 0.5) / 255.0 * c.a, 1.0);
}`;

const uniformNames = ['u_kind', 'u_size', 'u_scale', 'u_time', 'u_amount', 'u_cell', 'u_count', 'u_layers', 'u_veil', 'u_ground'] as const;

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
    let uniforms: Record<(typeof uniformNames)[number], WebGLUniformLocation | null> | null = null;
    let intensity = defaultIntensity;
    let last: Camera | null = null;
    let width = 0;
    let height = 0;
    let frame = 0;
    let drawnAt = 0;

    const prepare = () =>
    {
        const program = programOf(gl, vertexSource, fragmentSource);

        uniforms = program && Object.fromEntries(uniformNames.map((name) => [name, gl.getUniformLocation(program, name)])) as typeof uniforms;
    };

    const draw = (time: number) =>
    {
        frame = requestAnimationFrame(draw);

        // A little early counts, or a 60 Hz screen would wait for every third frame.
        if (!uniforms || width === 0 || time - drawnAt < 1000 / weatherFps - 4)
            return;

        drawnAt = time;

        // From ten minutes in, so it starts in full flow.
        const seconds = 600 + (time - started) / 1000;
        const placed = layers.flatMap((layer) => [...shiftOf(kind, { ...layer, cell: [cell[0] * layer.scale, cell[1] * layer.scale] }, seconds, drift), layer.scale]);

        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.uniform1i(uniforms.u_kind, kinds.indexOf(kind));
        gl.uniform2f(uniforms.u_size, width, height);
        gl.uniform1f(uniforms.u_scale, canvas.height / height);
        gl.uniform1f(uniforms.u_time, seconds);
        gl.uniform1f(uniforms.u_amount, intensity);
        gl.uniform2fv(uniforms.u_cell, cell);
        gl.uniform1i(uniforms.u_count, layers.length);
        gl.uniform3fv(uniforms.u_layers, placed);
        gl.uniform4f(uniforms.u_veil, ...shiftOf(kind, veil, seconds, drift), ...veil.cell);
        gl.uniform2f(uniforms.u_ground, drift.x, drift.y);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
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
    canvas.addEventListener('webglcontextrestored', prepare);
    prepare();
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
