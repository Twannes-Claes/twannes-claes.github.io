import { useRef, type CSSProperties } from 'react';

import type { SkylanderDetails } from '../types';

import {
    normal,
    offeredVersions,
    variantLink,
    versionPictures,
    type VersionId,
} from '../content/variants';

import { Button } from './Button';
import { Dialog } from './Dialog';
import { Picture } from './Picture';

interface ChooseVersionProps
{
    /** The figure being added, or null when the dialog is closed. */
    details: SkylanderDetails | null;
    /** A variant of undefined means the plain version. */
    onChoose: (details: SkylanderDetails, variant?: VersionId) => void;
    onCancel: () => void;
}

/**
 * Where focus goes once the dialog closes. It hands focus back to the search on its own, which
 * opens the suggestions. That is wanted after a cancel, to look for another name straight away,
 * but not after a version was picked, so then it lets go of the search.
 */
function settleFocus(picked: boolean)
{
    const search = document.querySelector<HTMLInputElement>('.sky-search .sky-input');

    if (picked)
        search?.blur();
    else
        search?.focus();

}

/**
 * Asks which version of a figure is being added, with a picture of each to compare against the
 * one in hand.
 */
export function ChooseVersion({ details, onChoose, onCancel }: ChooseVersionProps)
{
    /** Whether a version was picked, rather than the dialog cancelled, see settleFocus(). */
    const picked = useRef(false);

    const closed = () =>
    {
        settleFocus(picked.current);
        picked.current = false;
        onCancel();
    };

    const choose = (chosen: SkylanderDetails, variant?: VersionId) =>
    {
        picked.current = true;
        onChoose(chosen, variant);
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
                            ? 'Check it is the one you have.'
                            : 'Pick the version you are adding.'}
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
                            Cancel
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
