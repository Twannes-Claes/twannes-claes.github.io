import { faChevronDown, faInbox } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useEffect, useLayoutEffect, useRef, useState, type DragEvent, type ReactNode, type RefObject } from 'react';

import { kindOf, stacksOf } from '../map/tray';
import type { Point, Token } from '../types';

import { carry, readyCarry } from './carry';
import { presetDragType, trayDragType } from './MapCanvas';
import { TokenFace } from './TokenPicture';

interface TrayProps
{
    /** On a phone: one slim row of faces. Elsewhere a panel of named tiles that folds. */
    slim: boolean;
    /** The monsters waiting on the open map's tray. */
    monsters: Token[];
    /** Takes a preset let go over the tray, in Edit; missing where presets are not dragged. */
    onPresetDrop?: (presetId: string) => void;
    /** Opens a monster's menu, with where on the page, see TokenMenu.tsx. */
    onMenu: (id: string, at: Point) => void;
    /** A monster on the map is being dragged, which lands here if let go over the tray. */
    carrying?: boolean;
}

/** What a preset, or a monster dragged off the map, is held over and lands on: the tray or its button. */
function useTrayDrop(box: RefObject<HTMLElement | null>, carrying: boolean, onPresetDrop?: (presetId: string) => void)
{
    // A preset held over the tray, to show it lands here.
    const [over, setOver] = useState(false);
    // The same for a monster dragged off the map, which is no drag the browser knows of: the map
    // holds the pointer, so its moves only pass by the window.
    const [held, setHeld] = useState(false);

    useEffect(() =>
    {
        if (!carrying)
            return;

        const track = (event: PointerEvent) =>
        {
            const rect = box.current?.getBoundingClientRect();

            setHeld(rect !== undefined && event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom);
        };

        window.addEventListener('pointermove', track, true);

        return () =>
        {
            window.removeEventListener('pointermove', track, true);
            setHeld(false);
        };
    }, [box, carrying]);

    const accepts = (event: DragEvent) => Boolean(onPresetDrop) && event.dataTransfer.types.includes(presetDragType);

    const drop = {
        onDragOver: (event: DragEvent) =>
        {
            if (!accepts(event))
                return;

            event.preventDefault();
            event.dataTransfer.dropEffect = 'copy';
            setOver(true);
        },
        onDragLeave: (event: DragEvent) =>
        {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null))
                setOver(false);

        },
        onDrop: (event: DragEvent) =>
        {
            const presetId = event.dataTransfer.getData(presetDragType);

            setOver(false);

            if (!onPresetDrop || !presetId)
                return;

            event.preventDefault();
            onPresetDrop(presetId);
        },
    };

    return { over: over || held, drop };
}

/**
 * The open map's tray, bottom left in Edit and the GM view, and over the bar on a phone, where
 * TrayButton opens it: monsters made ready off the grid, hidden, to drag onto the map when they are
 * needed, see Monster staging in PLAN.md. The same ones are one tile with how many there are, and each
 * drag takes one. A monster dragged off the map and let go over it goes onto
 * it, see ontoTray in MapEditor.tsx. A click or right click opens one's menu, as on the map.
 */
