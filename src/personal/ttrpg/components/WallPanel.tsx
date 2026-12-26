import { faCircle, faDoorClosed, faDrawPolygon, faHandPointer, faLock, faMagnet, type IconDefinition } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';

import { closedWindow } from '../content/windowIcons';
import { Fold } from './Fold';
import { RowLabel, SettingRow } from './SettingGroup';
import { useTouchScreen } from './useKeys';

/**
 * What the walls tool does: draw walls, drag round ones for trees and pillars, or step the wall
 * clicked through door or window and back.
 */
export type WallKind = 'wall' | 'ring' | 'door' | 'window';

const kinds: { id: WallKind; label: string; title: string; icon: IconDefinition }[] = [
    { id: 'wall', label: 'Wall', title: 'Click to chain walls', icon: faDrawPolygon },
    { id: 'ring', label: 'Round wall', title: 'Drag from the middle out', icon: faCircle },
    {
        id: 'door',
        label: 'Door',
        title: 'Click a wall to make a door',
        icon: faDoorClosed,
    },
    {
        id: 'window',
        label: 'Window',
        title: 'Click a wall to make a window',
        icon: closedWindow,
    },
];

/** Snap points per cell side, short enough for five in a row, with the full name as the tip. */
const snaps = [
    { steps: 1, label: 'Cell', title: 'Grid corners' },
    { steps: 2, label: '½', title: 'Half cells' },
    { steps: 4, label: '¼', title: 'Quarter cells' },
    { steps: 8, label: '⅛', title: 'Eighth cells' },
    { steps: 0, label: 'Off', title: 'No snapping' },
];

interface SnapProps
{
    /** Snap points per cell side, 0 for none. */
    snap: number;
    onSnap: (snap: number) => void;
}

/** How finely corners snap to the grid, for walls and mist alike. */
export function SnapRow({ snap, onSnap }: SnapProps)
{
    return (
        <SettingRow label="Snap" icon={faMagnet} stacked>
            <div className="ttrpg-settings__choices">
                {snaps.map((choice) => (
                    <button
                        key={choice.steps}
                        type="button"
                        className="ttrpg-segment"
                        aria-pressed={snap === choice.steps}
                        aria-label={choice.title}
                        title={choice.title}
                        onClick={() => onSnap(choice.steps)}
                    >
                        {choice.label}
                    </button>
                ))}
            </div>
        </SettingRow>
    );
}

interface WallPanelProps extends SnapProps
{
    kind: WallKind;
    onKind: (kind: WallKind) => void;
}

/**
 * The walls tool's settings: draw walls, drag round ones, or turn a drawn wall into a door or
 * a window and back, and how finely new walls snap to the grid. Alt still places freely.
 */
export function WallPanel({ kind, onKind, snap, onSnap }: WallPanelProps)
{
    const touch = useTouchScreen();
    const cuts = kind === 'door' || kind === 'window';
    const thing = kind === 'window' ? 'window' : 'door';

    return (
        <section className="ttrpg-panel ttrpg-properties ttrpg-settings" aria-label="Walls and doors">
            <h2>Walls and doors</h2>

            <div className="ttrpg-settings__choices ttrpg-settings__choices--pairs">
                {kinds.map((choice) => (
                    <button
                        key={choice.id}
                        type="button"
                        className="ttrpg-segment"
                        aria-pressed={kind === choice.id}
                        title={choice.title}
                        onClick={() => onKind(choice.id)}
                    >
                        <FontAwesomeIcon icon={choice.icon} />
                        {choice.label}
                    </button>
                ))}
            </div>

            <Fold open={cuts}>
                <div className="ttrpg-group__card">
                    <div className="ttrpg-group__row">
                        <RowLabel label={`${touch ? 'Tap' : 'Click'} a wall`} icon={faHandPointer} hint={`Makes a ${thing}, then opens it, then a wall again`} />
                    </div>
                    <div className="ttrpg-group__row">
                        <RowLabel label={`${touch ? 'Hold' : 'Right-click'} a ${thing}`} icon={faLock} hint={kind === 'window' ? 'Lock it or draw the curtains' : 'Lock it'} />
                    </div>
                </div>
            </Fold>
            <Fold open={!cuts}>
                <div className="ttrpg-group__card">
                    <SnapRow snap={snap} onSnap={onSnap} />
                </div>
                {!touch && (
                    <ul className="ttrpg-keys" aria-label="Keys">
                        <li>
                            <kbd>Alt</kbd> No snap
                        </li>
                    </ul>
                )}
            </Fold>
        </section>
    );
}
