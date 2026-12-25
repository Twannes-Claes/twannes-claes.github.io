import {
    faArrowUpRightFromSquare,
    faBed,
    faCopy,
    faKey,
    faPlay,
    faQrcode,
    faStop,
    faUserPlus,
    faUserXmark,
    faUsers,
    faXmark,
} from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useActionState, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

import type { Condition, CreatureSize, GameSystem, Grid, Live, Stats, Token } from '../types';

import { downPlayer } from '../map/health';
import { confirmAction, kickPlayer } from '../services/confirm';
import { fail, notify } from '../services/notify';

import { SizeAndAura } from './AuraPicker';
import { ConditionPicker } from './ConditionPicker';
import { Spinner } from './Feedback';
import { DetailsForm } from './Monsters';
import { Popover } from './Popover';
import { RowEditor } from './RowEditor';
import { RowLabel, SettingRow } from './SettingGroup';
import { useOpenRow } from './useOpenRow';
import { StatChips, StatsForm } from './StatsForm';
import { TokenName } from './TokenPicture';
import { typesAtOnce, useKeydown } from './useKeys';

/** The QR code maker, loaded when the code is first shown. */
function loadQr()
{
    return import('uqr');
}

interface LiveControlsProps
{
    live: Live;
    /** The map the session starts on: the one open in the editor. */
    scenarioId: string;
    /** That map's grid, for the players' sizes. */
    grid: Grid;
    /** Saves what the editor still holds, before the session is copied, opened or closed. */
    onSave: () => Promise<void>;
    /** Hears that the table opened again, so the editor can show the map it is on. */
    onContinued: () => void;
    /**
     * The bar faded out after the mouse rested. Its pop-outs live outside it, so they hide here
     * and come back as they were, like the settings, see Settings.tsx.
     */
    hidden?: boolean;
}

interface PlayersProps
{
    /** Every token; the players among them are listed. */
    tokens: Token[];
    onSetStats: (tokenId: string, stats: Stats) => Promise<void>;
    /** The session's game, whose conditions the list offers. */
    system: GameSystem;
    onSetConditions: (tokenId: string, conditions: Condition[]) => Promise<void>;
    onSetAura: (tokenId: string, feet: number) => Promise<void>;
    onSetSize: (tokenId: string, size: CreatureSize) => Promise<void>;
    /** The open map's grid, to show how much of it each size takes. */
    grid: Grid;
    /** Gives one a rest, see rest in convex/play.ts. */
    onRest: (tokenId: string) => Promise<void>;
    /** Removes one from the table, or a test player from this screen. */
    onKick?: (tokenId: string, name: string) => void;
    /** Adds a test player, only before the session is live. */
    onAdd?: () => void;
    /** Changes a test player's name and ring, only before the session is live. */
    onSetDetails?: (tokenId: string, details: { name: string; color: string }) => Promise<void>;
    /** Shows the QR code to join, only in a live session. */
    onQr?: () => void;
    /** Closes the table, at the foot of the list. */
    onEnd?: () => void;
    /** See hidden on LiveControls. */
    hidden?: boolean;
}

/**
 * The Players button and its pop-out: who is at the table, with their numbers to change. Live
 * it lists who joined; before that the GM view's test players, see demoTokens.
 */
