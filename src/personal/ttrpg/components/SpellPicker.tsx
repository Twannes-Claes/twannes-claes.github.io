import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import type { CSSProperties } from 'react';

import type { Mark, SpellElement } from '../types';

import { elements } from '../content/elements';

interface SpellPickerProps
{
    /** The area just drawn, which the picker sits at the end of. */
    mark: Mark;
    onCast: (element: SpellElement) => void;
    /** Picks everyone in it to hit, see HitSheet.tsx. */
    onHit?: () => void;
}

/**
 * The elements an area just drawn can play as a spell effect on every screen, see
 * map/spells.ts, and Hit for who stands in it. On the map at the shape's far end, moving with it,
 * like a note pin.
 */
export function SpellPicker({ mark, onCast, onHit }: SpellPickerProps)
{
    return (
        <div className="ttrpg-pin-at ttrpg-pin-at--open" style={{ '--x': mark.to.x, '--y': mark.to.y } as CSSProperties}>
            <div className="ttrpg-panel ttrpg-spells" role="group" aria-label="This area">
                {elements.map(({ element, name, icon }) => (
                    <button key={element} type="button" className="ttrpg-segment" title={`Play ${name.toLowerCase()} here`} aria-label={name} onClick={() => onCast(element)}>
                        <FontAwesomeIcon icon={icon} />
                    </button>
                ))}
                {onHit && (
                    <div className="ttrpg-spells__hit">
                        <button type="button" className="ttrpg-segment" onClick={onHit}>
                            Hit
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
}
