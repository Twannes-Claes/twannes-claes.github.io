import { faPlus } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useQuery } from 'convex/react';
import { useState } from 'react';

import type { MapPick } from '../types';

import { api } from '../convex/_generated/api';
import type { Id } from '../convex/_generated/dataModel';
import { fail } from '../services/notify';

import { Loading, Spinner } from './Feedback';
import { Fold } from './Fold';
import { Popover } from './Popover';

interface AddMapsProps
{
    /** The session the maps go to, left out of the list. */
    sessionId: Id<'sessions'>;
    /** Copies the picked maps into it, see addMaps in MapEditor.tsx. */
    onAdd: (picks: MapPick[]) => Promise<void>;
    onClose: () => void;
}

interface SessionMapsProps
{
    sessionId: Id<'sessions'>;
    picked: string[];
    onToggle: (scenarioId: string) => void;
}

/** One session's maps to tick, asked for once its row opens, as whole maps are much to read. */
function SessionMaps({ sessionId, picked, onToggle }: SessionMapsProps)
{
    const maps = useQuery(api.sessions.maps, { sessionId });

    if (!maps)
        return <Loading>Loading the maps</Loading>;

    return (
        <div className="ttrpg-picks" role="group" aria-label="Maps">
            {maps.map((map) => (
                <button key={map.id} type="button" className="ttrpg-pick" aria-pressed={picked.includes(map.id)} onClick={() => onToggle(map.id)}>
                    {map.name}
                </button>
            ))}
        </div>
    );
}

/**
 * Add maps: the GM's other sessions, prepared and played, each opening to its maps to tick. The
 * ticked ones are copied into the session open in the editor, see copyMaps in convex/copies.ts.
 */
export function AddMaps({ sessionId, onAdd, onClose }: AddMapsProps)
{
    const sessions = useQuery(api.sessions.list);
    const [open, setOpen] = useState<Id<'sessions'> | null>(null);
    // Once opened a row keeps its maps, so it has something to fold away.
    const [opened, setOpened] = useState<Id<'sessions'>[]>([]);
    const [picks, setPicks] = useState<MapPick[]>([]);
    const [adding, setAdding] = useState(false);
    const others = sessions?.filter((session) => session.id !== sessionId && session.maps > 0) ?? [];
    const groups = [
        { title: 'Sessions', rows: others.filter((session) => !session.played) },
        { title: 'Played sessions', rows: others.filter((session) => session.played) },
    ].filter((group) => group.rows.length > 0);
    const count = picks.reduce((sum, pick) => sum + pick.scenarioIds.length, 0);
    const pickedOf = (id: string) => picks.find((pick) => pick.sessionId === id)?.scenarioIds ?? [];

    const show = (id: Id<'sessions'>) =>
    {
        setOpen(open === id ? null : id);
        setOpened((current) => (current.includes(id) ? current : [...current, id]));
    };

    const toggle = (id: string, scenarioId: string) =>
        setPicks((current) =>
        {
            const before = current.find((pick) => pick.sessionId === id)?.scenarioIds ?? [];
            const scenarioIds = before.includes(scenarioId) ? before.filter((other) => other !== scenarioId) : [...before, scenarioId];

            return [...current.filter((pick) => pick.sessionId !== id), ...(scenarioIds.length > 0 ? [{ sessionId: id, scenarioIds }] : [])];
        });

    const add = () =>
    {
        setAdding(true);
        onAdd(picks)
            .catch(fail('The maps were not added. Try again.'))
            .finally(() => setAdding(false));
    };

    return (
        <Popover title="Add maps" className="ttrpg-start ttrpg-add-maps" dismissOnOutside onClose={onClose}>
            <div className="ttrpg-popover__body ttrpg-settings">
                {!sessions && <Loading>Loading your sessions</Loading>}
                {sessions && groups.length === 0 && <p className="ttrpg-empty">No other sessions with maps.</p>}
                {groups.map(({ title, rows }) => (
                    <section key={title} className="ttrpg-group" aria-label={title}>
                        <h3 className="ttrpg-group__title">{title}</h3>
                        <ul className="ttrpg-rows">
                            {rows.map(({ id, name, maps }) => (
                                <li key={id} className={`ttrpg-row${open === id ? ' ttrpg-row--open' : ''}`}>
                                    <button type="button" className="ttrpg-row__main" aria-expanded={open === id} onClick={() => show(id)}>
                                        <span className="ttrpg-row__name">{name}</span>
                                        <span className="ttrpg-row__detail">
                                            {`${maps} ${maps === 1 ? 'map' : 'maps'}${pickedOf(id).length > 0 ? ` · ${pickedOf(id).length} picked` : ''}`}
                                        </span>
                                    </button>
                                    <Fold open={open === id}>
                                        {opened.includes(id) && <SessionMaps sessionId={id} picked={pickedOf(id)} onToggle={(scenarioId) => toggle(id, scenarioId)} />}
                                    </Fold>
                                </li>
                            ))}
                        </ul>
                    </section>
                ))}
                <button type="button" className="ttrpg-segment ttrpg-segment--block ttrpg-segment--confirm" disabled={adding || count === 0} onClick={add}>
                    {adding ? <Spinner /> : <FontAwesomeIcon icon={faPlus} />}
                    {count === 0 ? 'Pick maps' : `Add ${count} ${count === 1 ? 'map' : 'maps'}`}
                </button>
            </div>
        </Popover>
    );
}