export function Players({ tokens, onSetStats, system, onSetConditions, onSetAura, onSetSize, grid, onRest, onKick, onAdd, onSetDetails, onQr, onEnd, hidden = false }: PlayersProps)
{
    const [open, setOpen] = useState(false);
    // The one player opened under their row, and the one folding away.
    const rows = useOpenRow();
    const players = tokens.filter((token) => token.kind === 'player' && !token.summonOf);
    // Each player's companions right under them, so the GM sees their numbers too.
    const rowsShown = players.flatMap((player) => [player, ...tokens.filter((token) => token.summonOf === player.id)]);

    const rest = ({ id, name }: Token) =>
        void confirmAction(`Rest ${name}? They get full HP and lose temp HP and conditions.`, 'Rest')
            .then((yes) => (yes ? onRest(id) : undefined))
            .catch(fail());

    return (
        <>
            <button
                type="button"
                className="ttrpg-segment"
                aria-pressed={open}
                aria-expanded={open}
                onClick={() => setOpen((was) => !was)}
            >
                <FontAwesomeIcon icon={faUsers} />
                Players <span className="ttrpg-count">{players.length}</span>
            </button>

            {open && !hidden && (
                <Popover title="Players" className="ttrpg-start ttrpg-players" dismissOnOutside onClose={() => setOpen(false)}>
                    {/* First and always here live, the only way to the QR code, so late players can join. */}
                    {onQr && (
                        <button type="button" className="ttrpg-segment ttrpg-segment--block" onClick={onQr}>
                            <FontAwesomeIcon icon={faQrcode} />
                            Show the QR code
                        </button>
                    )}
                    {players.length === 0 ? (
                        <p className="ttrpg-empty">{onQr ? 'Nobody has joined yet.' : 'No test players.'}</p>
                    ) : (
                        <ul className="ttrpg-rows">
                            {rowsShown.map((player) => (
                                <li key={player.id} className={`ttrpg-row${rows.open === player.id ? ' ttrpg-row--open' : ''}${player.summonOf ? ' ttrpg-row--companion' : ''}`}>
                                    <button
                                        type="button"
                                        className="ttrpg-row__main"
                                        aria-expanded={rows.open === player.id}
                                        onClick={() => rows.toggle(player.id)}
                                    >
                                        {/* The name, with the numbers under it. */}
                                        <span className="ttrpg-row__text">
                                            <TokenName token={player} />
                                            <StatChips token={player} />
                                        </span>
                                    </button>
                                    {!player.summonOf && player.maxHp !== undefined && (
                                        <button
                                            type="button"
                                            className="ttrpg-icon-button ttrpg-icon-button--small"
                                            aria-label={`Rest ${player.name}`}
                                            title="Rest"
                                            onClick={() => rest(player)}
                                        >
                                            <FontAwesomeIcon icon={faBed} />
                                        </button>
                                    )}
                                    {onKick && (
                                        <button
                                            type="button"
                                            className="ttrpg-icon-button ttrpg-icon-button--small"
                                            aria-label={`Remove ${player.name}`}
                                            title={onQr ? 'Remove from the table' : 'Remove'}
                                            onClick={() => onKick(player.id, player.name)}
                                        >
                                            <FontAwesomeIcon icon={faUserXmark} />
                                        </button>
                                    )}
                                    {(rows.open === player.id || rows.closing === player.id) && (
                                        <RowEditor
                                            closing={rows.open !== player.id}
                                            onClosed={rows.folded}
                                            tabs={[
                                                { id: 'numbers', label: 'Numbers', content: <StatsForm token={player} onSave={(stats) => onSetStats(player.id, stats)} /> },
                                                {
                                                    id: 'conditions',
                                                    label: 'Conditions',
                                                    scrolls: true,
                                                    content: (
                                                        <ConditionPicker
                                                            system={system}
                                                            conditions={player.conditions ?? []}
                                                            down={downPlayer(player)}
                                                            onChange={(conditions) => onSetConditions(player.id, conditions)}
                                                        />
                                                    ),
                                                },
                                                {
                                                    id: 'size',
                                                    label: 'Space',
                                                    content: <div className="ttrpg-group__card"><SizeAndAura token={player} grid={grid} onSize={(size) => onSetSize(player.id, size)} onAura={(feet) => onSetAura(player.id, feet)} /></div>,
                                                },
                                                ...(onSetDetails
                                                    ? [{ id: 'details', label: 'Details', content: <DetailsForm monster={player} atZero={false} onSave={(details) => onSetDetails(player.id, details)} /> }]
                                                    : []),
                                            ]}
                                        />
                                    )}
                                </li>
                            ))}
                        </ul>
                    )}
                    {onAdd && (
                        <button type="button" className="ttrpg-segment ttrpg-segment--block" onClick={onAdd}>
                            <FontAwesomeIcon icon={faUserPlus} />
                            Add a test player
                        </button>
                    )}
                    {onEnd && (
                        <button type="button" className="ttrpg-segment ttrpg-segment--block" onClick={onEnd}>
                            <FontAwesomeIcon icon={faStop} />
                            Close the table
                        </button>
                    )}
                </Popover>
            )}
        </>
    );
}

