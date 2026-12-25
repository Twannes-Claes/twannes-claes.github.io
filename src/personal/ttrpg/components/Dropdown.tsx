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
 * Puts the open list in the top layer, under its button or over it where the screen has no room
 * below, so no panel clips it or grows a scrollbar for it. Its lengths are in the zoom of the
 * control size, see .ttrpg-popover, so the screen's pixels are divided by it. Scrolling or resizing
 * would leave it behind, so either shuts it.
 */
function floatList(list: HTMLUListElement | null, button: HTMLButtonElement | null, shut: () => void)
{
    if (!list || !button)
        return;

    if (!list.matches(':popover-open'))
        list.showPopover();

    const zoom = list.currentCSSZoom || 1;
    const box = button.getBoundingClientRect();
    const full = list.getBoundingClientRect().height;
    const below = window.innerHeight - box.bottom;
    const up = below < full + 8 && box.top > below;
    // A phone on its side can lack the room on both sides, so the list is cut to it and scrolls.
    const tall = Math.min(full, (up ? box.top : below) - 8);

    list.style.minWidth = `${box.width / zoom}px`;
    list.style.maxHeight = tall < full ? `${tall / zoom}px` : '';
    list.style.top = up ? `${(box.top - tall - 4) / zoom}px` : `${(box.bottom + 4) / zoom}px`;
    // Held inside the screen when wider than its button.
    list.style.left = `${Math.max(8, Math.min(box.left, window.innerWidth - list.getBoundingClientRect().width - 8)) / zoom}px`;

    const away = (event: Event) => !list.contains(event.target as Node) && shut();

    window.addEventListener('scroll', away, true);
    window.addEventListener('resize', shut);

    return () =>
    {
        window.removeEventListener('scroll', away, true);
        window.removeEventListener('resize', shut);
    };
}

/**
 * A pick from a list, in place of the browser's select, whose list cannot take the app's look. The
 * list floats over everything, see floatList. A pick, Esc or a press beside it shuts it.
 */
export function Dropdown({ value, options, onChange, label, placeholder = 'Pick one' }: DropdownProps)
{
    const [open, setOpen] = useState(false);
    const dropdown = useRef<HTMLDivElement>(null);
    const button = useRef<HTMLButtonElement>(null);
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
                ref={button}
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
                <ul ref={(list) => floatList(list, button.current, () => setOpen(false))} popover="manual" className="ttrpg-dropdown__list" role="listbox" aria-label={label}>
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
