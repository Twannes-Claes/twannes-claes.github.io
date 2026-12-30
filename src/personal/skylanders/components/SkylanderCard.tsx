import type { CSSProperties } from 'react';

import type { Skylander } from '../types';

import { elementFor } from '../content/elements';
import { ownedVersions } from '../content/variants';

import { glint, tilt, untilt } from './cardMotion';
import { Medal } from './Medal';
import { Portrait } from './Portrait';

interface SkylanderCardProps
{
    item: Skylander;
    /** Position in the grid, staggers the entrance animation. */
    index: number;
    /** Plays the staggered entrance. Off for cards added later, see SkylanderGrid.tsx. */
    intro: boolean;
    /** Shows it big, with everything there is to do with it, see Stage.tsx. */
    onOpen: (item: Skylander) => void;
}

export function SkylanderCard({ item, index, intro, onOpen }: SkylanderCardProps)
{
    const element = elementFor(item.element, item.item);
    const kind = [item.item ?? element.name, item.giant && 'Giant'].filter(Boolean).join(' ');
    // The holographic frame is for the rarer ones. A Series 2 or 3 is just another release.
    const rare = ownedVersions(item).some(({ id }) => id !== 'series2' && id !== 'series3');
    const style = {
        '--el': element.color,
        '--i': index,
        // Lets the view transition in useCollection.ts follow this card as it enters, leaves or
        // moves. Prefixed because a name must not start with a digit.
        viewTransitionName: `sky-card-${item.id}`,
    } as CSSProperties;

    return (
        <li
            className={`sky-card${intro ? ' sky-card--intro' : ''}${rare ? ' sky-card--special' : ''}`}
            style={style}
            onPointerEnter={glint}
            onPointerMove={tilt}
            onPointerLeave={untilt}
        >
            <Medal element={element} />

            <Portrait item={item} index={index} onOpen={() => onOpen(item)} />

            <div className="sky-card__body">
                {item.url ? (
                    <a className="sky-card__name" href={item.url} target="_blank" rel="noreferrer">
                        {item.name}
                    </a>
                ) : (
                    <span className="sky-card__name">{item.name}</span>
                )}
                {kind && <span className="sky-card__kind">{kind}</span>}
                {item.game && <span className="sky-card__game">{item.game}</span>}
            </div>
        </li>
    );
}
