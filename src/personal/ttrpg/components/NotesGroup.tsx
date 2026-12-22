import { maxNotes } from '../content/limits';

import { SettingGroup } from './SettingGroup';
import type { Notes } from './useNotes';

const states = { saved: 'Saved', saving: 'Saving', failed: 'Not saved yet, kept on this phone' };

/** A player's private notepad in the Me tab, for a saved character only, see useNotes.ts. */
export function NotesGroup({ notes }: { notes: Notes })
{
    return (
        <SettingGroup title="Your notes" folds="shut" aside={<span role="status">{states[notes.state]}</span>}>
            <textarea
                className="ttrpg-group__text"
                rows={6}
                maxLength={maxNotes}
                aria-label="Your notes"
                placeholder="Only you can read this"
                value={notes.text}
                onChange={(event) => notes.write(event.target.value)}
            />
        </SettingGroup>
    );
}