const opened = () => notify('The table is open. The QR code to join is under Players.', 'done');

/**
 * Closes the table, asking first when players are sent off. When nobody ever joined the game goes
 * too, which the server only does unasked while nothing in it changed, see end in convex/play.ts.
 */
async function closeTable(live: Live, save: () => Promise<void>)
{
    if (live.joined && !(await confirmAction('Close the table? Players go offline until you continue.', 'Close')))
        return;

    await save();

    let result = await live.end(false);

    if (result === 'changed')
    {
        if (!(await confirmAction('Nobody joined. Delete this game with the changes you made in it?', 'Delete')))
            return;

        result = await live.end(true);
    }

    notify(result === 'deleted' ? 'Nobody joined, so the game is gone.' : 'The table is closed.', 'done');
}

/**
 * Opening and closing the table, beside the mode switch. Start, on a prepared session, asks for the
 * password players join with and plays in a copy; Continue opens a played one again, with the same
 * password unless the GM changes it. While open, the players at the table, with the QR code that
 * leads to the join page above them and Close below.
 */
export function LiveControls({ live, scenarioId, grid, onSave, onContinued, hidden = false }: LiveControlsProps)
{
    const [asking, setAsking] = useState(false);
    const [showQr, setShowQr] = useState(false);

    const [, open, opening] = useActionState(
        (_: void, form: FormData) =>
            onSave()
                .then(() => (live.played ? live.resume : live.start)(String(form.get('password')), scenarioId))
                .then(() =>
                {
                    setAsking(false);

                    if (live.played)
                        onContinued();

                    opened();
                })
                .catch(fail()),
        undefined,
    );

    const kick = (id: string, name: string) => kickPlayer(live, id, name);

    const end = () => void closeTable(live, onSave).catch(fail());

    if (!live.live)
    {
        const action = live.played ? 'Continue' : 'Start';

        return (
            <>
                <button
                    type="button"
                    className="ttrpg-segment"
                    aria-pressed={asking}
                    aria-expanded={asking}
                    title={live.played ? 'Open the table again' : 'Let players join'}
                    onClick={() => setAsking((shown) => !shown)}
                >
                    <FontAwesomeIcon icon={faPlay} />
                    {action}
                </button>

                {asking && !hidden && (
                    <Popover title={`${action} the session`} className="ttrpg-start" dismissOnOutside onClose={() => setAsking(false)}>
                        <form action={open} className="ttrpg-popover__body ttrpg-settings">
                            <div className="ttrpg-group__card">
                                <SettingRow label="Password" icon={faKey} hint={live.played ? 'Players type it again' : 'What players type to join'} field>
                                    <input name="password" defaultValue={live.password} autoComplete="off" maxLength={50} required autoFocus={typesAtOnce} />
                                </SettingRow>
                            </div>
                            <div className="ttrpg-popover__foot">
                                <button type="button" className="ttrpg-segment ttrpg-segment--block" onClick={() => setAsking(false)}>
                                    Cancel
                                </button>
                                <button type="submit" className="ttrpg-segment ttrpg-segment--block ttrpg-segment--confirm" disabled={opening}>
                                    {opening ? <Spinner /> : <FontAwesomeIcon icon={faPlay} />}
                                    {opening ? 'Opening' : action}
                                </button>
                            </div>
                        </form>
                    </Popover>
                )}
            </>
        );
    }

    return (
        <>
            <Players
                tokens={live.tokens}
                onSetStats={live.setStats}
                system={live.settings.system}
                onSetConditions={live.setConditions}
                onSetAura={live.setAura}
                onSetSize={live.setSize}
                grid={grid}
                onRest={live.rest}
                onKick={kick}
                onQr={() => setShowQr(true)}
                onEnd={end}
                hidden={hidden}
            />

            {showQr && <QrCode path={live.joinPath} password={live.password} onClose={() => setShowQr(false)} />}
        </>
    );
}

