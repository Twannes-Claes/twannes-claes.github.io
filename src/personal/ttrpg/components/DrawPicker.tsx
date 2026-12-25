import { faEraser, faPalette, faPen, faPenNib } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import type { Pen } from '../types';

import { penWidths } from '../map/drawings';

import { Slider } from './FogPanel';
import { Fold } from './Fold';
import { RingPicker } from './RingPicker';
import { SettingRow } from './SettingGroup';
import { usePhone } from './useKeys';

/** What the draw tool does: draw a line, or erase lines, see map/drawings.ts. */
export type Sketch = 'draw' | 'rub-out';

interface DrawPickerProps
{
    /** The tool on now, the draw tool's or any other, which leaves it off. */
    tool: string;
    onSketch: (next: Sketch | null) => void;
    pen: Pen;
    onPen: (pen: Pen) => void;
    /** The colour a line gets with none picked: the player's ring colour or the GM's. */
    colour: string;
}

/** What is in the pen: its colour and how thick, for both looks below. */
function penParts({ pen, onPen, colour }: Pick<DrawPickerProps, 'pen' | 'onPen' | 'colour'>)
{
    return {
        rings: <RingPicker value={pen.color ?? colour} onChange={(color) => onPen({ ...pen, color })} label="Pen colour" />,
        thickness: <Slider label="Thickness" icon={faPenNib} shown={String(pen.width)} value={pen.width} min={penWidths.min} max={penWidths.max} step={1} onChange={(width) => onPen({ ...pen, width })} />,
    };
}

/** The pen on two slim lines, for a phone and the player's bar, see TabBar.tsx. */
export function PenStrip({ tool, onSketch, ...rest }: DrawPickerProps)
{
    const { rings, thickness } = penParts(rest);

    return (
        <div className="ttrpg-draw">
            <span className="ttrpg-draw__line">
                <button type="button" className="ttrpg-segment" aria-pressed={tool === 'draw'} aria-label="Pen" title="Pen" onClick={() => onSketch('draw')}>
                    <FontAwesomeIcon icon={faPen} />
                </button>
                <button type="button" className="ttrpg-segment" aria-pressed={tool === 'rub-out'} aria-label="Eraser" title="Eraser" onClick={() => onSketch('rub-out')}>
                    <FontAwesomeIcon icon={faEraser} />
                </button>
                <span className="ttrpg-draw__width" inert={tool !== 'draw'}>{thickness}</span>
            </span>
            <Fold open={tool === 'draw'}>{rings}</Fold>
        </div>
    );
}

/**
 * Drawing on the map in the GM's dock, beside the ruler and working
 * like it: pressing it turns it on to draw, and its pop-out picks drawing or erasing, see
 * RulerPicker.tsx. While drawing, it also picks the colour and how thick. Pressing it again puts
 * it away.
 */
export function DrawPicker({ tool, onSketch, ...rest }: DrawPickerProps)
{
    const sketch = tool === 'draw' || tool === 'rub-out' ? tool : null;
    const phone = usePhone();
    const { rings, thickness } = penParts(rest);

    return (
        <span className="ttrpg-pop">
            <button
                type="button"
                className="ttrpg-segment"
                aria-pressed={sketch !== null}
                aria-expanded={sketch !== null}
                title="Draw for everyone"
                onClick={() => onSketch(sketch ? null : 'draw')}
            >
                <FontAwesomeIcon icon={faPen} />
                Draw
            </button>
            {sketch && phone && (
                <span className="ttrpg-panel ttrpg-pop__menu" role="group" aria-label="Draw">
                    <PenStrip tool={tool} onSketch={onSketch} {...rest} />
                </span>
            )}
            {sketch && !phone && (
                <span className="ttrpg-panel ttrpg-pop__menu ttrpg-pop__panel" role="group" aria-label="Draw">
                    <span className="ttrpg-subhead">Draw</span>
                    <span className="ttrpg-settings__choices">
                        <button type="button" className="ttrpg-segment" aria-pressed={sketch === 'draw'} onClick={() => onSketch('draw')}>
                            <FontAwesomeIcon icon={faPen} />
                            Pen
                        </button>
                        <button type="button" className="ttrpg-segment" aria-pressed={sketch === 'rub-out'} onClick={() => onSketch('rub-out')}>
                            <FontAwesomeIcon icon={faEraser} />
                            Eraser
                        </button>
                    </span>
                    <Fold open={sketch === 'draw'}>
                        <span className="ttrpg-group__card">
                            <SettingRow label="Colour" icon={faPalette} stacked>
                                {rings}
                            </SettingRow>
                            {thickness}
                        </span>
                    </Fold>
                    <span key={sketch} className="ttrpg-pop__hint">{sketch === 'draw' ? 'Drag on the map to draw' : 'Drag over lines to erase'}</span>
                </span>
            )}
        </span>
    );
}
