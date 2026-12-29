/*
 * The moving world behind the page: light, clouds, far islands and a floor from a small shader, with
 * bubbles, leaves or sparks drifting over it. Each element has its own colours, and changing to
 * another glides. Kept out of React, because it draws every frame.
 */

type Drift = 'bubbles' | 'leaves' | 'wind' | 'sparks';

interface Look
{
    /** The far dark, the light and the mist on the floor. */
    colours: [string, string, string];
    drift?: Drift;
}

const worlds: Record<string, Look> = {
    Magic: { colours: ['24104f', 'b98cff', '6a3fae'] },
    Tech: { colours: ['3a2210', 'ffc76b', 'a8692c'] },
    Water: { colours: ['0a1c6b', '49c8ff', '3f9a8c'], drift: 'bubbles' },
    Fire: { colours: ['57080f', 'ff8a2a', 'b32a10'] },
    Earth: { colours: ['2c1c12', 'e8b878', '8a5f38'] },
    Air: { colours: ['1c5f9e', 'd8f2ff', '8cc4e8'], drift: 'wind' },
    Life: { colours: ['0a3a2c', 'c2f078', '3f8a3a'], drift: 'leaves' },
    Undead: { colours: ['14162a', '9aa8d8', '4a5078'] },
    Light: { colours: ['5e4416', 'fff0a8', 'c89a3a'] },
    Dark: { colours: ['0d0820', '8a6be0', '35235e'] },
    Kaos: { colours: ['2a0620', 'ff5cc0', '7a1a5c'] },
    Items: { colours: ['3a1a10', 'ffb27a', '9a5236'] },
};

/** Behind the cards, and for a figure without an element. */
const plainWorld: Look = { colours: ['0c2470', '8cc8ff', '3f6cc0'] };

/** Behind the password, the dark blue of the portal screen in the games. */
const lockedWorld: Look = { colours: ['0a1a33', '4f9fc8', '1c5a66'] };

const vertexShader = 'attribute vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }';

const fragmentShader = `
precision highp float;
uniform vec2 size, look;
uniform float time, burst, ground;
uniform vec3 deep, light, mist;

float hash(vec2 p)
{
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
}

float noise(vec2 p)
{
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3. - 2. * f);
    return mix(
        mix(hash(i), hash(i + vec2(1, 0)), f.x),
        mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x),
        f.y
    );
}

float cloud(vec2 p)
{
    float strength = .5, sum = 0.;
    for (int i = 0; i < 5; i++)
    {
        sum += strength * noise(p);
        p = p * 2.03 + 7.;
        strength *= .5;
    }
    return sum;
}

// A floating island: a low hill on top, a ragged cone of rock below.
float island(vec2 p, float seed)
{
    float side = 1. - abs(p.x);
    float top = .1 + .16 * noise(vec2(p.x * 3. + seed, 1.)) * side;
    float under = pow(max(side, 0.), .8) * (.55 + .7 * noise(vec2(p.x * 5. + seed, 9.)));
    return smoothstep(0., .06, side) * smoothstep(.03, 0., p.y - top) * smoothstep(-.03, 0., p.y + under);
}

void main()
{
    vec2 u = gl_FragCoord.xy / size;
    float wide = size.x / size.y;
    vec2 q = vec2((u.x - .5) * wide, u.y);
    vec2 far = q - look * vec2(.015, -.008);
    q -= look * vec2(.03, -.015);
    float horizon = ground + .11;

    vec3 c = mix(deep, mix(deep, light, .42), smoothstep(.35, 1.1, u.y));
    c += light * .10 * cloud(vec2(q.x * 1.3 + time * .02, q.y * 2.4 - time * .012)) * smoothstep(.3, .8, u.y);

    float spread = min(wide, 1.7);
    float bob = sin(time * .35) * .006;
    vec3 haze = mix(deep, light, .34);
    c = mix(c, haze, .55 * island((far - vec2(-.36 * spread, .73 + bob)) / .15, 3.));
    c = mix(c, haze, .42 * island((far - vec2(.31 * spread, .82 - bob)) / .1, 11.));
    c = mix(c, haze, .3 * island((far - vec2(.43 * spread, .66 + bob * .5)) / .06, 23.));

    vec2 l = q - vec2(-.12, 1.28);
    float angle = l.x / -l.y;
    float rays = noise(vec2(angle * 7. + time * .09, 1.)) * .6 + noise(vec2(angle * 17. - time * .13, 5.)) * .4;
    c += light * pow(rays, 2.3) * smoothstep(1.35, .15, length(l)) * smoothstep(1.2, .0, abs(angle));
    c += light * .5 * exp(-7. * length((q - vec2(-.12, 1.08)) * vec2(.55, 1.)));

    float below = horizon - q.y;
    if (below > 0.)
    {
        float depth = .16 / (below + .02);
        float f = cloud(vec2(q.x * depth * 2.2, depth * 2.6) + vec2(time * .05, time * .09));
        vec3 floor = mix(mist * .45, mix(mist, light, .35), f * f * 1.5) * mix(1., .45, smoothstep(.12, .5, below));
        c = mix(c, floor, smoothstep(0., .12, below));
    }

    float bank = cloud(vec2(q.x * 1.8 - time * .05, q.y * 5. + time * .02));
    c = mix(c, mix(mist, light, .3), bank * .85 * exp(-pow((q.y - horizon) * 7.5, 2.)));

    float ring = length((q - vec2(0., ground)) * vec2(1., 3.4));
    c += (light * .6 + .35) * exp(-ring * ring * 9.) * (.75 + .08 * sin(time * 1.4));
    c += light * exp(-abs(ring - burst * .7) * 14.) * max(0., 1. - burst * .9) * step(0., burst);

    c *= 1. - .7 * pow(length((u - .5) * vec2(1., .9)), 2.);
    c += (hash(gl_FragCoord.xy + time) - .5) * .012;
    gl_FragColor = vec4(c, 1.);
}`;

