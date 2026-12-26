import { faDiceD20, faPen, faTrash } from '@fortawesome/free-solid-svg-icons';
import { useRef, useState, type ReactNode } from 'react';

import type { Point, SavedRoll, SetRoll } from '../types';

import { diceName } from '../map/dice';
import { confirmAction } from '../services/confirm';
import { fail } from '../services/notify';

import { Fold } from './Fold';
import { ItemMenu } from './TokenMenu';
import { typesAtOnce } from './useKeys';

/** A player's saved rolls and what they do with them, see convex/dice.ts. Both fail with the message to show. */
export interface Saved
{
    rows: SavedRoll[];
    /** Gives its id. */
    onSave: (row: Omit<SavedRoll, 'id'>, id?: string) => Promise<string>;
    onDelete: (id: string) => Promise<unknown>;
}

/** How long a finger rests on a row before its menu opens, as on a token, see holdDelay in map/view.ts. */
const holdDelay = 450;

interface RowProps
{
    row: SavedRoll;
    /** Its menu is open, so the finger that held it does not roll on the way up. */
    held: boolean;
    disabled: boolean;
    /** Its name is a field. Ready to type in on a touch screen too when someone asked to rename it. */
    naming?: 'new' | 'rename';
    onName: (name: string) => void;
    onThrow: () => void;
    onMenu: (at: Point) => void;
}

function Row({ row, held, disabled, naming, onName, onThrow, onMenu }: RowProps)
{
    const timer = useRef(0);
    const letGo = () => window.clearTimeout(timer.current);

    // Under the row, lined up with its edge. ItemMenu keeps a few pixels from the point it is given.
    const open = (element: HTMLElement) =>
    {
        const { left, bottom } = element.getBoundingClientRect();

        onMenu({ x: left - 6, y: bottom });
    };

    return (
        <li
            className="ttrpg-row ttrpg-glides ttrpg-saved__row"
            // An iPhone has no contextmenu for a finger that holds, so that is timed here.
            onPointerDown={({ currentTarget, pointerType }) =>
            {
                letGo();

                if (pointerType !== 'mouse')
                    timer.current = window.setTimeout(() => open(currentTarget), holdDelay);

            }}
            onPointerUp={letGo}
            onPointerCancel={letGo}
            onPointerLeave={letGo}
            onContextMenu={(event) =>
            {
                event.preventDefault();
                letGo();
                open(event.currentTarget);
            }}
        >
            <span className="ttrpg-row__main">
                {naming ? (
                    <input
                        type="text"
                        className="ttrpg-row__input"
                        aria-label="Name"
                        placeholder="Name"
                        maxLength={30}
                        enterKeyHint="done"
                        autoComplete="off"
                        autoFocus={typesAtOnce || naming === 'rename'}
                        defaultValue={row.name}
                        // Holding the field selects what is in it.
                        onPointerDown={(event) => event.stopPropagation()}
                        onContextMenu={(event) => event.stopPropagation()}
                        onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
                        onBlur={(event) => onName(event.target.value.trim())}
                    />
                ) : (
                    <span className="ttrpg-row__name">{row.name}</span>
                )}
            </span>
            <button type="button" className="ttrpg-segment ttrpg-segment--block" disabled={disabled} aria-label={`${row.name} roll ${diceName(row)}`.trim()} onClick={() => !held && onThrow()}>
                {diceName(row)}
            </button>
        </li>
    );
}

interface SavedRowsProps
{
    saved: Saved;
    /** The dice are still rolling. */
    disabled: boolean;
    /** Advantage and disadvantage, while there is a d20 for them. */
    edges: ReactNode;
    edged: boolean;
    /** The one just saved, whose name can be typed at once. */
    newId?: string;
    onThrow: (roll: SetRoll) => void;
    onChange: (row: SavedRoll) => void;
}

/** The Saved tab of a player's dice panel. A tap throws one, and holding a row or a right click changes it. */
export function SavedRows({ saved, disabled, edges, edged, newId, onThrow, onChange }: SavedRowsProps)
{
    const [menu, setMenu] = useState<{ row: SavedRoll; at: Point } | null>(null);

    const [renaming, setRenaming] = useState<string>();
    // The new one that has its name, or was left without.
    const [named, setNamed] = useState<string>();

    const rename = (row: SavedRoll, name: string) =>
    {
        setRenaming(undefined);
        setNamed(newId);

        if (name !== row.name)
            saved.onSave({ ...row, name }, row.id).catch(fail());

    };

    const remove = (row: SavedRoll) =>
        void confirmAction(`Delete ${row.name || diceName(row)}?`, 'Delete').then((yes) => yes && saved.onDelete(row.id).catch(fail()));

    return (
        <div className="ttrpg-popover__body">
            <Fold open={edged}>
                <div className="ttrpg-picks">{edges}</div>
            </Fold>
            <Fold open={saved.rows.length === 0}>
                <p className="ttrpg-empty">No saved rolls yet. Save one from the Roll tab.</p>
            </Fold>
            <ul className="ttrpg-rows ttrpg-saved__rows">
                {saved.rows.map((row) => (
                    <Row
                        key={row.id}
                        row={row}
                        held={menu !== null}
                        disabled={disabled}
                        naming={row.id === renaming ? 'rename' : row.id === newId && newId !== named ? 'new' : undefined}
                        onName={(name) => rename(row, name)}
                        onThrow={() => onThrow(row)}
                        onMenu={(at) => setMenu({ row, at })}
                    />
                ))}
            </ul>
            {menu && (
                <ItemMenu
                    name={menu.row.name || diceName(menu.row)}
                    at={menu.at}
                    items={[
                        { label: 'Rename', icon: faPen, onPick: () => setRenaming(menu.row.id) },
                        { label: 'Change', icon: faDiceD20, onPick: () => onChange(menu.row) },
                        { label: 'Delete', icon: faTrash, onPick: () => remove(menu.row) },
                    ]}
                    onClose={() => setMenu(null)}
                />
            )}
        </div>
    );
}
