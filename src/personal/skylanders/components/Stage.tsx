import {
    faBookOpen,
    faChevronLeft,
    faChevronRight,
    faHeart,
    faPlus,
    faStar,
    faTrash,
    faVolumeHigh,
    faVolumeXmark,
    faXmark,
} from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useEffect, useRef, type KeyboardEvent, type PointerEvent } from 'react';

import type { Skylander } from '../types';

import { elementFor } from '../content/elements';
import { offeredVersions, versionPictures, type WantedVersion } from '../content/variants';
import { landSound, mayPlay, pickSound, setSound, useSound } from '../services/sound';
import { playVoice, readyVoice, stopVoice } from '../services/voice';
import { landOn } from '../services/world';

import { Hero } from './Hero';
import { Medal } from './Medal';
import { VoiceButton } from './VoiceButton';

/** Seconds from the start of a drop to its landing, see sky-drop in styles/stage.css. */
const fallTime = 0.34;
const giantFallTime = 0.46;

/** How far a finger goes, in pixels, before it is a swipe. */
const swipe = 50;

interface StageProps
{
    /** Under Wanted it carries the versions wanted instead of the ones owned. */
    item: Skylander;
    /** How many we have, none of one that is only wanted. */
    copies: number;
    wants: WantedVersion[];
    /** Everything the arrows go through, in the order of the cards. */
    items: Skylander[];
    onShow: (item: Skylander) => void;
    /** Opens the versions dialog in Collection.tsx, where the copies are counted. */
    onVersions: (item: Skylander) => void;
    onAdd: (item: Skylander) => void;
    /** Opens the add dialog, where the hearts are. */
    onWanted: (item: Skylander) => void;
    /** Takes it out of the collection, or under Wanted off that list. */
    onRemove: (item: Skylander) => void;
    onClose: () => void;
}

