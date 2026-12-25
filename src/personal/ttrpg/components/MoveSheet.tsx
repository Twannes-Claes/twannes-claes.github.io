import { faPersonWalking, faShoePrints } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import type { CSSProperties } from 'react';

import type { Token } from '../types';

import type { PendingMove } from '../map/view';

import { SettingGroup, SettingRow } from './SettingGroup';
import { useKeydown } from './useKeys';

interface MoveSheetProps
{
    /** The path waiting, or null when there is none. */
    move: PendingMove | null;
    token: Token | undefined;
    onMove: () => void;
    onCancel: () => void;
}

/**
 * Asks whether to walk a path a player let go of, from the bottom of the screen where a thumb
 * reaches. Past the token's speed it says so but still lets it move, the game master rules on
 * dashing; onto someone else it cannot move at all. Enter moves, Esc or a right click on the map
 * cancels, see map/view.ts.
 */
export function MoveSheet({ move, token, onMove, onCancel }: MoveSheetProps)
{
    const open = move && token ? { move, token } : null;

    useKeydown((event) =>
    {
        if (event.key === 'Escape')
            onCancel();
        else if (event.key === 'Enter' && open && !open.move.blocked)
            onMove();

    }, open !== null);

    if (!open)
        return null;

    return <Sheet {...open} onMove={onMove} onCancel={onCancel} />;
}

interface SheetProps
{
    move: PendingMove;
    token: Token;
    onMove: () => void;
    onCancel: () => void;
}

function Sheet({ move, token, onMove, onCancel }: SheetProps)
{
    const over = move.feet > token.speed;
    let note = `${token.speed - move.feet} ft left after this`;

    if (move.blocked)
        note = 'Someone is already standing there';
    else if (over)
        note = `${move.feet - token.speed} ft past their speed`;

    return (
        <div
            className={`ttrpg-panel ttrpg-sheet ttrpg-walk${move.blocked || over ? ' ttrpg-walk--warning' : ''}`}
            role="dialog"
            aria-label={`Move ${token.name}`}
        >
            <SettingGroup title={token.name}>
                <SettingRow label={`${move.feet} of ${token.speed} ft`} icon={faShoePrints} hint={note} stacked>
                    {/* How much of the token's speed the path uses, full and red once past it. */}
                    <div
                        className={`ttrpg-walk__bar${over ? ' ttrpg-walk__bar--over' : ''}`}
                        style={{ '--fill': over ? '100%' : `${(move.feet / token.speed) * 100}%` } as CSSProperties}
                        aria-hidden="true"
                    />
                </SettingRow>
            </SettingGroup>
            <div className="ttrpg-popover__foot ttrpg-pinned">
                <button type="button" className="ttrpg-segment ttrpg-segment--block" onClick={onCancel}>
                    Cancel
                    <kbd>Esc</kbd>
                </button>
                <button
                    type="button"
                    className="ttrpg-segment ttrpg-segment--block ttrpg-segment--confirm"
                    disabled={move.blocked}
                    onClick={onMove}
                >
                    <FontAwesomeIcon icon={faPersonWalking} />
                    Move
                    <kbd>Enter</kbd>
                </button>
            </div>
        </div>
    );
}
