import { faBolt, faFire, faFlask, faSnowflake, faSun, type IconDefinition } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import type { CSSProperties } from 'react';

import type { Mark, SpellElement } from '../types';

const elements: { element: SpellElement; name: string; icon: IconDefinition }[] = [
    { element: 'fire', name: 'Fire', icon: faFire },
    { element: 'frost', name: 'Frost', icon: faSnowflake },
    { element: 'lightning', name: 'Lightning', icon: faBolt },
    { element: 'acid', name: 'Acid', icon: faFlask },
    { element: 'radiant', name: 'Radiant', icon: faSun },
];

interface SpellPickerProps
{
    /** The ruler or area just drawn, which the picker sits at the end of. */
    mark: Mark;
    onCast: (element: SpellElement) => void;
    /** Picks everyone in a circle or a cone to hit, see HitSheet.tsx. Not for a line. */
    onHit?: () => void;
}

/**
 * The elements a ruler or area just drawn can play as a spell effect on every screen, see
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
