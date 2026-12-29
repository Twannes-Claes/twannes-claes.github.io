import type { Element } from '../content/elements';

import { unknownElement } from '../content/elements';

import { Medal } from './Medal';

interface ElementFilterProps
{
    counts: { element: Element; count: number }[];
    /** The name of the element picked, or null for all of them. */
    active: string | null;
    onPick: (name: string | null) => void;
}

/** The medals over the grid. */
export function ElementFilter({ counts, active, onPick }: ElementFilterProps)
{
    return (
        <div className="sky-filters" role="group" aria-label="Filter by element, Giants or items">
            <button
                type="button"
                className="sky-filter"
                aria-pressed={active === null}
                onClick={() => onPick(null)}
            >
                <Medal element={unknownElement} />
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
        </div>
    );
}
