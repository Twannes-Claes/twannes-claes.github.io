import { faCheck, faTriangleExclamation } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';

import { Spinner } from './Feedback';

/**
 * Whether the editor's changes are stored, quietly in the bottom right: a spinner while they
 * wait, a tick once saved, and a warning that stays when the last save failed.
 */
export function SaveState({ unsaved, failed }: { unsaved: boolean; failed: boolean })
{
    if (failed)
    {
        return (
            <p
                className="ttrpg-panel ttrpg-saved ttrpg-saved--failed"
                role="alert"
                title="Saves again on your next change"
            >
                <FontAwesomeIcon icon={faTriangleExclamation} />
                Not saved
            </p>
        );
    }

    return (
        <p className="ttrpg-panel ttrpg-saved" role="status">
            {unsaved ? <Spinner /> : <FontAwesomeIcon icon={faCheck} />}
            {unsaved ? 'Saving' : 'Saved'}
        </p>
    );
}
