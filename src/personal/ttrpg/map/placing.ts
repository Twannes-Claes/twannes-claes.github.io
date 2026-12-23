import { within } from './cutOut.ts';

/** Which square of a picture shows in its token. */
export interface Placing
{
    /** The whole picture's size in pixels. */
    width: number;
    height: number;
    /** The square's middle, as a share of the width and height. */
    x: number;
    y: number;
    /** 1 when the picture's short side fills the token. */
    zoom: number;
}

export const closest = 5;

/** The largest square, in the picture's middle, where every picture starts. */
export function centred({ width, height }: { width: number; height: number }): Placing
{
    return { width, height, x: 0.5, y: 0.5, zoom: 1 };
}

/** The square to cut out, in the picture's pixels. */
export function squareOf({ width, height, x, y, zoom }: Placing): { left: number; top: number; side: number }
{
    const side = Math.min(width, height) / zoom;

    return { left: x * width - side / 2, top: y * height - side / 2, side };
}

/** The picture dragged, in token widths, or zoomed by a factor, still filling the token. */
export function shifted(from: Placing, { right = 0, down = 0, closer = 1 }: { right?: number; down?: number; closer?: number }): Placing
{
    const zoom = within(from.zoom * closer, 1, closest);
    const side = Math.min(from.width, from.height) / zoom;
    const [wide, high] = [side / from.width, side / from.height];

    return {
        ...from,
        x: within(from.x - right * wide, wide / 2, 1 - wide / 2),
        y: within(from.y - down * high, high / 2, 1 - high / 2),
        zoom,
    };
}
