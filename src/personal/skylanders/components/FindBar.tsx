import { faChevronDown } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';

import { sorts, type Sort } from '../services/search';

interface FindBarProps
{
    query: string;
    onQuery: (query: string) => void;
    sort: Sort;
    onSort: (sort: Sort) => void;
}

/** Narrows and sorts the cards below it. Adding is up to SkylanderSearch.tsx. */
export function FindBar({ query, onQuery, sort, onSort }: FindBarProps)
{
    return (
        <div className="sky-find" role="search">
            <div className="sky-field">
                <input
                    type="search"
                    className="sky-input"
                    aria-label="Find a card by name"
                    placeholder="Find a card"
                    autoComplete="off"
                    spellCheck={false}
                    value={query}
                    onChange={(event) => onQuery(event.target.value)}
                />
            </div>
            <div className="sky-field">
                <select
                    className="sky-input"
                    aria-label="Sort the cards"
                    value={sort}
                    onChange={(event) => onSort(event.target.value as Sort)}
                >
                    {Object.entries(sorts).map(([id, name]) => (
                        <option key={id} value={id}>
                            {name}
                        </option>
                    ))}
                </select>
                <FontAwesomeIcon icon={faChevronDown} />
            </div>
        </div>
    );
}
