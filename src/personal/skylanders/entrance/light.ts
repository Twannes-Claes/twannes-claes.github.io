/*
 * The light that bursts out of a Portal of Power, like the screen in the first games that asks for a
 * Skylander: a white pool, beams fanning up and sparks drifting off. For the way in and the password
 * page.
 */

export interface Light
{
    /** The middle of the pool and half its width and height, in pixels on the canvas. */
    x: number;
    y: number;
    width: number;
    height: number;
    /** 0 is off, 1 is bright. */
    power: number;
    /** Red, green and blue, the blue of the games without it. */
    colour?: number[];
}

const gameBlue = [96, 196, 240];
const beamCount = 26;
const lumpCount = 44;
const sparkCount = 80;

/** Always the same scatter for the same number, 0 to 1. */
function scatter(seed: number): number
{
    const value = Math.sin(seed * 127.1) * 43758.5453;

    return value - Math.floor(value);
}

/** A small picture in one colour, see through by the given amount at every spot. */
function sprite(width: number, height: number, colour: number[], alpha: (x: number, y: number) => number)
{
    const canvas = document.createElement('canvas');
    const pen = canvas.getContext('2d')!;
    const image = pen.createImageData(width, height);

    canvas.width = width;
    canvas.height = height;

    for (let at = 0; at < width * height; at++)
    {
        const x = ((at % width) / (width - 1)) * 2 - 1;
        const y = Math.floor(at / width) / (height - 1);

        image.data.set([...colour, 255 * alpha(x, y)], at * 4);
    }

    pen.putImageData(image, 0, 0);

    return canvas;
}

function glow(colour: number[]): HTMLCanvasElement
{
    return sprite(64, 64, colour, (x, y) => Math.max(0, 1 - Math.hypot(x, y * 2 - 1)) ** 2);
}

/** Draws until the returned function is called. `read` says every frame where the light is. */
export function startLight(canvas: HTMLCanvasElement, read: (time: number) => Light): () => void
{
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const pen = canvas.getContext('2d')!;
    const white = glow([255, 255, 255]);
    // Narrow at the pool, wide and gone at the top, and halfway to white.
    const beamIn = (colour: number[]) =>
        sprite(48, 128, colour.map((part) => (part + 255) / 2), (x, y) =>
            Math.max(0, 1 - Math.abs(x) / (0.35 + 0.65 * (1 - y))) ** 2 * y ** 1.6,
        );
    let lit = gameBlue;
    let halo = glow(lit);
    let beam = beamIn(lit);
    const start = performance.now();
    let frame = 0;

    const draw = (now: number) =>
    {
        const time = (now - start) / 1000;
        const { x, y, width, height, power, colour = gameBlue } = read(time);
        const dense = Math.min(window.devicePixelRatio, 1.5);
        const wide = Math.round(canvas.clientWidth * dense);
        const tall = Math.round(canvas.clientHeight * dense);

        if (colour !== lit)
        {
            lit = colour;
            halo = glow(lit);
            beam = beamIn(lit);
        }

        // Setting the size also wipes it, so only when it changed.
        if (canvas.width !== wide || canvas.height !== tall)
        {
            canvas.width = wide;
            canvas.height = tall;
        }

        const blob = (
            picture: HTMLCanvasElement,
            left: number,
            top: number,
            across: number,
            down: number,
            alpha: number,
        ) =>
        {
            pen.globalAlpha = Math.max(0, Math.min(1, alpha * power));
            pen.drawImage(picture, left - across, top - down, across * 2, down * 2);
        };

        pen.setTransform(dense, 0, 0, dense, 0, 0);
        pen.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);
        pen.globalCompositeOperation = 'lighter';

        for (let index = 0; index < beamCount; index++)
        {
            const spot = scatter(index) * 2 - 1;
            const long = width * (2 + 1.8 * scatter(index + 40)) * (0.4 + 0.6 * power);
            const broad = width * (0.1 + 0.2 * scatter(index + 80));
            const flicker = 0.5 + 0.5 * Math.sin(time * (0.5 + scatter(index + 9)) + index * 2);

            pen.save();
            pen.translate(x + spot * width * 0.8, y);
            pen.rotate(spot * 0.6 + Math.sin(time * 0.3 + index) * 0.04);
            pen.globalAlpha = Math.min(1, power * (0.25 + 0.6 * flicker));
            pen.drawImage(beam, -broad, -long, broad * 2, long);
            pen.restore();
        }

        blob(halo, x, y, width * 2.1, height * 4.5, 0.75);
        blob(halo, x, y - height, width * 1.4, width * 1.1, 0.5);

        // A ragged edge, as a clean ellipse looks like a button.
        for (let index = 0; index < lumpCount; index++)
        {
            const angle = (index / lumpCount) * Math.PI * 2 + time * 0.12;
            const size = width * (0.14 + 0.16 * scatter(index)) * (1 + 0.2 * Math.sin(time * 2 + index));

            blob(
                white,
                x + Math.cos(angle) * width * 0.82,
                y + Math.sin(angle) * height * 0.82,
                size,
                size * 0.55,
                0.6,
            );
        }

        for (let layer = 0; layer < 4; layer++)
            blob(white, x, y, width * 1.25, height * 1.5, 1);

        for (let index = 0; index < sparkCount; index++)
        {
            const age = (time * (0.12 + 0.25 * scatter(index)) + scatter(index + 7)) % 1;
            const angle = scatter(index + 30) * Math.PI * 2;
            const size = width * (0.014 + 0.04 * scatter(index + 50) ** 3);
            const out = 0.9 + age * scatter(index + 70);

            blob(
                white,
                x + Math.cos(angle) * width * out + Math.sin(time + index) * width * 0.03,
                y + Math.sin(angle) * height * out - age * width * 1.3 * scatter(index + 90),
                size,
                size,
                Math.sin(age * Math.PI) * 1.4,
            );
        }

        if (!still)
            frame = requestAnimationFrame(draw);

    };

    frame = requestAnimationFrame(draw);

    return () => cancelAnimationFrame(frame);
}
