import type { Area } from './geometry.ts';

/** A picture of something as it was last drawn, null until it was drawn the same twice. */
interface Kept
{
    /** All that decides how it looks. */
    look: unknown[];
    picture: HTMLCanvasElement | null;
    /** When it was last drawn, in milliseconds. */
    at: number;
}

const kept = new Map<string, Kept>();
/** The most pixels in one picture, 4 MB, as a phone only has so much memory for canvases. */
const mostPixels = 2 ** 20;
/** How long the picture of what nobody draws any more, like a removed token, stays, in milliseconds. */
const idle = 1000;

/** Lets a picture go. Emptied first, as Safari holds on to its memory for a while otherwise. */
function drop(id: string)
{
    const picture = kept.get(id)?.picture;

    if (picture)
        picture.width = picture.height = 0;

    kept.delete(id);
}

/** Draws on a canvas of its own, or null where the browser has no memory left for one. */
function pictureOf(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void): HTMLCanvasElement | null
{
    const picture = document.createElement('canvas');

    picture.width = width;
    picture.height = height;

    const ctx = picture.getContext('2d');

    if (!ctx)
        return null;

    draw(ctx);

    return picture;
}

/**
 * Draws something that mostly looks the same from frame to frame, and from the second same frame
 * on puts down a picture of it instead. The smoke redraws the map 30 times a second, and the
 * shadows and cut edges of fifty tokens took most of a laptop's graphics chip each time. Look is
 * everything draw depends on but the camera, and area the world pixels it stays within, as
 * nothing is drawn while that is off the screen. The picture is taken on the screen's own pixels,
 * so it is the same to the pixel.
 */
export function drawKept(ctx: CanvasRenderingContext2D, id: string, look: unknown[], area: Area, draw: (ctx: CanvasRenderingContext2D) => void)
{
    const { a: scale, e: x, f: y } = ctx.getTransform();
    const left = Math.floor(area.left * scale + x);
    const top = Math.floor(area.top * scale + y);
    const width = Math.ceil((area.right - area.left) * scale) + 1;
    const height = Math.ceil((area.bottom - area.top) * scale) + 1;

    if (left >= ctx.canvas.width || top >= ctx.canvas.height || left + width <= 0 || top + height <= 0)
    {
        drop(id);

        return;
    }

    // A font that arrives draws its letters anew.
    const now = [...look, scale, x, y, document.fonts.status];
    const at = performance.now();
    const last = kept.get(id);

    // Each layer of something fading shows through the one above, which a picture would not.
    if (ctx.globalAlpha < 1 || width * height > mostPixels || !last || last.look.some((value, index) => value !== now[index]))
    {
        drop(id);
        kept.set(id, { look: now, picture: null, at });
        draw(ctx);

        return;
    }

    last.at = at;

    if (!last.picture)
    {
        for (const [other, { at: drawn }] of kept)
        {
            if (at - drawn > idle)
                drop(other);

        }

        last.picture = pictureOf(width, height, (own) =>
        {
            own.setTransform(scale, 0, 0, scale, x - left, y - top);
            // The map's lines end round, see render, and a dash without that is shorter.
            own.lineCap = ctx.lineCap;
            draw(own);
        });
    }

    if (!last.picture)
    {
        draw(ctx);

        return;
    }

    ctx.save();
    ctx.resetTransform();
    ctx.drawImage(last.picture, left, top);
    ctx.restore();
}
