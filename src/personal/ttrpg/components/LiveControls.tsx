import {
    faArrowUpRightFromSquare,
    faBed,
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

import { inColour } from '../map/colours';
import { downPlayer } from '../map/health';
import { confirmAction, kickPlayer } from '../services/confirm';
import { fail, notify } from '../services/notify';

import { SizeAndAura } from './AuraPicker';
import { ConditionPicker } from './ConditionPicker';
import { Spinner } from './Feedback';
import { DetailsForm } from './Monsters';
import { Popover } from './Popover';
import { RowEditor } from './RowEditor';
import { SettingRow } from './SettingGroup';
import { useOpenRow } from './useOpenRow';
import { StatChips, StatsForm } from './StatsForm';
import { useKeydown } from './useKeys';

/** The QR code maker, loaded when the code is first shown, see PLAN.md. */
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
                                            <span className="ttrpg-row__name" style={inColour(player.color)}>
                                                {player.name}
                                                {player.summonOf && <span className="ttrpg-tag">Companion</span>}
                                            </span>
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
 * password players join with and plays in a copy; Continue opens a played one again. While open,
 * the players at the table, with the QR code that leads to the join page above them and Close below.
 */
export function LiveControls({ live, scenarioId, grid, onSave, onContinued, hidden = false }: LiveControlsProps)
{
    const [asking, setAsking] = useState(false);
    const [showQr, setShowQr] = useState(false);
    const [opening, setOpening] = useState(false);

    const [, start, starting] = useActionState(
        (_: void, form: FormData) =>
            onSave()
                .then(() => live.start(String(form.get('password')), scenarioId))
                .then(opened)
                .catch(fail()),
        undefined,
    );

    const resume = () =>
    {
        setOpening(true);
        onSave()
            .then(() => live.resume(scenarioId))
            .then(() =>
            {
                onContinued();
                opened();
            })
            .catch(fail())
            .finally(() => setOpening(false));
    };

    const kick = (id: string, name: string) => kickPlayer(live, id, name);

    const end = () => void closeTable(live, onSave).catch(fail());

    if (!live.live && live.played)
    {
        return (
            <button type="button" className="ttrpg-segment" title="Open the table again" disabled={opening} onClick={resume}>
                {opening ? <Spinner /> : <FontAwesomeIcon icon={faPlay} />}
                Continue
            </button>
        );
    }

    if (!live.live)
    {
        return (
            <>
                <button
                    type="button"
                    className="ttrpg-segment"
                    aria-pressed={asking}
                    aria-expanded={asking}
                    title="Let players join"
                    onClick={() => setAsking((open) => !open)}
                >
                    <FontAwesomeIcon icon={faPlay} />
                    Start
                </button>

                {asking && !hidden && (
                    <Popover title="Start the session" className="ttrpg-start" dismissOnOutside onClose={() => setAsking(false)}>
                        <form action={start} className="ttrpg-popover__body ttrpg-settings">
                            <div className="ttrpg-group__card">
                                <SettingRow label="Password" icon={faKey} hint="What players type to join" field>
                                    <input name="password" autoComplete="off" maxLength={50} required autoFocus />
                                </SettingRow>
                            </div>
                            <div className="ttrpg-popover__foot">
                                <button type="button" className="ttrpg-segment ttrpg-segment--block" onClick={() => setAsking(false)}>
                                    Cancel
                                </button>
                                <button type="submit" className="ttrpg-segment ttrpg-segment--block ttrpg-segment--confirm" disabled={starting}>
                                    {starting ? <Spinner /> : <FontAwesomeIcon icon={faPlay} />}
                                    {starting ? 'Starting' : 'Start'}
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
                system={live.system}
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
 * itself, so a photo of the code shared further does not let anyone in. Any click or Esc closes it.
 */
function QrCode({ path, password, onClose }: QrCodeProps)
{
    const [code, setCode] = useState<{ url: string; modules: boolean[][] } | null>(null);

    useEffect(() =>
    {
        // Testing with phones, the game master stays on localhost and the phones need the
        // laptop's address on the network instead, see README.md.
        const url = `${__JOIN_ORIGIN__ ?? window.location.origin}${path}`;
        let cancelled = false;

        loadQr()
            .then(({ encode }) =>
            {
                if (!cancelled)
                    setCode({ url, modules: encode(url, { border: 2 }).data });

            })
            .catch(fail('The QR code did not load. Reload the page.'));

        return () =>
        {
            cancelled = true;
        };
    }, [path]);

    useKeydown((event) =>
    {
        if (event.key === 'Escape')
            onClose();

    });

    // One square per dark module, all in one path.
    const squares = code
        ? code.modules.flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : ''))).join('')
        : '';
    const side = code ? code.modules.length : 0;

    // In the app's own root rather than the top bar: the bar's blur makes it the box that fixed
    // things fill, which squeezed the overlay to the size of the bar.
    return createPortal(
        <div className="ttrpg-qr" role="dialog" aria-label="Join with this QR code" onClick={onClose}>
            <div className="ttrpg-panel ttrpg-qr__card">
                <button
                    type="button"
                    className="ttrpg-icon-button ttrpg-icon-button--small ttrpg-qr__close"
                    aria-label="Close"
                    onClick={onClose}
                >
                    <FontAwesomeIcon icon={faXmark} />
                </button>
                <p className="ttrpg-subhead">Join the table</p>
                <h2>
                    <span className="ttrpg-count">1</span>
                    Scan with your phone camera
                </h2>
                {/* The tile is there from the start, so the panel does not jump when the code arrives. */}
                <div className="ttrpg-qr__code">
                    {code ? (
                        <svg viewBox={`0 0 ${side} ${side}`} shapeRendering="crispEdges" aria-hidden="true">
                            <path d={squares} fill="#1e1d1f" />
                        </svg>
                    ) : (
                        <Spinner />
                    )}
                </div>
                <div className="ttrpg-qr__password">
                    <h2>
                        <span className="ttrpg-count">2</span>
                        Type the password
                    </h2>
                    {/* A tile a letter, to read across a table. */}
                    <strong>
                        {[...password].map((letter, index) => (
                            <span key={index}>{letter}</span>
                        ))}
                    </strong>
                </div>
                {/* Opens the join page here too, to try it, without closing the code behind it. */}
                {code && (
                    <a
                        className="ttrpg-qr__url"
                        href={code.url}
                        target="_blank"
                        rel="noreferrer"
                        onClick={(event) => event.stopPropagation()}
                    >
                        {code.url.replace(/^https?:\/\//, '')}
                        <FontAwesomeIcon icon={faArrowUpRightFromSquare} />
                    </a>
                )}
                <p className="ttrpg-qr__hint">Click or <kbd>Esc</kbd> to close</p>
            </div>
        </div>,
        document.querySelector('.ttrpg') ?? document.body,
    );
}
