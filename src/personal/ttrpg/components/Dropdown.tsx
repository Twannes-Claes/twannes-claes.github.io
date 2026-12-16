import { faChevronDown } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useRef, useState } from 'react';

import { useKeydown, usePressOutside } from './useKeys';

export interface DropdownOption
{
    value: string;
    label: string;
    /** Said small on the right, like how much of the grid a size takes. */
    detail?: string;
    /** A swatch before the label, like a token's ring. */
    color?: string;
}

interface DropdownProps
{
    value: string;
    options: DropdownOption[];
    onChange: (value: string) => void;
    /** What it picks, for screen readers. */
    label: string;
    /** Shown while nothing is picked. */
    placeholder?: string;
}

/** An option's swatch, words and detail, the same in the button and the list. */
function OptionFace({ option }: { option: DropdownOption })
{
    return (
        <>
            {option.color && <span className="ttrpg-swatch" style={{ background: option.color }} />}
            <span className="ttrpg-dropdown__label">{option.label}</span>
            {option.detail && <span className="ttrpg-dropdown__detail">{option.detail}</span>}
        </>
    );
}

/**
 * A pick from a list, in place of the browser's select, whose list cannot take the app's look. The
 * list opens over what is under it, scrolled into view in a panel that scrolls. A pick, Esc or a
 * press beside it shuts it.
 */
export function Dropdown({ value, options, onChange, label, placeholder = 'Pick one' }: DropdownProps)
{
    const [open, setOpen] = useState(false);
    const dropdown = useRef<HTMLDivElement>(null);
    const current = options.find((option) => option.value === value);

    usePressOutside(dropdown, () => setOpen(false), open);
    useKeydown((event) =>
    {
        if (event.key === 'Escape')
            setOpen(false);

    }, open);

    const pick = (next: string) =>
    {
        setOpen(false);

        if (next !== value)
            onChange(next);

    };

    return (
        <div ref={dropdown} className="ttrpg-dropdown">
            <button
                type="button"
                className="ttrpg-dropdown__button"
                aria-label={label}
                aria-haspopup="listbox"
                aria-expanded={open}
                onClick={() => setOpen(!open)}
            >
                {current ? <OptionFace option={current} /> : <span className="ttrpg-dropdown__label ttrpg-dropdown__label--empty">{placeholder}</span>}
                <FontAwesomeIcon icon={faChevronDown} className="ttrpg-dropdown__chevron" />
            </button>
            {open && (
                <ul ref={(list) => list?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })} className="ttrpg-dropdown__list" role="listbox" aria-label={label}>
                    {options.map((option) => (
                        <li key={option.value} role="option" aria-selected={option.value === value}>
                            <button type="button" className="ttrpg-dropdown__option" onClick={() => pick(option.value)}>
                                <OptionFace option={option} />
                            </button>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}
