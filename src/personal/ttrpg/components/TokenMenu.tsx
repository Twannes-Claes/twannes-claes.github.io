import type { IconDefinition } from '@fortawesome/fontawesome-svg-core';
import { faBookOpen, faDoorClosed, faDoorOpen, faEye, faEyeSlash, faHeartPulse, faInbox, faLock, faSun, faTrash, faUpDownLeftRight, faUserXmark, faXmark } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useEffect, useEffectEvent, useLayoutEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import type { Condition, CreatureSize, GameSystem, Grid, Point, Prop, Stats, Token, Wall } from '../types';

import { closedEye, closedWindow, openWindow } from '../content/windowIcons';
import { distance, slip } from '../map/geometry';
import { downPlayer } from '../map/health';
import { hideDoor, lockDoor, toggleDoor } from '../map/doors';

import { SizeAndAura } from './AuraPicker';
import { ConditionPicker } from './ConditionPicker';
import { DetailsForm } from './Monsters';
import { RowEditor } from './RowEditor';
import { SwitchRow } from './SettingGroup';
import { StatChips, StatsForm } from './StatsForm';
import { useKeydown } from './useKeys';

/** Room kept between the menu and the edge of the screen, and between the pointer and the menu. */
const edge = 16;
const gap = 6;

interface TokenMenuProps
{
    token: Token;
    /** Where the right click was, on the page. */
    at: Point;
    grid: Grid;
    system: GameSystem;
    onSetStats: (stats: Stats) => Promise<void>;
    onSetConditions: (conditions: Condition[]) => Promise<void>;
    onSetAura: (feet: number) => Promise<void>;
    onSetSize: (size: CreatureSize) => Promise<void>;
    /** Starts an attack or a heal with this token picked, in the GM view only. */
    onHit?: () => void;
    /** Monsters only: hide from the players, or show again. */
    onHide?: () => void;
    /** A monster on the map: off it onto the tray, hidden, see Tray.tsx. */
    onTray?: () => void;
    /** A monster's name, ring and Goes down at 0, or a test player's name and ring. */
    onSetDetails?: (details: { name: string; color: string; downs: boolean }) => Promise<void>;
    /** Whether Details offers Goes down at 0: a monster's does, a test player's not. */
    detailsAtZero?: boolean;
    /** A monster placed from a preset: opens or closes its stat block. */
    onStatBlock?: () => void;
    statBlockOpen?: boolean;
    /** Takes a monster off the map, or a live player off the table, after asking. */
    onRemove?: () => void;
    onClose: () => void;
}

/**
 * Keeps a right-click menu at the pointer on screen, and closes it with Esc, a press beside it or
 * zooming the map. The card to hand its ref.
 */
function useMenuAt(at: Point, onClose: () => void)
{
    const card = useRef<HTMLElement>(null);

    // Down and to the right of the pointer, flipped to the other side where the screen ends. Laid
    // out again when it changes size, before it paints, so it never shows cut off. The controls
    // zoom with the settings' size, and left and top zoom with them, see .ttrpg-popover.
    useLayoutEffect(() =>
    {
        const element = card.current;

        if (!element)
            return;

        const place = () =>
        {
            const zoom = Number(getComputedStyle(element).zoom) || 1;
            const { width, height } = element.getBoundingClientRect();
            const right = at.x + gap + width <= window.innerWidth - edge;
            const below = at.y + gap + height <= window.innerHeight - edge;
            const x = Math.max(edge, Math.min(right ? at.x + gap : at.x - gap - width, window.innerWidth - edge - width));
            const y = Math.max(edge, Math.min(below ? at.y + gap : at.y - gap - height, window.innerHeight - edge - height));

            element.style.left = `${x / zoom}px`;
            element.style.top = `${y / zoom}px`;
        };

        const observer = new ResizeObserver(place);

        observer.observe(element);

        return () => observer.disconnect();
    }, [at]);

    useKeydown((event) =>
    {
        if (event.key === 'Escape' && !document.querySelector('dialog[open]'))
            onClose();

    });

    // A press anywhere else closes it, a right click on another token too, which then opens that
    // one's. A press in the confirm dialog, like Remove asks, is not a press beside it.
    const pressed = useEffectEvent((event: PointerEvent) =>
    {
        const target = event.target instanceof Element ? event.target : null;

        if (target && !card.current?.contains(target) && !target.closest('dialog'))
            onClose();

    });

    // Zooming the map closes it too, as the token it belongs to slides away from under it. Only on
    // the map: scrolling a panel, like the conditions or a stat block, keeps it.
    const zoomed = useEffectEvent((event: WheelEvent) =>
    {
        if (event.target instanceof HTMLCanvasElement)
            onClose();

    });

    // So does the finger that held to open it, once it drags on, see longPress in map/view.ts.
    const dragged = useEffectEvent((event: PointerEvent) =>
    {
        if (event.pointerType !== 'mouse' && event.target instanceof HTMLCanvasElement && distance({ x: event.clientX, y: event.clientY }, at) > slip)
            onClose();

    });

    useEffect(() =>
    {
        const press = (event: PointerEvent) => pressed(event);
        const drag = (event: PointerEvent) => dragged(event);
        const wheel = (event: WheelEvent) => zoomed(event);

        document.addEventListener('pointerdown', press);
        document.addEventListener('pointermove', drag);
        document.addEventListener('wheel', wheel, { passive: true });

        return () =>
        {
            document.removeEventListener('pointerdown', press);
            document.removeEventListener('pointermove', drag);
            document.removeEventListener('wheel', wheel);
        };
    }, []);

    return card;
}

