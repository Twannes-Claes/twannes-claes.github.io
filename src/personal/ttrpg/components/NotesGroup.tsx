import { maxNotes } from '../content/limits';

import type { Notes } from './useNotes';

const states = { saved: 'Saved', saving: 'Saving', failed: 'Not saved yet, kept on this phone' };

/** A player's private notepad in the Me tab, for a saved character only, see useNotes.ts. */
export function NotesGroup({ notes }: { notes: Notes })
{
    return (
        <section className="ttrpg-group" aria-label="Your notes">
            <div className="ttrpg-notes__head">
                <h3 className="ttrpg-group__title">Your notes</h3>
                <span className="ttrpg-group__hint" role="status">{states[notes.state]}</span>
            </div>
            <div className="ttrpg-group__card">
                <textarea
                    className="ttrpg-group__text"
                    rows={6}
                    maxLength={maxNotes}
                    aria-label="Your notes"
                    placeholder="Only you can read this"
                    value={notes.text}
                    onChange={(event) => notes.write(event.target.value)}
                />
            </div>
        </section>
    );
}
