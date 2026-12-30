import { faHeart } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';

import type { Element } from '../content/elements';

import { everything, wantedFilter } from '../content/elements';

import { Medal } from './Medal';

interface ElementFilterProps
{
    counts: { element: Element; count: number }[];
    /** How many figures are wanted. */
    wanted: number;
    /** The name of the filter picked, or null for all of them. */
    active: string | null;
    onPick: (name: string | null) => void;
}

/** The medals over the grid. */
export function ElementFilter({ counts, wanted, active, onPick }: ElementFilterProps)
{
    return (
        <div className="sky-filters" role="group" aria-label="Filter by element, Giants, items or wanted">
            <button
                type="button"
                className="sky-filter"
                aria-pressed={active === null}
                onClick={() => onPick(null)}
            >
                <Medal element={everything} />
                All
            </button>
            {counts.map(({ element, count }) => (
                <button
                    key={element.name}
                    type="button"
                    className="sky-filter"
                    aria-pressed={active === element.name}
                    onClick={() => onPick(element.name)}
                >
                    <Medal element={element} />
                    <span>
                        {element.name} <b>{count}</b>
                    </span>
                </button>
            ))}
            <button
                type="button"
                className="sky-filter"
                aria-pressed={active === wantedFilter}
                onClick={() => onPick(wantedFilter)}
            >
                <span className="sky-medal sky-medal--wanted" aria-hidden="true">
                    <FontAwesomeIcon icon={faHeart} />
                </span>
                <span>
                    {wantedFilter} <b>{wanted}</b>
                </span>
            </button>
        </div>
    );
}