interface QrCodeProps
{
    /** The join page, without the site's address, which is added in the browser. */
    path: string;
    /** What players type after scanning. Only the game master's screen has it, see play.status. */
    password: string;
    onClose: () => void;
}

/**
 * The join link as a QR code over the whole screen, big enough to scan from across the table,
 * with the password written under it for everyone at the table. The password is not in the code
 * itself, so a photo of the code shared further does not let anyone in. A press beside it or Esc
 * closes it.
 */
function QrCode({ path, password, onClose }: QrCodeProps)
{
    const [modules, setModules] = useState<boolean[][] | null>(null);
    // Testing with phones, the game master stays on localhost and the phones need the
    // laptop's address on the network instead, see README.md.
    const url = `${__JOIN_ORIGIN__ ?? window.location.origin}${path}`;

    useEffect(() =>
    {
        let cancelled = false;

        loadQr()
            .then(({ encode }) =>
            {
                // Scanners need four modules of quiet edge.
                if (!cancelled)
                    setModules(encode(url, { border: 4 }).data);

            })
            .catch(fail('The QR code did not load. Reload the page.'));

        return () =>
        {
            cancelled = true;
        };
    }, [url]);

    useKeydown((event) =>
    {
        if (event.key === 'Escape')
            onClose();

    });

    const copy = () =>
    {
        // In a promise, as there is no clipboard over plain http.
        Promise.resolve()
            .then(() => navigator.clipboard.writeText(url))
            .then(() => notify('Link copied.', 'done'))
            .catch(fail('The link did not copy. Try again.'));
    };

    // One square per dark module, all in one path.
    const squares = modules?.flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : ''))).join('');

    // In the app's own root rather than the top bar: the bar's blur makes it the box that fixed
    // things fill, which squeezed the overlay to the size of the bar.
    return createPortal(
        <div
            className="ttrpg-qr"
            role="dialog"
            aria-label="Join the table"
            onClick={(event) => event.target === event.currentTarget && onClose()}
        >
            <div className="ttrpg-panel ttrpg-qr__card">
                <header className="ttrpg-popover__header">
                    <h2>Join the table</h2>
                    <button
                        type="button"
                        className="ttrpg-icon-button ttrpg-icon-button--small"
                        aria-label="Close"
                        title="Close (Esc)"
                        onClick={onClose}
                    >
                        <FontAwesomeIcon icon={faXmark} />
                    </button>
                </header>
                {/* The tile is there from the start, so the panel does not jump when the code arrives. */}
                <div className="ttrpg-qr__code">
                    {modules ? (
                        <svg viewBox={`0 0 ${modules.length} ${modules.length}`} shapeRendering="crispEdges" aria-hidden="true">
                            <path d={squares} fill="#1e1d1f" />
                        </svg>
                    ) : (
                        <Spinner />
                    )}
                </div>
                <div className="ttrpg-group__card">
                    <div className="ttrpg-group__row">
                        <RowLabel label="Scan the code" icon={faQrcode} hint="With your phone camera" />
                    </div>
                    <SettingRow label="Type the password" icon={faKey} stacked>
                        {/* A tile a letter, to read across a table. */}
                        <strong className="ttrpg-qr__password">
                            {[...password].map((letter, index) => (
                                <span key={index}>{letter}</span>
                            ))}
                        </strong>
                    </SettingRow>
                    <button type="button" className="ttrpg-group__row ttrpg-group__row--action" onClick={copy}>
                        <RowLabel label="Copy the join link" icon={faCopy} hint="To send in a chat" />
                    </button>
                    {/* Opens the join page here too, to try it, without closing the code behind it. The
                        address is shown without the session id, to be easy to read. */}
                    <a className="ttrpg-group__row ttrpg-group__row--action" href={url} target="_blank" rel="noreferrer">
                        <RowLabel label="Open the join page" icon={faArrowUpRightFromSquare} hint={url.replace(/^https?:\/\/|\?.*$/g, '')} />
                    </a>
                </div>
            </div>
        </div>,
        document.querySelector('.ttrpg') ?? document.body,
    );
}
