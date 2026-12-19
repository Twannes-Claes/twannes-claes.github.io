import { faArrowUpRightFromSquare, faCheck, faRotateLeft, faTrashCan } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useMutation, useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';

import { api } from '../convex/_generated/api';
import { confirmAction } from '../services/confirm';
import { convexUrl } from '../services/config';
import { fail } from '../services/notify';

import { Fold } from './Fold';

type Note = FunctionReturnType<typeof api.feedback.list>[number];

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/** The deployment's name, the first part of its address, as the Convex dashboard names it. */
const deployment = convexUrl ? new URL(convexUrl).hostname.split('.')[0] : '';

/**
 * The session's row on the Convex dashboard's data page, which keeps its filter as base64 JSON in
 * the address, see useTableFilters in the convex-backend repo. Another host's session only opens
 * there, as the editor loads a host's own sessions only.
 */
function sessionLink(page: string): string | null
{
    const sessionId = new URL(page, 'https://x').searchParams.get('s');

    if (!sessionId || !deployment)
        return null;

    const filter = { clauses: [{ id: 'session', field: '_id', op: 'eq', value: sessionId, enabled: true }] };
    const filters = btoa(JSON.stringify(filter)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');

    return `https://dashboard.convex.dev/d/${deployment}/data?table=sessions&filters=${filters}`;
}

/** Which screen it came from, by the page's address. */
function screenOf(page: string): string
{
    if (page.startsWith('/tavrn/join'))
        return 'Player';

    if (page.startsWith('/tavrn/edit'))
        return 'GM';

    return page;
}

function NoteRow({ note }: { note: Note })
{
    const markDone = useMutation(api.feedback.markDone);
    const removeNote = useMutation(api.feedback.remove);
    const { page, width, height, style, theme, as } = note.context;
    const link = sessionLink(page);

    const remove = () =>
    {
        void confirmAction('Delete this note?', 'Delete')
            .then((yes) => (yes ? removeNote({ feedbackId: note._id }) : undefined))
            .catch(fail());
    };

    return (
        <li className={`ttrpg-row ttrpg-glides ttrpg-report${note.done ? ' ttrpg-report--done' : ''}`}>
            <div className="ttrpg-row__main">
                <p className="ttrpg-report__text">{note.text}</p>
                <span className="ttrpg-row__detail">{`${as ? `${as}, a player` : note.who} · ${dateFormat.format(note._creationTime)}`}</span>
                <span className="ttrpg-report__where">
                    <span className="ttrpg-tag">{screenOf(page)}</span>
                    <span className="ttrpg-tag">{`${width} × ${height}`}</span>
                    <span className="ttrpg-tag">{`${style === 'medieval' ? 'Medieval' : 'Modern'} ${theme}`}</span>
                    {link && (
                        <a href={link} target="_blank" rel="noreferrer" className="ttrpg-tag ttrpg-report__link">
                            Session
                            <FontAwesomeIcon icon={faArrowUpRightFromSquare} />
                        </a>
                    )}
                </span>
            </div>
            <button
                type="button"
                className="ttrpg-icon-button ttrpg-icon-button--small"
                aria-label={note.done ? 'Mark not done' : 'Mark done'}
                title={note.done ? 'Mark not done' : 'Mark done'}
                onClick={() => void markDone({ feedbackId: note._id, done: !note.done }).catch(fail())}
            >
                <FontAwesomeIcon icon={note.done ? faRotateLeft : faCheck} />
            </button>
            <button type="button" className="ttrpg-icon-button ttrpg-icon-button--small" aria-label="Delete" title="Delete" onClick={remove}>
                <FontAwesomeIcon icon={faTrashCan} />
            </button>
        </li>
    );
}

/** One kind of note under its own heading, newest first. */
function NoteSection({ title, notes }: { title: string; notes: Note[] })
{
    return (
        <>
            <h3 className="ttrpg-group__title">{title}</h3>
            <Fold open={notes.length === 0}>
                <p className="ttrpg-dashboard__note">None yet.</p>
            </Fold>
            <ul className="ttrpg-rows">
                {notes.map((note) => <NoteRow key={note._id} note={note} />)}
            </ul>
        </>
    );
}

/** For the owner only, in the Admin card: the bugs and the ideas sent from the gear, apart. */
export function FeedbackList()
{
    const notes = useQuery(api.feedback.list);

    if (!notes)
        return null;

    return (
        <>
            <NoteSection title="Bugs" notes={notes.filter((note) => note.kind === 'bug')} />
            <NoteSection title="Ideas" notes={notes.filter((note) => note.kind === 'idea')} />
        </>
    );
}
