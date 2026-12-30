import type { CSSProperties } from 'react';

import { wikiImage } from '../content/cutouts';
import type { Element } from '../content/elements';

/** An element's symbol from the games. Decoration, so what is around it says which. */
export function Medal({ element }: { element: Element })
{
    return (
        <span
            className="sky-medal"
            style={{ '--el': element.color } as CSSProperties}
            aria-hidden="true"
        >
            <img src={wikiImage(element.symbol, 160)} alt="" referrerPolicy="no-referrer" />
        </span>
    );
}
