import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import type { CSSProperties } from 'react';

import { wikiImage } from '../content/cutouts';
import type { Element } from '../content/elements';

/** An element's symbol in a gold ring. Decoration, so what is around it says which. */
export function Medal({ element }: { element: Element })
{
    return (
        <span
            className="sky-medal"
            style={{ '--el': element.color } as CSSProperties}
            aria-hidden="true"
        >
            {element.symbol ? (
                <img src={wikiImage(element.symbol, 160)} alt="" referrerPolicy="no-referrer" />
            ) : (
                <FontAwesomeIcon icon={element.icon} />
            )}
        </span>
    );
}
