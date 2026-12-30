import { faHeart } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useRef, type CSSProperties } from 'react';

import type { SkylanderDetails } from '../types';

import {
    normal,
    offeredVersions,
    variantLink,
    versionPictures,
    type VersionId,
    type WantedVersion,
} from '../content/variants';

import { Button } from './Button';
import { Dialog } from './Dialog';
import { Picture } from './Picture';

interface ChooseVersionProps
{
    /** The figure being added, or null when the dialog is closed. */
    details: SkylanderDetails | null;
    /** The versions of it on the wanted list. */
    wants: WantedVersion[];
    /** A variant of undefined means the plain version. */
    onChoose: (details: SkylanderDetails, variant?: VersionId) => void;
    /** Puts a version on the wanted list, or takes it off. */
    onWant: (details: SkylanderDetails, version: WantedVersion) => void;
    onCancel: () => void;
}

/**
 * The dialog hands focus back on its own. When that is to the search, it opens the suggestions, which
 * is wanted after a cancel but not after a version was picked or wanted.
 */
function letGoOfSearch()
{
    document.querySelector<HTMLInputElement>('.sky-search .sky-input')?.blur();
}

/**
 * Asks which version of a figure is being added or wanted, with a picture of each to compare against
 * the one in hand.
 */
export function ChooseVersion({ details, wants, onChoose, onWant, onCancel }: ChooseVersionProps)
{
    /** Whether a version was picked or wanted, rather than the dialog cancelled, see letGoOfSearch(). */
    const picked = useRef(false);

    const closed = () =>
    {
        if (picked.current)
            letGoOfSearch();

        picked.current = false;
        onCancel();
    };

    const choose = (chosen: SkylanderDetails, variant?: VersionId) =>
    {
        picked.current = true;
        onChoose(chosen, variant);
    };

    const want = (chosen: SkylanderDetails, version: WantedVersion) =>
    {
        picked.current = true;
        onWant(chosen, version);
    };

    const choices = details
        ? versionPictures(details, offeredVersions({ ...details, variants: {} }))
        : [];
    // A figure that only came in one version shows that picture alone, to check before adding.
    const single = choices.length === 1;

    return (
        <Dialog
            figure={details}
            labelledBy="sky-choose-title"
            wide
            focusSelf
            onBackdrop={onCancel}
            onClose={closed}
        >
            {details && (
                <>
                    <h2 id="sky-choose-title" className="sky-dialog__title">
                        {single ? `Add ${details.name}?` : `Which ${details.name}?`}
                    </h2>
                    <p className="sky-dialog__text">
                        {single
                            ? 'Add it if you have it, or tap the heart to want it.'
                            : 'Pick the one you have, or tap the heart of one you want.'}
                    </p>
                    <ul className={`sky-choices${single ? ' sky-choices--single' : ''}`}>
                        {/* The picture adds that version, the name opens it on the wiki, like
                            the names in VariantsDialog.tsx. A link cannot sit inside a button,
                            so the tile is a box holding both. */}
                        {choices.map((choice) => (
                            <li
                                key={choice.id}
                                className="sky-choice"
                                style={{ '--v': choice.color } as CSSProperties}
                            >
                                <button
                                    type="button"
                                    className="sky-choice__picture"
                                    aria-label={`Add ${choice.name} ${details.name}`}
                                    onClick={() =>
                                        choose(
                                            details,
                                            choice.id === normal.id ? undefined : choice.id,
                                        )
                                    }
                                >
                                    <Picture src={choice.src} />
                                </button>
                                <span className="sky-choice__corner">
                                    <button
                                        type="button"
                                        className={`sky-round sky-choice__heart${wants.includes(choice.id) ? ' sky-round--wanted' : ''}`}
                                        aria-label={`Want ${choice.name} ${details.name}`}
                                        aria-pressed={wants.includes(choice.id)}
                                        onClick={() => want(details, choice.id)}
                                    >
                                        <FontAwesomeIcon icon={faHeart} />
                                    </button>
                                </span>
                                <a
                                    className="sky-choice__name"
                                    // One version alone is just the figure, so its own page.
                                    href={
                                        single && details.url
                                            ? details.url
                                            : variantLink(details, choice)
                                    }
                                    target="_blank"
                                    rel="noreferrer"
                                    aria-label={`See what ${choice.name} ${details.name} looks like`}
                                >
                                    {choice.name}
                                </a>
                            </li>
                        ))}
                    </ul>
                    <div className="sky-dialog__actions">
                        <Button tone="blue" onClick={onCancel}>
                            Close
                        </Button>
                        {single && (
                            <Button onClick={() => choose(details)}>Add</Button>
                        )}
                    </div>
                </>
            )}
        </Dialog>
    );
}
