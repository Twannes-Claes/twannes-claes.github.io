import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import type { CSSProperties } from 'react';

import type { CatalogEntry } from '../types';

import { elementFor, giant } from '../content/elements';

/** The name with the typed part picked out in gold. */
function Highlight({ name, query }: { name: string; query: string })
{
    const needle = query.trim().toLowerCase();
    const index = needle ? name.toLowerCase().indexOf(needle) : -1;

    if (index < 0)
        return <>{name}</>;

    const end = index + needle.length;

    return (
        <>
            {name.slice(0, index)}
            <mark>{name.slice(index, end)}</mark>
            {name.slice(end)}
        </>
    );
}

interface SearchOptionProps
{
    id: string;
    entry: CatalogEntry;
    /** What is typed, picked out in the name. */
    query: string;
    /** How many of it we have. */
    copies: number;
    selected: boolean;
    onPick: () => void;
    onHover: () => void;
}

/** One suggestion in the search list. */
export function SearchOption({
    id,
    entry,
    query,
    copies,
    selected,
    onPick,
    onHover,
}: SearchOptionProps)
{
    const element = elementFor(entry.element, entry.item);

    return (
        <li
            id={id}
            role="option"
            aria-selected={selected}
            className={`sky-search__option${copies > 0 ? ' sky-search__option--owned' : ''}`}
            // mousedown rather than click, because click fires after the input blurs and the list is
            // already gone by then.
            onMouseDown={(event) =>
            {
                event.preventDefault();
                onPick();
            }}
            onMouseEnter={onHover}
        >
            <span className="sky-search__thumb">
                {entry.thumb && (
                    <img src={entry.thumb} alt="" loading="lazy" referrerPolicy="no-referrer" />
                )}
            </span>
            <span className="sky-search__name">
                <Highlight name={entry.name} query={query} />
            </span>
            {/* Before the icons, so the element icons line up down the list whether a figure is
                owned or not. */}
            {copies > 0 && (
                <span className="sky-search__owned" aria-label={`Owned ×${copies}`}>
                    {`×${copies}`}
                </span>
            )}
            {/* Shows why a search for an element or Giants listed it. The element comes last, at
                the edge, for the same reason. */}
            <span className="sky-search__tags">
                {entry.giant && (
                    <span
                        className="sky-search__icon sky-tip sky-tip--left"
                        style={{ '--el': giant.color } as CSSProperties}
                        data-tip="Giant"
                    >
                        <FontAwesomeIcon icon={giant.icon} />
                    </span>
                )}
                {element.name && (
                    <span
                        className="sky-search__icon sky-tip sky-tip--left"
                        style={{ '--el': element.color } as CSSProperties}
                        data-tip={entry.item ?? element.name}
                    >
                        <FontAwesomeIcon icon={element.icon} />
                    </span>
                )}
            </span>
        </li>
    );
}
