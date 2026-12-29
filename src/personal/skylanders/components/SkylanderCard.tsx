import { faQuoteLeft, faStar, faXmark } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import type { CSSProperties, MouseEvent } from 'react';

import type { Skylander } from '../types';

import { elementFor, giant } from '../content/elements';
import { normal, ownedVersions, plainCount, versionPictures } from '../content/variants';

import { glint, straightenCard, tilt, untilt } from './cardMotion';
import { Picture } from './Picture';
import { PortraitCarousel } from './PortraitCarousel';
import { VoiceButton } from './VoiceButton';

interface SkylanderCardProps
{
    item: Skylander;
    /** Position in the grid, staggers the entrance animation. */
    index: number;
    /** Plays the staggered entrance. Off for cards added later, see SkylanderGrid.tsx. */
    intro: boolean;
    onRemove: (item: Skylander) => void;
    /** Opens the versions dialog in Collection.tsx, where the copies are counted. */
    onVariants: (item: Skylander) => void;
}

export function SkylanderCard({
    item,
    index,
    intro,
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
    const special = ownedVersions(item);
    const plain = plainCount(item.count, item.variants) > 0;
    // A picture of each version owned, for the carousel. Versions the wiki has no picture of are
    // left out rather than shown as the plain one.
    const slides = versionPictures(item, special).filter(
        (slide) => slide.src && (plain || slide.id !== normal.id),
    );
    // One version, like a figure owned only as a Legendary, shows that picture on its own.
    const portrait = slides[0]?.src ?? item.image;
    // The holographic frame is for the rarer ones. A Series 2 or 3 is just another release.
    const rare = special.some(({ id }) => id !== 'series2' && id !== 'series3');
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
            {/* Decoration only, the element tag below names it. */}
            <span className="sky-medal" aria-hidden="true">
                <FontAwesomeIcon icon={element.icon} />
            </span>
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

            <div className="sky-card__portrait">
                {slides.length > 1 ? (
                    <PortraitCarousel slides={slides} figure={item.name} index={index} />
                ) : (
                    <Picture src={portrait} alt={item.name} loading="lazy" />
                )}
                {item.count > 1 && (
                    // Keyed on the count, so the badge pops each time it changes.
                    <span className="sky-card__copies" key={item.count}>
                        ×{item.count}
                    </span>
                )}
            </div>

            <div className="sky-card__body">
                {item.url ? (
                    <a className="sky-card__name" href={item.url} target="_blank" rel="noreferrer">
                        {item.name}
                    </a>
                ) : (
                    <span className="sky-card__name">{item.name}</span>
                )}
                {item.game && <span className="sky-card__game">{item.game}</span>}
                {(element.name || item.giant) && (
                    <ul className="sky-card__tags" aria-label="Tags">
                        {element.name && (
                            <li
                                className="sky-tag"
                                style={{ '--v': element.color } as CSSProperties}
                            >
                                <FontAwesomeIcon icon={element.icon} />
                                {/* "Magic Item" or "Adventure Pack" rather than "Items". */}
                                {item.item ?? element.name}
                            </li>
                        )}
                        {item.giant && (
                            <li
                                className="sky-tag"
                                style={{ '--v': giant.color } as CSSProperties}
                            >
                                <FontAwesomeIcon icon={giant.icon} />
                                Giant
                            </li>
                        )}
                    </ul>
                )}
            </div>
        </li>
    );
}
