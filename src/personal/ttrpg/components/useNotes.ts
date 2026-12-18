import { useMutation, useQuery } from 'convex/react';
import { useEffect, useRef, useState } from 'react';

import { api } from '../convex/_generated/api';
import type { Id } from '../convex/_generated/dataModel';

import { useStored } from './useStored';

/** Written but not saved yet, and the version of the saved notes it began from. */
interface Draft
{
    text: string;
    from: number;
}

/** Still for this long before the writing is saved, and the wait after a save was refused. */
const saveAfter = 1500;
const retryAfter = 15_000;

/** A character's notepad as the Me tab shows it, see NotesGroup.tsx. */
export interface Notes
{
    text: string;
    state: 'saved' | 'saving' | 'failed';
    write: (text: string) => void;
}

/**
 * The private notes of the player's saved character, saved while they type, see convex/notes.ts.
 * Every letter is kept in this browser until the server has it, so a dropped connection, a locked
 * phone or a closed page loses nothing: the next visit sends what was left. Used by the table
 * itself rather than the panel, so closing the panel does not stop a save. Null without a saved
 * character, and while the notes load.
 */
export function useNotes(characterId: Id<'characters'> | null): Notes | null
{
    const saved = useQuery(api.notes.mine, characterId ? { characterId } : 'skip');
    const save = useMutation(api.notes.save);
    const [draft, setDraft] = useStored<Draft | null>(`ttrpg-notes-${characterId}`, null);
    const [sending, setSending] = useState(false);
    const [failed, setFailed] = useState(false);
    // What is written by the time a save comes back, which may be more than it sent.
    const latest = useRef(draft);
    const ready = Boolean(saved);
    const text = draft?.text;
    const from = draft?.from;

    useEffect(() =>
    {
        latest.current = draft;
    }, [draft]);

    useEffect(() =>
    {
        if (!characterId || !ready || text === undefined || from === undefined || sending)
            return;

        const timer = window.setTimeout(() =>
        {
            setSending(true);
            save({ characterId, text, from })
                .then(
                    (version) =>
                    {
                        const now = latest.current;

                        setFailed(false);
                        // Without a version it was joined with another device's notes, which the rest
                        // of the writing has yet to be joined with too.
                        setDraft(now && now.text !== text ? { text: now.text, from: version ?? from } : null);
                    },
                    () => setFailed(true),
                )
                .finally(() => setSending(false));
        }, failed ? retryAfter : saveAfter);

        return () => window.clearTimeout(timer);
    }, [characterId, ready, text, from, sending, failed, save, setDraft]);

    if (!saved)
        return null;

    return {
        text: draft?.text ?? saved.text,
        state: !draft ? 'saved' : failed ? 'failed' : 'saving',
        write: (next) => setDraft({ text: next, from: draft?.from ?? saved.version }),
    };
}