/**
 * The GM view's right-click menu on a token: the token's row as the Players and Monsters lists
 * show it opened, at the pointer. What the GM does to one token most, without finding it in a list.
 */
export function TokenMenu({
    token,
    at,
    grid,
    system,
    onSetStats,
    onSetConditions,
    onSetAura,
    onSetSize,
    onHit,
    onHide,
    onTray,
    onSetDetails,
    detailsAtZero = true,
    onStatBlock,
    statBlockOpen = false,
    onRemove,
    onClose,
}: TokenMenuProps)
{
    const card = useMenuAt(at, onClose);
    const monster = token.kind === 'npc';

    return createPortal(
        <section
            ref={card}
            className="ttrpg-panel ttrpg-popover ttrpg-token-menu"
            aria-label={token.name}
            // The map's own menu is no use on the menu either.
            onContextMenu={(event) => event.preventDefault()}
        >
            <div className="ttrpg-token-menu__head">
                <div className="ttrpg-row__main ttrpg-row__main--swatch">
                    <span className="ttrpg-swatch" style={{ background: token.color }} />
                    <span className="ttrpg-row__text">
                        <span className="ttrpg-row__name">{token.name}</span>
                        <StatChips token={token} />
                    </span>
                </div>
                <button type="button" className="ttrpg-icon-button ttrpg-icon-button--small" aria-label="Close" title="Close (Esc)" onClick={onClose}>
                    <FontAwesomeIcon icon={faXmark} />
                </button>
            </div>

            <div className="ttrpg-token-menu__actions">
                {onHit && (
                    <button type="button" className="ttrpg-segment" onClick={onHit}>
                        <FontAwesomeIcon icon={faHeartPulse} />
                        Hit / Heal
                    </button>
                )}
                {onHide && (
                    <button
                        type="button"
                        className="ttrpg-segment"
                        aria-pressed={token.hidden === true}
                        title={token.hidden ? 'Show to the players' : 'Hide from the players'}
                        onClick={onHide}
                    >
                        <FontAwesomeIcon icon={token.hidden ? faEyeSlash : faEye} />
                        {token.hidden ? 'Hidden' : 'Hide'}
                    </button>
                )}
                {onTray && (
                    <button type="button" className="ttrpg-segment" title="Move to the tray" onClick={onTray}>
                        <FontAwesomeIcon icon={faInbox} />
                        To tray
                    </button>
                )}
                {onStatBlock && (
                    <button type="button" className="ttrpg-segment" aria-pressed={statBlockOpen} title="Stat block" onClick={onStatBlock}>
                        <FontAwesomeIcon icon={faBookOpen} />
                        Stats
                    </button>
                )}
                {onRemove && (
                    <button
                        type="button"
                        className="ttrpg-segment"
                        title={monster ? 'Remove from the map' : 'Remove from the table'}
                        onClick={onRemove}
                    >
                        <FontAwesomeIcon icon={monster ? faTrash : faUserXmark} />
                        Remove
                    </button>
                )}
            </div>

            <RowEditor
                // Another token starts over on its first tab, with its own forms.
                key={token.id}
                tabs={[
                    { id: 'numbers', label: 'Numbers', content: <StatsForm token={token} onSave={onSetStats} /> },
                    {
                        id: 'conditions',
                        label: 'Conditions',
                        scrolls: true,
                        content: <ConditionPicker system={system} conditions={token.conditions ?? []} down={downPlayer(token)} onChange={onSetConditions} />,
                    },
                    { id: 'size', label: 'Space', content: <div className="ttrpg-group__card"><SizeAndAura token={token} grid={grid} onSize={onSetSize} onAura={onSetAura} /></div> },
                    ...(onSetDetails ? [{ id: 'details', label: 'Details', content: <DetailsForm monster={token} atZero={detailsAtZero} onSave={onSetDetails} /> }] : []),
                ]}
            />
        </section>,
        document.querySelector('.ttrpg') ?? document.body,
    );
}

interface MapMenuProps
{
    name: string;
    at: Point;
    children: ReactNode;
    onClose: () => void;
}

