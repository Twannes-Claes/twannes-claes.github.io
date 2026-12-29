import { faStar } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import type { CSSProperties } from 'react';

import type { Element } from '../content/elements';

interface ElementFilterProps
{
    counts: { element: Element; count: number }[];
    /** The name of the element picked, or null for all of them. */
    active: string | null;
    onPick: (name: string | null) => void;
}

/** The chips over the grid. */
export function ElementFilter({ counts, active, onPick }: ElementFilterProps)
{
    return (
        <div
            className="sky-filters"
            role="group"
            aria-label="Filter by element, Giants or items"
            // How many chips share the line, All included, see collection.css.
            style={{ '--chips': counts.length + 1 } as CSSProperties}
        >
            <button
                type="button"
                className="sky-chip"
                aria-pressed={active === null}
                onClick={() => onPick(null)}
            >
                <FontAwesomeIcon icon={faStar} />
                All
            </button>
            {counts.map(({ element, count }) => (
                <button
                    key={element.name}
                    type="button"
                    className="sky-chip"
                    style={{ '--el': element.color } as CSSProperties}
                    aria-pressed={active === element.name}
                    onClick={() => onPick(element.name)}
                >
                    <FontAwesomeIcon icon={element.icon} />
                    {element.name}
                    <span className="sky-chip__count">{count}</span>
                </button>
            ))}
        </div>
    );
}
