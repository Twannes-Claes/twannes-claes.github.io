import { faCircle, faDrawPolygon, faDroplet, faPalette } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';

import { mistColors, type MistLook } from '../map/fog';

import { Slider } from './FogPanel';
import { Fold } from './Fold';
import { RingPicker } from './RingPicker';
import { SettingRow } from './SettingGroup';
import { useTouchScreen } from './useKeys';
import { SnapRow } from './WallPanel';

interface MistPanelProps
{
    /** A circle dragged out from the middle, or a polygon clicked corner by corner. */
    circle: boolean;
    onCircle: (circle: boolean) => void;
    look: MistLook;
    onLook: (look: MistLook) => void;
    /** Shared with the walls, see SnapRow. */
    snap: number;
    onSnap: (snap: number) => void;
}

/**
 * The mist tool's settings: its shape, drawn like Reveal's, and the colour and density of the
 * next area, a swatch or any colour. The eraser takes an area away again.
 */
export function MistPanel({ circle, onCircle, look, onLook, snap, onSnap }: MistPanelProps)
{
    const touch = useTouchScreen();

    return (
        <section className="ttrpg-panel ttrpg-properties ttrpg-settings ttrpg-mist" aria-label="Mist">
            <h2>Mist</h2>

            <div className="ttrpg-settings__choices">
                <button
                    type="button"
                    className="ttrpg-segment"
                    aria-pressed={!circle}
                    title="Click corners, then the first again"
                    onClick={() => onCircle(false)}
                >
                    <FontAwesomeIcon icon={faDrawPolygon} />
                    Polygon
                </button>
                <button
                    type="button"
                    className="ttrpg-segment"
                    aria-pressed={circle}
                    title="Drag from the middle out"
                    onClick={() => onCircle(true)}
                >
                    <FontAwesomeIcon icon={faCircle} />
                    Circle
                </button>
            </div>

            <div className="ttrpg-group__card">
                {touch && (
                    <Fold open={!circle}>
                        <SnapRow snap={snap} onSnap={onSnap} />
                    </Fold>
                )}
                <SettingRow label="Colour" icon={faPalette} stacked>
                    <RingPicker value={look.color} onChange={(color) => onLook({ ...look, color })} label="Mist colour" colours={mistColors} />
                </SettingRow>
                <Slider
                    label="Density"
                    icon={faDroplet}
                    hint="From a faint haze to hiding the map"
                    shown={`${Math.round(look.density * 100)}%`}
                    value={look.density}
                    min={0.2}
                    max={1}
                    step={0.05}
                    onChange={(density) => onLook({ ...look, density })}
                />
            </div>

            {!touch && !circle && (
                <ul className="ttrpg-keys" aria-label="Keys">
                    <li>
                        <kbd>Shift</kbd> Straight lines
                    </li>
                    <li>
                        <kbd>Esc</kbd> Drop the shape
                    </li>
                </ul>
            )}
        </section>
    );
}
