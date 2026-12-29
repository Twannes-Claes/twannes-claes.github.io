import { useRef, useState, type CSSProperties } from 'react';

import type { Skylander } from '../types';

import { ownedLooks } from '../content/cutouts';

import { Figure } from './Figure';
import { useTurns } from './useTurns';

interface HeroProps
{
    item: Skylander;
    /** It has its picture and starts to fall, called with where its feet come down. */
    onDrop: (feet: HTMLElement) => void;
}

/**
 * The big figure on the stage. It drops in once its picture is there. Of a figure owned in more
 * versions they take turns, with a dot for each, except while the pointer is on it and for people
 * who reduce motion.
 */
export function Hero({ item, onDrop }: HeroProps)
{
    const looks = ownedLooks(item);
    const count = looks.length;
    const { shown, pick, hold } = useTurns(count);
    const [dropped, setDropped] = useState(false);
    const box = useRef<HTMLDivElement>(null);

    const drop = () =>
    {
        if (dropped || !box.current)
            return;

        setDropped(true);
        onDrop(box.current);
    };

    return (
        <>
            <div
                ref={box}
                className={`sky-hero${dropped ? ' sky-hero--in' : ''}${item.giant ? ' sky-hero--giant' : ''}`}
                {...hold}
            >
                <span className="sky-hero__ring" aria-hidden="true" />
                <div className="sky-hero__body">
                    {looks.map((look, index) => (
                        <div
                            key={look.id}
                            className="sky-hero__look"
                            data-active={index === shown || undefined}
                            aria-hidden={index !== shown}
                        >
                            <Figure
                                look={look}
                                alt={count > 1 ? `${look.name} ${item.name}` : item.name}
                                width={640}
                                onReady={index === 0 ? drop : undefined}
                            />
                        </div>
                    ))}
                </div>
            </div>
            {count > 1 && (
                <div className="sky-turns" role="group" aria-label={`Versions of ${item.name}`}>
                    {looks.map((look, index) => (
                        <button
                            key={look.id}
                            type="button"
                            className="sky-turns__pick"
                            style={{ '--v': look.color } as CSSProperties}
                            aria-pressed={index === shown}
                            onClick={() => pick(index)}
                        >
                            {look.name}
                        </button>
                    ))}
                </div>
            )}
        </>
    );
}
