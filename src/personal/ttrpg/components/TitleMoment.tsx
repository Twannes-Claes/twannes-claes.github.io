import { faDiceD20 } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useEffect, useEffectEvent, useLayoutEffect, useRef } from 'react';

import { pictureSrc } from '../services/config';

import type { Moment } from './useMoment';

/** How long a title stays before it fades, in milliseconds. */
const holdMs = 1500;

/** The longest a title waits for a slow map picture, so it never gets stuck. */
const longestMs = 6000;

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Settles once the picture can be drawn. One that fails counts too, as the map shows without it. */
function pictureReady(background: string | null): Promise<void>
{
    if (!background)
        return Promise.resolve();

    const image = new Image();

    image.src = pictureSrc(background);

    return image.decode().catch(() => undefined);
}

/** The old map as it last showed, which stays under a map's title until that covers the screen. */
function OldMap()
{
    const canvas = useRef<HTMLCanvasElement>(null);

    // Before MapCanvas.tsx hands its view the new map, which it does in an effect.
    useLayoutEffect(() =>
    {
        const map = document.querySelector<HTMLCanvasElement>('.ttrpg-map');

        if (!map || !canvas.current || map.width === 0)
            return;

        canvas.current.width = map.width;
        canvas.current.height = map.height;
        canvas.current.getContext('2d')?.drawImage(map, 0, 0);
    }, []);

    return <canvas ref={canvas} className="ttrpg-moment__map" aria-hidden="true" />;
}

/**
 * A big title over the screen for a moment, see useMoment.ts. Going to another map it covers
 * everything, and stays a little longer for a picture still loading. Starting a fight it is a
 * banner across the map with a die, in each style its own, see styles/ttrpg.css, and presses go
 * through it. It fades out with useLeaving in Shell.tsx. Put it right after the map, keyed on the
 * moment.
 */
export function TitleMoment({ moment, onDone }: { moment: Moment; onDone: () => void })
{
    const background = moment.kind === 'map' ? moment.map.background : null;
    const done = useEffectEvent(onDone);

    useEffect(() =>
    {
        let gone = false;

        void Promise.all([wait(holdMs), Promise.race([pictureReady(background), wait(longestMs)])]).then(() =>
        {
            if (!gone)
                done();

        });

        return () =>
        {
            gone = true;
        };
    }, [background]);

    return (
        <>
            {moment.kind === 'map' && <OldMap />}
            <div className={`ttrpg-moment ttrpg-moment--${moment.kind}`} role="status">
                {moment.kind === 'fight' && (
                    <>
                        <span className="ttrpg-moment__slash" aria-hidden="true" />
                        <FontAwesomeIcon icon={faDiceD20} className="ttrpg-moment__die" />
                    </>
                )}
                <p className="ttrpg-moment__title">
                    <span>{moment.title}</span>
                </p>
            </div>
        </>
    );
}
