import { faBolt, faFire, faFlask, faSnowflake, faSun, type IconDefinition } from '@fortawesome/free-solid-svg-icons';

import type { SpellElement } from '../types';

/** The spell effects to pick from, beside an area and with the damage of an area hit. */
export const elements: { element: SpellElement; name: string; icon: IconDefinition }[] = [
    { element: 'fire', name: 'Fire', icon: faFire },
    { element: 'frost', name: 'Frost', icon: faSnowflake },
    { element: 'lightning', name: 'Lightning', icon: faBolt },
    { element: 'acid', name: 'Acid', icon: faFlask },
    { element: 'radiant', name: 'Radiant', icon: faSun },
];
