import type { SyntheticEvent } from 'react';

import { wikiImage, type Look } from '../content/cutouts';

import { Picture } from './Picture';

interface FigureProps {
    look: Look;
    alt?: string;
    /** In pixels, how wide a picture to ask the wiki for. */
    width: number;
    /** The picture has arrived, or turned out not to. */
    onReady?: () => void;
}

/**
 * Many pictures have empty room below the feet, so this moves the figure down by that much. Draws the
 * picture small, as only the rows matter.
 */
function stand(image: HTMLImageElement)
{
    const rows = 100;
    const canvas = document.createElement('canvas');
    const pen = canvas.getContext('2d')!;

    canvas.width = canvas.height = rows;
    pen.drawImage(image, 0, 0, rows, rows);

    const { data } = pen.getImageData(0, 0, rows, rows);
    let last = data.length - 1;

    while (last > 0 && data[last] < 128)
        last -= 4;

    const empty = 1 - Math.ceil((last + 1) / (rows * 4)) / rows;
    const shown = Math.min(
        image.clientHeight,
        (image.clientWidth * image.naturalHeight) / image.naturalWidth,
    );

    image.style.translate = `0 ${((empty * shown) / image.clientHeight) * 100}%`;
}

/** A figure standing on its own, or its picture as a trading card when there is no cut out one. */
export function Figure({ look, alt = '', width, onReady }: FigureProps)
{
    const loaded = (event: SyntheticEvent<HTMLImageElement>) =>
    {
        stand(event.currentTarget);
        onReady?.();
    };

    if (look.cutout)
    {
        return (
            <img
                className="sky-figure"
                src={wikiImage(look.cutout, width)}
                alt={alt}
                loading={onReady ? undefined : 'lazy'}
                // Without this the browser does not let stand() read it.
                crossOrigin="anonymous"
                referrerPolicy="no-referrer"
                draggable={false}
                onLoad={loaded}
                onError={onReady}
            />
        );
    }

    return (
        <span className="sky-figure sky-figure--card">
            <Picture
                src={look.src}
                alt={alt}
                loading={onReady ? undefined : 'lazy'}
                onReady={onReady}
            />
        </span>
    );
}