/** A right-click menu on a thing of the map itself, laid out like a token's. */
function MapMenu({ name, at, children, onClose }: MapMenuProps)
{
    const card = useMenuAt(at, onClose);

    return createPortal(
        <section
            ref={card}
            className="ttrpg-panel ttrpg-popover ttrpg-token-menu"
            aria-label={name}
            onContextMenu={(event) => event.preventDefault()}
        >
            <div className="ttrpg-token-menu__head">
                <div className="ttrpg-row__main">
                    <span className="ttrpg-row__text">
                        <span className="ttrpg-row__name">{name}</span>
                    </span>
                </div>
                <button type="button" className="ttrpg-icon-button ttrpg-icon-button--small" aria-label="Close" title="Close (Esc)" onClick={onClose}>
                    <FontAwesomeIcon icon={faXmark} />
                </button>
            </div>

            {children}
        </section>,
        document.querySelector('.ttrpg') ?? document.body,
    );
}

interface PropMenuProps
{
    prop: Prop;
    /** The picture's name in the prop library, if it is still there. */
    name: string;
    at: Point;
    onChange: (prop: Prop) => void;
    /** Takes it off the map, which undo brings back. */
    onRemove: () => void;
    onClose: () => void;
}

/**
 * The right-click menu on a prop, in Edit and the GM view: whether the GM view drags it, hiding
 * it, and removing it.
 */
export function PropMenu({ prop, name, at, onChange, onRemove, onClose }: PropMenuProps)
{
    return (
        <MapMenu name={name} at={at} onClose={onClose}>
            <div className="ttrpg-token-menu__actions">
                <button
                    type="button"
                    className="ttrpg-segment"
                    aria-pressed={prop.movable === true}
                    title={prop.movable ? 'Pin in place' : 'Let it be dragged'}
                    onClick={() => onChange({ ...prop, movable: prop.movable ? undefined : true })}
                >
                    <FontAwesomeIcon icon={faUpDownLeftRight} />
                    Movable
                </button>
                <button
                    type="button"
                    className="ttrpg-segment"
                    aria-pressed={prop.hidden === true}
                    title={prop.hidden ? 'Show to the players' : 'Hide from the players'}
                    onClick={() => onChange({ ...prop, hidden: prop.hidden ? undefined : true })}
                >
                    <FontAwesomeIcon icon={prop.hidden ? faEyeSlash : faEye} />
                    {prop.hidden ? 'Hidden' : 'Hide'}
                </button>
                <button type="button" className="ttrpg-segment" title="Remove from the map" onClick={onRemove}>
                    <FontAwesomeIcon icon={faTrash} />
                    Remove
                </button>
            </div>
        </MapMenu>
    );
}

interface DoorMenuProps
{
    /** A wall with a door or window in it. */
    wall: Wall;
    at: Point;
    onChange: (wall: Wall) => void;
    onClose: () => void;
}

/**
 * The right-click menu on a door or window, in Edit and the GM view: open or closed, locked, and
 * whether a window lets light through.
 */
export function DoorMenu({ wall, at, onChange, onClose }: DoorMenuProps)
{
    const { open = false, window = false, locked = false, hidden = false } = wall.door ?? {};

    return (
        <MapMenu name={window ? 'Window' : 'Door'} at={at} onClose={onClose}>
            <div className="ttrpg-group__card">
                <SwitchRow
                    label="Open"
                    icon={window ? (open ? openWindow : closedWindow) : open ? faDoorOpen : faDoorClosed}
                    hint={hidden ? 'Reveal it first' : locked ? 'Unlock it first' : 'Tokens can go through'}
                    on={open}
                    disabled={locked || hidden}
                    onChange={() => onChange(toggleDoor(wall))}
                />
                {window && <SwitchRow label="See-through" icon={wall.blocksSight ? closedEye : faSun} hint={hidden ? 'Reveal it first' : open ? 'Close it first' : 'Off, like closed curtains'} on={!wall.blocksSight} disabled={hidden || open} onChange={(clear) => onChange({ ...wall, blocksSight: !clear })} />}
                <SwitchRow label="Locked" icon={faLock} hint="Stays closed when clicked" on={locked} onChange={() => onChange(lockDoor(wall))} />
                <SwitchRow label="Hidden" icon={faEyeSlash} hint="A plain wall to players" on={hidden} onChange={() => onChange(hideDoor(wall))} />
            </div>
        </MapMenu>
    );
}

interface ItemMenuProps
{
    /** What it belongs to, for screen readers. */
    name: string;
    at: Point;
    items: { label: string; icon: IconDefinition; onPick: () => void }[];
    onClose: () => void;
}

/** A right-click menu on something in a list, at the pointer: a chat message in the GM view, or a saved roll. */
export function ItemMenu({ name, at, items, onClose }: ItemMenuProps)
{
    const card = useMenuAt(at, onClose);

    return createPortal(
        <section ref={card} className="ttrpg-panel ttrpg-popover ttrpg-token-menu ttrpg-item-menu" aria-label={name} onContextMenu={(event) => event.preventDefault()}>
            {items.map(({ label, icon, onPick }) => (
                <button
                    key={label}
                    type="button"
                    className="ttrpg-item-menu__item"
                    onClick={() =>
                    {
                        onPick();
                        onClose();
                    }}
                >
                    <FontAwesomeIcon icon={icon} fixedWidth />
                    {label}
                </button>
            ))}
        </section>,
        document.querySelector('.ttrpg') ?? document.body,
    );
}