export function Tray({ slim, monsters, onPresetDrop, onMenu, carrying = false }: TrayProps)
{
    const box = useRef<HTMLElement>(null);
    const { over, drop } = useTrayDrop(box, carrying, onPresetDrop);

    // The tiles drawn: the stacks on the tray, and those that just left it, kept until they have
    // faded out where they stood. Under reduced motion they go at once.
    const stacks = stacksOf(monsters);
    const [kept, setKept] = useState(stacks);
    const [keptFor, setKeptFor] = useState(monsters);
    const calm = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (monsters !== keptFor)
    {
        setKeptFor(monsters);
        setKept((current) => [
            ...current.flatMap((tile) =>
            {
                const now = stacks.find((stack) => stack.key === tile.key);

                return now ? [now] : calm ? [] : [tile];
            }),
            ...stacks.filter((stack) => !current.some((tile) => tile.key === stack.key)),
        ]);
    }

    // Where each tile stood in the list, so the rest glide into place once one goes or comes, and the
    // tiles fading out now, so each fades once. Not where on the page, as the whole tray moves too.
    const places = useRef(new Map<string, { left: number; top: number }>());
    const fading = useRef(new Set<string>());

    useLayoutEffect(() =>
    {
        const tiles = [...(box.current?.querySelectorAll<HTMLElement>('[data-tile]') ?? [])];
        const before = places.current;

        places.current = new Map(tiles.map((tile) => [tile.dataset.tile ?? '', { left: tile.offsetLeft, top: tile.offsetTop }]));

        if (calm || !box.current)
            return;

        // Timed like every panel, see the motion in styles/ttrpg.css.
        const style = getComputedStyle(box.current);
        const timing = { duration: parseFloat(style.getPropertyValue('--ttrpg-swift')), easing: style.getPropertyValue('--ttrpg-ease') };

        for (const tile of tiles)
        {
            const id = tile.dataset.tile ?? '';
            const was = before.get(id);
            const now = places.current.get(id);

            if (!stacks.some((stack) => stack.key === id))
            {
                if (fading.current.has(id))
                    continue;

                fading.current.add(id);
                // Cancelled when it comes back first, and then it stays.
                tile.animate({ opacity: [1, 0], scale: [1, 0.8] }, { ...timing, fill: 'forwards' }).finished.then(
                    () =>
                    {
                        fading.current.delete(id);
                        setKept((current) => current.filter((other) => other.key !== id));
                    },
                    () => fading.current.delete(id),
                );
            }
            else if (fading.current.has(id))
            {
                for (const motion of tile.getAnimations())
                    motion.cancel();

            }
            else if (!was && before.size > 0)
                tile.animate({ opacity: [0, 1], scale: [0.8, 1] }, timing);
            else if (was && now && (was.left !== now.left || was.top !== now.top))
                tile.animate({ translate: [`${was.left - now.left}px ${was.top - now.top}px`, '0 0'] }, timing);

        }
    }, [kept, stacks, calm]);

    // The menu opens beside the tile, as a right click on the map opens it beside the token.
    const open = (id: string, tile: HTMLElement) =>
    {
        const { right, top } = tile.getBoundingClientRect();

        onMenu(id, { x: right, y: top });
    };

    return (
        <section
            ref={box}
            className={`ttrpg-panel ttrpg-tray${slim ? '' : ' ttrpg-tray--folds'}${over ? ' ttrpg-tray--over' : ''}`}
            aria-label="Tray"
            {...drop}
        >
            <TrayFold slim={slim} count={monsters.length}>
                {kept.length === 0 ? (
                    <p className="ttrpg-tray__empty">
                        <FontAwesomeIcon icon={faInbox} />
                        {slim ? 'Drop a monster here to keep it ready' : onPresetDrop ? 'Drop presets or monsters here' : 'Drop monsters here'}
                    </p>
                ) : (
                    <ul
                        className="ttrpg-tray__list"
                        onWheel={(event) =>
                        {
                        // A mouse wheel only turns one way, and the row runs the other.
                            event.currentTarget.scrollLeft += event.deltaY;
                        }}
                    >
                        {kept.map(({ key, monsters: same }) =>
                        {
                            const [next] = same;
                            const name = same.length > 1 ? kindOf(next) : next.name;
                            const label = same.length > 1 ? `${name} ×${same.length}` : name;

                            return (
                                <li key={key} data-tile={key} inert={!stacks.some((stack) => stack.key === key)}>
                                    <button
                                        type="button"
                                        className={slim ? 'ttrpg-tray__tile' : 'ttrpg-library__item ttrpg-preset-tile'}
                                        aria-label={label}
                                        title={label}
                                        draggable
                                        onPointerEnter={readyCarry}
                                        onDragStart={(event) =>
                                        {
                                            event.dataTransfer.setData(trayDragType, next.id);
                                            event.dataTransfer.effectAllowed = 'move';
                                            carry(event, next);
                                        }}
                                        onDragEnd={() => carry(null, null)}
                                        onClick={(event) => open(next.id, event.currentTarget)}
                                        onContextMenu={(event) =>
                                        {
                                            event.preventDefault();
                                            open(next.id, event.currentTarget);
                                        }}
                                    >
                                        <TokenFace {...next} />
                                        {!slim && <span className="ttrpg-preset-tile__name">{name}</span>}
                                        {same.length > 1 && <span className="ttrpg-tray__count">{same.length}</span>}
                                    </button>
                                </li>
                            );
                        })}
                    </ul>
                )}
            </TrayFold>
        </section>
    );
}

/** Folds the tray to its title, to give the map more room, as the map panel does. Not the slim one. */
function TrayFold({ slim, count, children }: { slim: boolean; count: number; children: ReactNode })
{
    if (slim)
        return children;

    return (
        <details open>
            <summary>
                <h2 className="ttrpg-subhead">Tray</h2>
                {count > 0 && <span className="ttrpg-tray__count">{count}</span>}
                <FontAwesomeIcon icon={faChevronDown} className="ttrpg-tray__chevron" />
            </summary>
            <div className="ttrpg-tray__body">{children}</div>
        </details>
    );
}

interface TrayButtonProps extends Pick<TrayProps, 'onPresetDrop' | 'carrying'>
{
    /** In the GM's dock rather than the bar of Edit. */
    dock: boolean;
    /** How many monsters wait. */
    count: number;
    open: boolean;
    onClick: () => void;
    /** Something is dragged that can go onto it. */
    ready: boolean;
}

/** Opens the tray on a phone, from the bar at the bottom. What can go onto the tray can be let go on it too. */
export function TrayButton({ dock, count, open, onClick, ready, carrying = false, onPresetDrop }: TrayButtonProps)
{
    const box = useRef<HTMLButtonElement>(null);
    const { over, drop } = useTrayDrop(box, carrying, onPresetDrop);

    return (
        <button
            ref={box}
            type="button"
            className={`ttrpg-tray__button ${dock ? 'ttrpg-segment' : 'ttrpg-icon-button ttrpg-rail__sheet'}${ready ? ' ttrpg-tray__button--ready' : ''}${over ? ' ttrpg-tray__button--over' : ''}`}
            aria-pressed={dock ? open : undefined}
            aria-expanded={open}
            aria-label={count > 0 ? `Tray, ${count}` : 'Tray'}
            title="Monsters kept ready"
            onClick={onClick}
            {...drop}
        >
            <FontAwesomeIcon icon={faInbox} />
            {count > 0 && <span className="ttrpg-tray__count">{count}</span>}
        </button>
    );
}
