import type { IconDefinition } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useRef, type ReactNode } from 'react';

import { useKeydown, usePressOutside } from './useKeys';

interface DrawerProps
{
    icon: IconDefinition;
    label: string;
    open: boolean;
    onOpen: (open: boolean) => void;
    title?: string;
    /** Opens to the right of an icon button, for the edit rail, rather than above a dock button. */
    side?: boolean;
    /** Opens leftwards from its right edge, for a button at the end of the dock. */
    end?: boolean;
    /** Lit while one of its tools is on, though shut, like the rail's group of the tool picked. */
    pressed?: boolean;
    /** A panel opened from it is still open, on a phone, where pressing it again shuts that first. */
    expanded?: boolean;
    /** Only its tiles in a low strip, without a heading, for the GM's bar on a phone. */
    strip?: boolean;
    children: ReactNode;
}

interface StripProps
{
    label: string;
    /** Rows of four. One row without. */
    rows?: boolean;
    children: ReactNode;
}

/** Low tiles standing on the bar at the bottom of a phone, as wide as the bar. */
export function Strip({ label, rows = false, children }: StripProps)
{
    return (
        <span className="ttrpg-panel ttrpg-pop__menu ttrpg-pop__menu--side" role="group" aria-label={label}>
            <span className={`ttrpg-strip${rows ? ' ttrpg-strip--rows' : ''}`}>{children}</span>
        </span>
    );
}

/**
 * A button that tucks rarer controls away in a pop-out, like the GM dock's Fight and Table or the
 * edit rail's groups. Esc or a press beside it shuts it. The parent keeps which one is open, so
 * opening one shuts the others, and a control inside shuts it by calling onOpen(false).
 */
export function Drawer({ icon, label, open, onOpen, title, side = false, end = false, pressed, expanded = false, strip = false, children }: DrawerProps)
{
    const drawer = useRef<HTMLSpanElement>(null);

    usePressOutside(drawer, () => onOpen(false), open);
    useKeydown((event) =>
    {
        if (event.key === 'Escape')
            onOpen(false);

    }, open);

    return (
        <span ref={drawer} className="ttrpg-pop">
            <button
                type="button"
                className={side ? 'ttrpg-icon-button' : 'ttrpg-segment'}
                aria-pressed={pressed ?? open}
                aria-expanded={open || expanded}
                aria-label={side ? label : undefined}
                title={title ?? (side ? label : undefined)}
                onClick={() => onOpen(!open)}
            >
                <FontAwesomeIcon icon={icon} />
                {!side && label}
            </button>
            {open && strip && <Strip label={label} rows>{children}</Strip>}
            {open && !strip && (
                <span className={`ttrpg-panel ttrpg-pop__menu ttrpg-pop__panel ttrpg-drawer${side ? ' ttrpg-pop__menu--side' : ''}${end ? ' ttrpg-pop__menu--end' : ''}`} role="group" aria-label={label}>
                    <span className="ttrpg-subhead">{label}</span>
                    <span className="ttrpg-drawer__items">{children}</span>
                </span>
            )}
        </span>
    );
}