/** A hex colour as the shader takes it. */
function rgb(hex: string): number[]
{
    return [0, 2, 4].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255);
}

let world = lockedWorld;
/** How high the floor under the figure is, from the bottom of the screen, 0 to 1. */
let ground = 0.36;
/** Seconds since the last landing, below zero while the figure is still falling. */
let burst = 9;
/** Draws one frame when nothing moves, see startWorld. */
let redraw: (() => void) | undefined;

/** Glides to an element's world. "locked" is the dark one behind the password. */
export function showWorld(name: string)
{
    world = name === 'locked' ? lockedWorld : (worlds[name] ?? plainWorld);
    redraw?.();
}

/** Puts the light under a figure and sends a ring over the floor when it lands. */
export function landOn(height: number, delay: number)
{
    ground = height;
    burst = -delay;
    redraw?.();
}

function compile(gl: WebGLRenderingContext): WebGLProgram
{
    const program = gl.createProgram();
    const sources: [number, string][] = [
        [gl.VERTEX_SHADER, vertexShader],
        [gl.FRAGMENT_SHADER, fragmentShader],
    ];

    for (const [type, source] of sources)
    {
        const shader = gl.createShader(type)!;

        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        gl.attachShader(program, shader);
    }

    gl.linkProgram(program);
    gl.useProgram(program);

    // One triangle that covers the whole screen.
    const corner = gl.getAttribLocation(program, 'p');

    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(corner);
    gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);

    return program;
}

interface Speck
{
    x: number;
    y: number;
    /** How near it is, which makes it bigger and faster. */
    near: number;
    phase: number;
}

function drawSpeck(pen: CanvasRenderingContext2D, speck: Speck, drift: Drift, colour: string, time: number)
{
    const size = speck.near * (drift === 'bubbles' ? 11 : 4);

    pen.globalAlpha = 0.25 + 0.4 * speck.near * (0.6 + 0.4 * Math.sin(time * 2 + speck.phase));
    pen.beginPath();

    if (drift === 'bubbles')
    {
        pen.strokeStyle = '#dff6ff';
        pen.lineWidth = 1.4;
        pen.arc(0, 0, size, 0, 7);
        pen.stroke();
        pen.fillStyle = '#fff';
        pen.beginPath();
        pen.ellipse(-size * 0.4, -size * 0.4, size * 0.22, size * 0.13, -0.8, 0, 7);
        pen.fill();
    }
    else if (drift === 'leaves')
    {
        pen.rotate(speck.phase + time * 0.8);
        pen.fillStyle = '#b7e05a';
        pen.ellipse(0, 0, size * 2.4, size, 0, 0, 7);
        pen.fill();
    }
    else
    {
        const glow = pen.createRadialGradient(0, 0, 0, 0, 0, size * 2.2);

        glow.addColorStop(0, '#fff');
        glow.addColorStop(0.35, `#${colour}`);
        glow.addColorStop(1, `#${colour}00`);
        pen.fillStyle = glow;
        pen.arc(0, 0, size * 2.2, 0, 7);
        pen.fill();
    }
}

