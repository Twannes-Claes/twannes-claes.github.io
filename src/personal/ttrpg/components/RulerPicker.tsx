import { faCircle, faMagnet, faMinus, faRulerHorizontal, faWifi, type IconDefinition } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';

import { SwitchRow } from './SettingGroup';
import { useTouchScreen } from './useKeys';

/** The ruler, which only measures, or a line, a circle or a cone for an area of effect, see map/tools.ts. */
export type Measure = 'measure' | 'line' | 'area' | 'cone';

const measures: { id: Measure; label: string; icon: IconDefinition; title: string }[] = [
    { id: 'measure', label: 'Measure', icon: faRulerHorizontal, title: 'Drag from one spot to another' },
    { id: 'line', label: 'Line', icon: faMinus, title: 'Drag the way it goes' },
    { id: 'area', label: 'Circle', icon: faCircle, title: 'Drag from the middle out' },
    { id: 'cone', label: 'Cone', icon: faWifi, title: 'Drag from the tip out' },
];

interface RulerPickerProps
{
    /** The tool on now, the ruler's or any other, which leaves the ruler off. */
    tool: string;
    onMeasure: (next: Measure | null) => void;
}

/** What the ruler draws, for its pop-out here, the player's bar and the GM's on a phone. */
export function MeasureChoices({ tool, onMeasure }: RulerPickerProps)
{
    return measures.map(({ id, label, icon, title }) => (
        <button key={id} type="button" className="ttrpg-segment" aria-pressed={tool === id} title={title} onClick={() => onMeasure(id)}>
            <FontAwesomeIcon icon={icon} />
            {label}
        </button>
    ));
}

export interface SnapProps
{
    snap: boolean;
    onSnap: (snap: boolean) => void;
}

/**
 * On the grid, or off it as with Alt, for a finger: one switch for all the ruler draws and Reveal
 * alike.
 */
export function SnapSwitch({ snap, onSnap }: SnapProps)
{
    const touch = useTouchScreen();

    return touch && <SwitchRow label="Snap to grid" icon={faMagnet} on={snap} onChange={onSnap} />;
}

/** The same switch as a tile, behind a line beside a strip's choices. */
export function SnapTile({ snap, onSnap }: SnapProps)
{
    const touch = useTouchScreen();

    return touch && (
        <>
            <span className="ttrpg-strip__line" />
            <button type="button" className="ttrpg-segment" aria-pressed={snap} aria-label="Snap to grid" onClick={() => onSnap(!snap)}>
                <FontAwesomeIcon icon={faMagnet} />
                Snap
            </button>
        </>
    );
}

/**
 * The ruler in the GM's dock. Pressing it turns it on to measure, and while it is on a pop-out
 * above it picks that, a line, a circle or a cone, like Reveal's, see PlayDock.tsx. Pressing it
 * again puts it away.
 */
export function RulerPicker({ tool, onMeasure, snap, onSnap }: RulerPickerProps & SnapProps)
{
    const on = measures.some((measure) => measure.id === tool);

    return (
        <span className="ttrpg-pop">
            <button
                type="button"
                className="ttrpg-segment"
                aria-pressed={on}
                aria-expanded={on}
                title="Measure"
                onClick={() => onMeasure(on ? null : 'measure')}
            >
                <FontAwesomeIcon icon={faRulerHorizontal} />
                Ruler
            </button>
            {on && (
                <span className="ttrpg-panel ttrpg-pop__menu" role="group" aria-label="Ruler">
                    <span className="ttrpg-pop__row">
                        <MeasureChoices tool={tool} onMeasure={onMeasure} />
                    </span>
                    <SnapSwitch snap={snap} onSnap={onSnap} />
                </span>
            )}
        </span>
    );
}