/** One figure big over the moving world, in place of the cards until it is closed. */
export function Stage({ item, copies, wants, items, onShow, onVersions, onAdd, onWanted, onRemove, onClose }: StageProps)
{
    const element = elementFor(item.element, item.item);
    const sound = useSound();
    const stage = useRef<HTMLDialogElement>(null);
    const talk = useRef(0);
    const pressedAt = useRef<number | null>(null);

    useEffect(() =>
    {
        stage.current?.showModal();
    }, []);

    // Leaves with the figure, so a voice never talks over the next one.
    useEffect(
        () => () =>
        {
            window.clearTimeout(talk.current);
            stopVoice();
        },
        [item.id],
    );

    const step = (by: number) =>
    {
        const at = items.indexOf(item);

        if (items.length < 2 || at < 0)
            return;

        pickSound();
        readyVoice();
        onShow(items[(at + by + items.length) % items.length]);
    };

    const onKey = (event: KeyboardEvent) =>
    {
        if (event.key === 'ArrowLeft')
            step(-1);
        else if (event.key === 'ArrowRight')
            step(1);

    };

    const drop = (feet: HTMLElement) =>
    {
        const fall = item.giant ? giantFallTime : fallTime;

        landOn(1 - feet.getBoundingClientRect().bottom / window.innerHeight, fall);
        landSound(item.giant, fall);

        if (mayPlay())
            talk.current = window.setTimeout(() => playVoice(item.voice), fall * 1000 + 100);

        // A Giant shakes the screen as it comes down.
        if (item.giant && !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
        {
            stage.current?.animate(
                { translate: ['0 0', '0 10px', '-4px -6px', '3px 4px', '0 -2px', '0 0'] },
                { duration: 380, delay: fall * 1000, easing: 'ease-out' },
            );
        }

    };

    const press = (event: PointerEvent) =>
    {
        pressedAt.current = event.clientX;
    };

    const release = (event: PointerEvent) =>
    {
        const moved = event.clientX - (pressedAt.current ?? event.clientX);

        pressedAt.current = null;

        if (Math.abs(moved) > swipe)
            step(-Math.sign(moved));

    };

    // Through the dialog itself, which gives the focus back to the card.
    const close = () => stage.current?.close();

    // The version is asked for over the cards, where the news of it shows too.
    const add = () =>
    {
        close();
        onAdd(item);
    };

    const kind = [item.item ?? element.name, item.giant && 'Giant'].filter(Boolean).join(' ');
    const line = [kind, item.game, copies > 1 && `×${copies}`].filter(Boolean).join(' · ');

    const versions = versionPictures(item, offeredVersions(item));
    // One that only came in one version needs no name for it.
    const wanted = versions.length > 1 && versions.filter(({ id }) => wants.includes(id));

    return (
        <dialog
            ref={stage}
            className="sky-stage"
            aria-labelledby="sky-stage-name"
            onKeyDown={onKey}
            onClose={onClose}
        >
            <div className="sky-floor" onPointerDown={press} onPointerUp={release}>
                {/* Keyed, so every figure drops in afresh. */}
                <Hero key={item.id} item={item} onDrop={drop} />
            </div>

            <div className="sky-name">
                <Medal element={element} />
                <h2 id="sky-stage-name">{item.name}</h2>
                <p>{line}</p>
                {wanted && wanted.length > 0 && (
                    <p>Wanted: {wanted.map(({ name }) => name).join(', ')}</p>
                )}
                {item.catchphrase && <p className="sky-name__quote">“{item.catchphrase}”</p>}
            </div>

            {items.length > 1 && (
                <>
                    <button
                        type="button"
                        className="sky-round sky-arrow sky-arrow--previous"
                        aria-label="Previous"
                        onClick={() => step(-1)}
                    >
                        <FontAwesomeIcon icon={faChevronLeft} />
                    </button>
                    <button
                        type="button"
                        className="sky-round sky-arrow sky-arrow--next"
                        aria-label="Next"
                        onClick={() => step(1)}
                    >
                        <FontAwesomeIcon icon={faChevronRight} />
                    </button>
                </>
            )}

            <div className="sky-side">
                <button
                    type="button"
                    className="sky-round sky-tip sky-tip--left"
                    aria-label="Back to the cards"
                    data-tip="Back"
                    onClick={close}
                >
                    <FontAwesomeIcon icon={faXmark} />
                </button>
                {item.voice && (
                    <VoiceButton
                        name={item.name}
                        voice={item.voice}
                        catchphrase={item.catchphrase}
                    />
                )}
                {copies > 0 ? (
                    <button
                        type="button"
                        className="sky-round sky-tip sky-tip--left"
                        aria-label={`Versions of ${item.name}`}
                        data-tip="Versions"
                        onClick={() => onVersions(item)}
                    >
                        <FontAwesomeIcon icon={faStar} />
                    </button>
                ) : (
                    <button
                        type="button"
                        className="sky-round sky-tip sky-tip--left"
                        aria-label={`Add ${item.name} to the collection`}
                        data-tip="Add"
                        onClick={add}
                    >
                        <FontAwesomeIcon icon={faPlus} />
                    </button>
                )}
                <button
                    type="button"
                    className={`sky-round sky-tip sky-tip--left${wants.length > 0 ? ' sky-round--wanted' : ''}`}
                    aria-label={`Want ${item.name}`}
                    data-tip={wants.length > 0 ? 'Wanted' : 'Want it'}
                    onClick={() => onWanted(item)}
                >
                    <FontAwesomeIcon icon={faHeart} />
                </button>
                {item.url && (
                    <a
                        className="sky-round sky-tip sky-tip--left"
                        href={item.url}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={`${item.name} on the wiki`}
                        data-tip="Wiki"
                    >
                        <FontAwesomeIcon icon={faBookOpen} />
                    </a>
                )}
                <button
                    type="button"
                    className="sky-round sky-tip sky-tip--left"
                    aria-label="Sound"
                    aria-pressed={sound}
                    data-tip={sound ? 'Sound on' : 'Sound off'}
                    onClick={() => setSound(!sound)}
                >
                    <FontAwesomeIcon icon={sound ? faVolumeHigh : faVolumeXmark} />
                </button>
                {(copies > 0 || item.wanted) && (
                    <button
                        type="button"
                        className="sky-round sky-round--red sky-tip sky-tip--left"
                        aria-label={`Remove ${item.name}${item.wanted ? ' from Wanted' : ''}`}
                        data-tip="Remove"
                        onClick={() => onRemove(item)}
                    >
                        <FontAwesomeIcon icon={faTrash} />
                    </button>
                )}
            </div>
        </dialog>
    );
}