/**
 * Starts drawing on the two canvases, and returns what stops it. With reduced motion it draws a
 * still, and a new one whenever the world changes.
 */
export function startWorld(back: HTMLCanvasElement, front: HTMLCanvasElement): () => void
{
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // Without WebGL the plain background from styles/base.css stays.
    const gl = back.getContext('webgl');
    const pen = front.getContext('2d')!;
    const program = gl && compile(gl);
    const spots = new Map(
        ['size', 'look', 'time', 'burst', 'ground', 'deep', 'light', 'mist'].map((name) => [
            name,
            gl && program && gl.getUniformLocation(program, name),
        ]),
    );
    const at = (name: string) => spots.get(name) ?? null;
    const colours = world.colours.map(rgb);
    const specks: Speck[] = Array.from({ length: window.innerWidth < 700 ? 16 : 30 }, () => ({
        x: Math.random(),
        y: Math.random(),
        near: 0.3 + Math.random() * 0.9,
        phase: Math.random() * 6.28,
    }));
    const pointer = { x: 0, y: 0 };
    const look = { x: 0, y: 0 };
    let floor = ground;
    let last = 0;
    let frame = 0;

    const resize = () =>
    {
        // Half size is enough for something this soft, and spares a phone.
        back.width = back.clientWidth / 2;
        back.height = back.clientHeight / 2;
        front.width = front.clientWidth;
        front.height = front.clientHeight;
        redraw?.();
    };

    const follow = (event: PointerEvent) =>
    {
        pointer.x = event.clientX / window.innerWidth - 0.5;
        pointer.y = event.clientY / window.innerHeight - 0.5;
    };

    const draw = (now: number) =>
    {
        const passed = Math.min(0.05, (now - last) / 1000);
        const time = still ? 20 : now / 1000;
        const ease = still ? 1 : Math.min(1, passed * 5);

        last = now;
        burst += passed;
        floor += (ground - floor) * ease;
        look.x += (pointer.x - look.x) * passed * 3;
        look.y += (pointer.y - look.y) * passed * 3;
        world.colours.map(rgb).forEach((goal, index) =>
            goal.forEach((value, part) =>
            {
                colours[index][part] += (value - colours[index][part]) * ease;
            }),
        );

        if (gl)
        {
            gl.viewport(0, 0, back.width, back.height);
            gl.uniform2f(at('size'), back.width, back.height);
            gl.uniform2f(at('look'), look.x, look.y);
            gl.uniform1f(at('time'), time);
            gl.uniform1f(at('burst'), still ? 9 : burst);
            gl.uniform1f(at('ground'), floor);
            gl.uniform3fv(at('deep'), colours[0]);
            gl.uniform3fv(at('light'), colours[1]);
            gl.uniform3fv(at('mist'), colours[2]);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
        }

        const drift = world.drift ?? 'sparks';
        const fall = drift === 'leaves' || drift === 'wind' ? 0.035 : -0.05;

        pen.clearRect(0, 0, front.width, front.height);

        for (const speck of specks)
        {
            // Off one edge and back in at the other.
            speck.y = (speck.y + fall * speck.near * passed + 1) % 1;
            speck.x = (speck.x + (drift === 'wind' ? 0.09 : 0) * speck.near * passed) % 1;

            const sway = Math.sin(time * 0.7 + speck.phase) * 0.012;

            pen.save();
            pen.translate(
                (speck.x * 1.1 - 0.05 + sway - look.x * 0.05 * speck.near) * front.width,
                (speck.y * 1.1 - 0.05 - look.y * 0.04 * speck.near) * front.height,
            );
            drawSpeck(pen, speck, drift, world.colours[1], time);
            pen.restore();
        }

        if (!still)
            frame = requestAnimationFrame(draw);

    };

    redraw = still ? () => draw(0) : undefined;
    resize();

    if (!still)
    {
        frame = requestAnimationFrame(draw);
        window.addEventListener('pointermove', follow);
    }

    window.addEventListener('resize', resize);

    return () =>
    {
        redraw = undefined;
        cancelAnimationFrame(frame);
        window.removeEventListener('pointermove', follow);
        window.removeEventListener('resize', resize);
    };
}
