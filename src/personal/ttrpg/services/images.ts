import type { CutOut } from '../types';
import { fitOut } from '../map/cutOut.ts';
import { centred, squareOf, type Placing } from '../map/placing.ts';

/** A file's name without its extension, as the name of a map or prop. */
export function baseName(file: File): string
{
    return file.name.replace(/\.[^.]+$/, '');
}

/** A picture ready to store: WebP, and its size in pixels. */
export interface Converted
{
    blob: Blob;
    width: number;
    height: number;
    /** How much it was shrunk, 1 when it already fit. */
    scale: number;
}

/** WebP quality for uploads: no visible difference on a painted map, fewer bytes than 0.85. */
const quality = 0.8;

/**
 * Shrinks a picture to at most maxSide pixels on its long side and converts it to WebP, in the
 * browser, before it is uploaded. A 20 MB PNG map becomes about a megabyte, and props keep thei
 * transparency. Throws for files the browser cannot open as a picture.
 */
export async function toWebp(picture: Blob, maxSide: number): Promise<Converted>
{
    const bitmap = await createImageBitmap(picture);
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const width = Math.round(bitmap.width * scale);
    const height = Math.round(bitmap.height * scale);
    const canvas = new OffscreenCanvas(width, height);

    canvas.getContext('2d')?.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();

    return { blob: await canvas.convertToBlob({ type: 'image/webp', quality }), width, height, scale };
}

/** A token picture's side in pixels: sharp on the 4K screen, about 20 KB as WebP. */
const avatarSide = 256;

/** The part of a picture that is not see-through, or null when hardly any of it is see-through. */
export function cutOutBox(pixels: Uint8ClampedArray, width: number): { left: number; top: number; width: number; height: number } | null
{
    const height = pixels.length / 4 / width;
    let [left, top, right, bottom, clear] = [width, height, -1, -1, 0];

    for (let index = 0; index < width * height; index++)
    {
        if (pixels[index * 4 + 3] < 32)
        {
            clear++;
            continue;
        }

        const x = index % width;
        const y = Math.floor(index / width);

        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
    }

    return clear < width * height * 0.05 || right < 0 ? null : { left, top, width: right - left + 1, height: bottom - top + 1 };
}

/** Its figure as a token keeps it, not sticking out yet, or null without a see-through background. */
function measured(bitmap: ImageBitmap): CutOut | null
{
    const scale = Math.min(1, avatarSide / Math.max(bitmap.width, bitmap.height));
    const width = Math.ceil(bitmap.width * scale);
    const height = Math.ceil(bitmap.height * scale);
    const context = new OffscreenCanvas(width, height).getContext('2d') as OffscreenCanvasRenderingContext2D;

    context.drawImage(bitmap, 0, 0, width, height);

    const box = cutOutBox(context.getImageData(0, 0, width, height).data, width);

    return box && {
        out: 0,
        width: box.width / height,
        height: box.height / height,
        below: (height - box.top - box.height) / height,
        aside: (box.left + box.width / 2 - width / 2) / height,
    };
}

/**
 * The figure in a picture a token already has, from before it was saved with it. One that is not
 * square was cut to stick out back then, so it does.
 */
export async function readCutOut(picture: Blob): Promise<CutOut | null>
{
    const bitmap = await createImageBitmap(picture);
    const cutOut = measured(bitmap);
    const square = bitmap.width === bitmap.height;

    bitmap.close();

    return cutOut && { ...cutOut, out: square ? 0 : fitOut(cutOut) };
}

/** A token's picture, ready to upload. */
export interface Avatar
{
    blob: Blob;
    cutOut: CutOut | null;
    /** The square it was cut to, or null for one kept whole. */
    placing: Placing | null;
}

/**
 * A picture shrunk for a round token. One with a see-through background is kept whole, so it can
 * stick out of the token later, any other is cut to the square it is placed in,
 * its middle to begin with.
 */
export async function toAvatar(picture: Blob, placing?: Placing): Promise<Avatar>
{
    const bitmap = await createImageBitmap(picture);
    const cutOut = measured(bitmap);
    const place = placing ?? centred(bitmap);
    const { left, top, side } = squareOf(place);
    const [x, y, width, height] = cutOut ? [0, 0, bitmap.width, bitmap.height] : [left, top, side, side];
    // The short side fills the hole, unless the long one gets out of hand.
    const scale = cutOut ? Math.min(1, avatarSide / Math.min(width, height), (avatarSide * 2) / Math.max(width, height)) : avatarSide / side;
    const canvas = new OffscreenCanvas(Math.ceil(width * scale), Math.ceil(height * scale));

    canvas.getContext('2d')?.drawImage(bitmap, x, y, width, height, 0, 0, canvas.width, canvas.height);
    bitmap.close();

    return { blob: await canvas.convertToBlob({ type: 'image/webp', quality }), cutOut, placing: cutOut ? null : place };
}

/** A file size in the largest unit that keeps it above 1, like 240 kB or 12.4 MB, kB at the least. */
export function fileSize(bytes: number): string
{
    const units = ['byte', 'kilobyte', 'megabyte', 'gigabyte'];
    const step = Math.min(units.length - 1, Math.max(1, Math.floor(Math.log(Math.max(bytes, 1)) / Math.log(1024))));
    const format = new Intl.NumberFormat(undefined, { style: 'unit', unit: units[step], maximumFractionDigits: 1 });

    return format.format(bytes / 1024 ** step);
}

/** The SHA-256 of a file in hex, the same for the same picture whatever its name. */
export async function fingerprint(file: Blob): Promise<string>
{
    // Left out over plain http, like a phone on the dev server, where the same picture is kept twice.
    if (!window.isSecureContext)
        return crypto.randomUUID();

    const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());

    return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}
