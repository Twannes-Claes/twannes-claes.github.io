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
 * browser, before it is uploaded. A 20 MB PNG map becomes about a megabyte, and props keep their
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

/** How much taller than its token's hole a picture that sticks out at the top is. */
export const headroom = 1.35;
/** And how much wider, to the middle of the coloured band, see .ttrpg-face--out in styles/ttrpg.css. */
const sideroom = 1.14;

/**
 * The outline of a picture that sticks out of a hole: round along the hole's bottom, then eased out
 * to both sides and up past the top.
 */
export function traceOut(path: CanvasPath, x: number, y: number, radius: number)
{
    // Where it leaves the hole's edge, in radians under the middle, and where the line along the edge
    // there meets the side: bent around that, it eases out over the band without a corner.
    const leaves = 0.6;
    const corner = y + (radius * (1 - sideroom * Math.cos(leaves))) / Math.sin(leaves);
    const side = radius * sideroom;
    const top = y - radius * headroom * 2;

    path.moveTo(x + side, top);
    path.lineTo(x + side, y - radius * 0.4);
    path.quadraticCurveTo(x + side, corner, x + radius * Math.cos(leaves), y + radius * Math.sin(leaves));
    path.arc(x, y, radius, leaves, Math.PI - leaves);
    path.quadraticCurveTo(x - side, corner, x - side, y - radius * 0.4);
    path.lineTo(x - side, top);
    path.closePath();
}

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

/**
 * A picture shrunk for a round token, cut to the square in its middle. With out, one with a
 * see-through background sticks out of the token at the top instead: it is cut to the bottom of the
 * hole, and above that bends out to the middle of the coloured band. Such a picture is not
 * square, which is how drawToken in map/render.ts and TokenFace know it, so nothing else is stored. cutOut says whether a picture can.
 */
export async function toAvatar(picture: Blob, out = false): Promise<{ blob: Blob; cutOut: boolean }>
{
    const bitmap = await createImageBitmap(picture);
    const small = Math.min(1, avatarSide / Math.max(bitmap.width, bitmap.height));
    const look = new OffscreenCanvas(Math.ceil(bitmap.width * small), Math.ceil(bitmap.height * small));
    const lookContext = look.getContext('2d') as OffscreenCanvasRenderingContext2D;

    lookContext.drawImage(bitmap, 0, 0, look.width, look.height);

    const box = cutOutBox(lookContext.getImageData(0, 0, look.width, look.height).data, look.width);
    const canvas = out && box ? new OffscreenCanvas(Math.round(avatarSide * sideroom), Math.round(avatarSide * headroom)) : new OffscreenCanvas(avatarSide, avatarSide);
    const context = canvas.getContext('2d');

    if (out && box)
    {
        // As large as fits, standing on the bottom.
        const scale = Math.min(canvas.height / box.height, canvas.width / box.width);
        const left = (canvas.width - box.width * scale) / 2 - box.left * scale;
        const top = canvas.height - (box.top + box.height) * scale;

        // A touch wide, as the map cuts the exact line again, sharp at any zoom.
        if (context)
            traceOut(context, canvas.width / 2, canvas.height - avatarSide / 2, (avatarSide / 2) * 1.02);

        context?.clip();
        context?.drawImage(bitmap, left, top, look.width * scale, look.height * scale);
    }
    else
    {
        const side = Math.min(bitmap.width, bitmap.height);

        context?.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, avatarSide, avatarSide);
    }

    bitmap.close();

    return { blob: await canvas.convertToBlob({ type: 'image/webp', quality }), cutOut: box !== null };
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
    const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());

    return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}
