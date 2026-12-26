import { faDownload, faFileImport, faMap, faPen, faPlus, faTrashCan } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useMutation, useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { useActionState, useState, type ChangeEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { api } from '../convex/_generated/api';
import type { Id } from '../convex/_generated/dataModel';

import { downloadSession, restoreSession } from '../services/backend';
import { unhurried } from '../services/busy';
import { confirmAction } from '../services/confirm';
import { fail, notify } from '../services/notify';

import { Card } from './Card';
import { Loading, Spinner } from './Feedback';
import { Fold } from './Fold';

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

type Session = FunctionReturnType<typeof api.sessions.list>[number];

/**
 * Sessions as rows that open in the editor, with rename and delete. The pencil turns a session's
 * name into a field, saved on Enter or a click away; Esc keeps the old name.
 */
function SessionRows({ sessions }: { sessions: Session[] })
{
    const renameSession = useMutation(api.sessions.rename);
    const removeSession = useMutation(api.sessions.remove);
    const [renaming, setRenaming] = useState<Id<'sessions'> | null>(null);
    const [downloading, setDownloading] = useState<Id<'sessions'> | null>(null);

    const download = ({ id, name }: Session) =>
    {
        setDownloading(id);
        unhurried(downloadSession(id, name))
            .catch(fail(`${name} was not downloaded. Try again.`))
            .finally(() => setDownloading(null));
    };

    const rename = (id: Id<'sessions'>, before: string, name: string) =>
    {
        setRenaming(null);

        if (!name || name === before)
            return;
        renameSession({ sessionId: id, name }).catch(fail('The new name did not save. Try again.'));
    };

    const remove = ({ id, name, played }: Session) =>
    {
        void confirmAction(`Delete ${name} ${played ? 'with its maps, players and loot' : 'and all its maps'}? This cannot be undone.`, 'Delete')
            .then((yes) => (yes ? removeSession({ sessionId: id }) : undefined))
            .catch(fail(`${name} was not deleted. Try again.`));
    };

    return (
        <ul className="ttrpg-rows">
            {sessions.map((session) => (
                <li key={session.id} className="ttrpg-row ttrpg-glides">
                    {renaming === session.id ? (
                        <input
                            className="ttrpg-row__input"
                            defaultValue={session.name}
                            aria-label="Session name"
                            maxLength={60}
                            autoFocus
                            onFocus={(event) => event.currentTarget.select()}
                            onBlur={(event) => rename(session.id, session.name, event.target.value.trim())}
                            onKeyDown={(event) =>
                            {
                                if (event.key === 'Enter')
                                    event.currentTarget.blur();

                                // Back to the old name: set it before the blur saves the field.
                                if (event.key === 'Escape')
                                {
                                    event.currentTarget.value = session.name;
                                    event.currentTarget.blur();
                                }
                            }}
                        />
                    ) : (
                        <Link to={`/tavrn/edit?s=${session.id}`} className="ttrpg-row__main">
                            <span className="ttrpg-row__name">
                                {session.name}
                                {session.live && <span className="ttrpg-tag ttrpg-tag--live">Live</span>}
                            </span>
                            <span className="ttrpg-row__detail">
                                {`${session.maps} ${session.maps === 1 ? 'map' : 'maps'} · ${dateFormat.format(session.updatedAt)}`}
                            </span>
                        </Link>
                    )}
                    <button
                        type="button"
                        className="ttrpg-icon-button ttrpg-icon-button--small"
                        aria-label={`Rename ${session.name}`}
                        aria-pressed={renaming === session.id}
                        title="Rename"
                        // The field keeps focus on the press, so the click saves it by
                        // letting go of it, as a click away would.
                        onPointerDown={(event) => event.preventDefault()}
                        onClick={() =>
                        {
                            if (renaming !== session.id)
                                setRenaming(session.id);
                            else if (document.activeElement instanceof HTMLInputElement)
                                document.activeElement.blur();

                        }}
                    >
                        <FontAwesomeIcon icon={faPen} />
                    </button>
                    {!session.played && (
                        <button
                            type="button"
                            className="ttrpg-icon-button ttrpg-icon-button--small"
                            aria-label={`Download ${session.name}`}
                            title="Download"
                            disabled={downloading !== null}
                            onClick={() => download(session)}
                        >
                            {downloading === session.id ? <Spinner /> : <FontAwesomeIcon icon={faDownload} />}
                        </button>
                    )}
                    <button
                        type="button"
                        className="ttrpg-icon-button ttrpg-icon-button--small"
                        aria-label={`Delete ${session.name}`}
                        title="Delete"
                        onClick={() => remove(session)}
                    >
                        <FontAwesomeIcon icon={faTrashCan} />
                    </button>
                </li>
            ))}
        </ul>
    );
}

/**
 * The host's prepared sessions, newest first, and under them the games played from them, once there
 * are any. A new one opens in the editor; the demo session only joins the list.
 */
export function SessionList()
{
    const sessions = useQuery(api.sessions.list);
    const createSession = useMutation(api.sessions.create);
    const createExample = useMutation(api.sessions.example);
    const navigate = useNavigate();
    const [addingExample, setAddingExample] = useState(false);
    const [restoring, setRestoring] = useState(false);
    const prepared = sessions?.filter((session) => !session.played) ?? [];
    const played = sessions?.filter((session) => session.played) ?? [];

    const [, create, creating] = useActionState(
        (_: void, form: FormData) =>
            createSession({ name: String(form.get('name')) })
                .then((id) =>
                {
                    navigate(`/tavrn/edit?s=${id}`);
                })
                .catch(fail('The session was not made. Try again.')),
        undefined,
    );

    // Stays on the dashboard: the new session shows at the top of the list.
    const addExample = () =>
    {
        setAddingExample(true);
        createExample({})
            .catch(fail('The demo session was not added. Try again.'))
            .finally(() => setAddingExample(false));
    };

    const addFile = (event: ChangeEvent<HTMLInputElement>) =>
    {
        const file = event.target.files?.[0];

        // So the same file can be picked again.
        event.target.value = '';

        if (!file)
            return;

        setRestoring(true);
        unhurried(restoreSession(file))
            .then(() => notify('Session added.', 'done'))
            .catch(fail('That file is damaged, or not from Tavrn.'))
            .finally(() => setRestoring(false));
    };

    return (
        <>
            <Card title="Sessions">
                {sessions ? <SessionRows sessions={prepared} /> : <Loading>Loading your sessions</Loading>}
                <Fold open={sessions !== undefined && prepared.length === 0}>
                    <p className="ttrpg-dashboard__note">No sessions yet.</p>
                </Fold>

                <form action={create} className="ttrpg-card__form">
                    <input name="name" placeholder="Session name" aria-label="Session name" maxLength={60} required />
                    <button type="submit" className="ttrpg-button ttrpg-button--confirm" disabled={creating}>
                        <FontAwesomeIcon icon={faPlus} />
                        {creating ? 'Making it' : 'New session'}
                    </button>
                </form>
                <div className="ttrpg-card__pair">
                    <button
                        type="button"
                        className="ttrpg-segment ttrpg-segment--block"
                        disabled={addingExample}
                        onClick={addExample}
                    >
                        <FontAwesomeIcon icon={faMap} />
                        {addingExample ? 'Adding it' : 'Demo session'}
                    </button>
                    {/* Any file, as a phone greys out an ending it does not know. */}
                    <label className="ttrpg-segment ttrpg-segment--block">
                        {restoring ? <Spinner /> : <FontAwesomeIcon icon={faFileImport} />}
                        {restoring ? 'Adding it' : 'From a file'}
                        <input type="file" className="ttrpg-hidden-input" disabled={restoring} onChange={addFile} />
                    </label>
                </div>
            </Card>

            {played.length > 0 && (
                <Card title="Played sessions">
                    <SessionRows sessions={played} />
                </Card>
            )}
        </>
    );
}
