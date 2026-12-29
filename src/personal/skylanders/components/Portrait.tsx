import type { CSSProperties } from 'react';

import type { Skylander } from '../types';

import { ownedLooks } from '../content/cutouts';

import { Figure } from './Figure';
import { useTurns } from './useTurns';

interface PortraitProps
{
    item: Skylander;
    /** Position in the grid, so neighbouring cards do not all turn at once. */
    index: number;
    onOpen: () => void;
}

/**
 * The figure climbing out of its card, a button that shows it big. Of a figure owned in more versions
 * they fade from one to the next, with a dot per version to jump to it.
 */
export function Portrait({ item, index, onOpen }: PortraitProps)
{
    const looks = ownedLooks(item);
    const several = looks.length > 1;
    const { shown, pick, hold } = useTurns(looks.length, (index % 6) * 600);

    return (
        <div className="sky-card__portrait" {...hold}>
            <button
                type="button"
                className="sky-card__open"
                onClick={onOpen}
                aria-label={`Show ${item.name}`}
            >
                {looks.map((look, position) => (
                    <span
                        key={look.id}
                        className="sky-card__look"
                        data-active={position === shown || undefined}
                    >
                        <Figure look={look} width={320} />
                    </span>
                ))}
                <span className="sky-card__glint" />
            </button>
            {/* One per version, stacked, so the names crossfade along with the pictures. */}
            {several &&
                looks.map((look, position) => (
                    <span
                        key={look.id}
                        className="sky-card__label"
                        style={{ '--v': look.color } as CSSProperties}
                        aria-hidden={position !== shown}
                        data-active={position === shown || undefined}
                    >
                        {look.name}
                    </span>
                ))}
            {several && (
                <div className="sky-dots" role="group" aria-label={`Versions of ${item.name}`}>
                    {looks.map((look, position) => (
                        <button
                            key={look.id}
                            type="button"
                            className="sky-dots__dot"
                            style={{ '--v': look.color } as CSSProperties}
                            aria-label={`Show ${look.name}`}
                            aria-pressed={position === shown}
                            onClick={() => pick(position)}
                        />
                    ))}
                </div>
            )}
            {item.count > 1 && (
                // Keyed on the count, so the badge pops each time it changes.
                <span className="sky-card__copies" key={item.count}>
                    ×{item.count}
                </span>
            )}
        </div>
    );
}
