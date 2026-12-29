import { faQuoteLeft, faStar, faXmark } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import type { CSSProperties, MouseEvent } from 'react';

import type { Skylander } from '../types';

import { elementFor } from '../content/elements';
import { ownedVersions } from '../content/variants';

import { glint, straightenCard, tilt, untilt } from './cardMotion';
import { Medal } from './Medal';
import { Portrait } from './Portrait';
import { VoiceButton } from './VoiceButton';

interface SkylanderCardProps
{
    item: Skylander;
    /** Position in the grid, staggers the entrance animation. */
    index: number;
    /** Plays the staggered entrance. Off for cards added later, see SkylanderGrid.tsx. */
    intro: boolean;
    /** Shows it big, see Stage.tsx. */
    onOpen: (item: Skylander) => void;
    onRemove: (item: Skylander) => void;
    /** Opens the versions dialog in Collection.tsx, where the copies are counted. */
    onVariants: (item: Skylander) => void;
}

export function SkylanderCard({
    item,
    index,
    intro,
    onOpen,
    onRemove,
    onVariants,
}: SkylanderCardProps)
{
    const remove = (event: MouseEvent<HTMLButtonElement>) =>
    {
        straightenCard(event);
        onRemove(item);
    };

    const versions = (event: MouseEvent<HTMLButtonElement>) =>
    {
        straightenCard(event);
        onVariants(item);
    };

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
            <button
                type="button"
                className="sky-card__remove"
                onClick={remove}
                aria-label={`Remove ${item.name}`}
            >
                <FontAwesomeIcon icon={faXmark} />
            </button>
            <button
                type="button"
                className="sky-card__versions"
                onClick={versions}
                aria-label={`Versions of ${item.name}`}
                title="Versions"
            >
                <FontAwesomeIcon icon={faStar} />
            </button>
            {/* Below the remove and versions buttons: a speaker on figures the wiki has a
                recording of, otherwise a quote that shows the catchphrase on hover. */}
            {item.voice ? (
                <VoiceButton
                    className="sky-card__voice"
                    name={item.name}
                    voice={item.voice}
                    catchphrase={item.catchphrase}
                />
            ) : (
                item.catchphrase && (
                    <span
                        className="sky-card__voice sky-card__voice--quote sky-tip sky-tip--left"
                        data-tip={`"${item.catchphrase}"`}
                        role="img"
                        aria-label={`${item.name} says "${item.catchphrase}"`}
                    >
                        <FontAwesomeIcon icon={faQuoteLeft} />
                    </span>
                )
            )}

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
