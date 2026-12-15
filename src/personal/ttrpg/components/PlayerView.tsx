import {
    faCompress,
    faDice,
    faDiceD20,
    faExpand,
    faForwardStep,
    faImage,
    faRightFromBracket,
    faSnowflake,
    faTriangleExclamation,
} from '@fortawesome/free-solid-svg-icons';
import { faDiscord } from '@fortawesome/free-brands-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useAuthActions, useAuthToken, useConvexAuth } from '@convex-dev/auth/react';
import { useConvex, useMutation, useQuery } from 'convex/react';
import { ConvexError } from 'convex/values';
import { useActionState, useEffect, useState, type ReactNode } from 'react';

import type { BloodSettings, ChatSend, DiceAsk, FogSettings, GameSystem, HitKind, Pen, PlayerCheck, PlayerFight, Scenario } from '../types';

import { api } from '../convex/_generated/api';
import type { Id } from '../convex/_generated/dataModel';
import { highlight } from '../map/colours';
import { penWidths } from '../map/drawings';
import { defaultFogSettings } from '../map/fog';
import { defaultBlood, downPlayer, mayHurt } from '../map/health';
import { initiativeBonus } from '../map/presets';
import { stuckAt } from '../map/spawn';
import type { FrameStats, PendingMove } from '../map/view';
import { confirmAction } from '../services/confirm';
import { buzz } from '../services/haptics';
import { explain, uploadAvatar, uploadChatPicture } from '../services/backend';
import { toAvatar } from '../services/images';
import { sendDoor } from '../services/tableChannel';

import { Backend } from './Backend';
import { CharacterList, PieceForm } from './CharacterList';
import { ChatButton, ChatPanel } from './ChatPanel';
import { ConditionPicker } from './ConditionPicker';
import { DicePanel } from './DicePanel';
import { DrawPicker, type Sketch } from './DrawPicker';
import { Loading, Spinner, Toast, Toasts } from './Feedback';
import { MapCanvas } from './MapCanvas';
import { AttackButton, HitSheet } from './HitSheet';
import { MoveSheet } from './MoveSheet';
import { RollSheet } from './RollSheet';
import { RulerPicker, type Measure } from './RulerPicker';
import { Settings } from './Settings';
import { StatsForm } from './StatsForm';
import { SummonList } from './SummonList';
import { useMessage } from './useMessage';
import { useUnread } from './useUnread';
import { useFullscreen, useIdle, useWakeLock } from './useScreen';
import { useScreenSettings } from './useScreenSettings';

interface PlayerViewProps
{
    /** From ?s=, what the QR code holds. */
    sessionId: string;
    /** From ?table, the Player view for the table screen. Only the session's host gets it. */
    table: boolean;
}

/**
 * The phone side of a session: join with the password and a character, then move on the map.
 * Players need no account: the page signs them in anonymously, which keeps them the same player
 * on this phone, so coming back skips joining. Signed in with Discord instead, they are the same
 * player on any phone and keep their characters, see convex/characters.ts. Loaded on demand by
 * pages/Join.tsx.
 */
export function PlayerView(props: PlayerViewProps)
{
    return (
        <Backend>
            <Player {...props} />
        </Backend>
    );
}

/** A message in the middle of the screen, for every state before the map. */
function Note({ children }: { children: ReactNode })
{
    return <main className="ttrpg-placeholder">{children}</main>;
}

function Player({ sessionId, table }: PlayerViewProps)
{
    const { isLoading, isAuthenticated } = useConvexAuth();
    const { signIn } = useAuthActions();
    const [offline, setOffline] = useState(false);
    const status = useQuery(api.play.status, isAuthenticated ? { sessionId } : 'skip');

    useEffect(() =>
    {
        if (!isLoading && !isAuthenticated)
            signIn('anonymous').catch(() => setOffline(true));

    }, [isLoading, isAuthenticated, signIn]);

    if (offline)
    {
        return (
            <Note>
                <h1>No connection</h1>
                <p>Check the Wi-Fi or mobile data, then scan the QR code again.</p>
            </Note>
        );
    }

    if (status === undefined)
        return <Note><Loading>Connecting</Loading></Note>;

    if (status === null)
    {
        return (
            <Note>
                <h1>Session not found</h1>
                <p>Scan the QR code on the table again.</p>
            </Note>
        );
    }

    if (!status.live)
    {
        return (
            <Note>
                <h1>{status.name}</h1>
                {/* Ending the session takes every player's token, so ended and not started yet
                    look the same here, see end in convex/play.ts. */}
                <p>No game right now. This page opens the table as soon as the GM starts.</p>
            </Note>
        );
    }

    if (table && status.host)
        return <Table sessionId={status.sessionId} mine={null} frozen={status.frozen} fogLook={status.fogLook} blood={status.blood} secretSaves={status.secretSaves} system={status.system} fight={status.fight} check={status.playerCheck} />;

    if (status.kicked)
    {
        return (
            <Note>
                <h1>{status.name}</h1>
                <p>The GM removed you from this table.</p>
            </Note>
        );
    }

    if (!status.mine)
        return <JoinForm sessionId={status.sessionId} name={status.name} />;

    return <Table sessionId={status.sessionId} mine={status.mine} frozen={status.frozen} fogLook={status.fogLook} blood={status.blood} secretSaves={status.secretSaves} system={status.system} fight={status.fight} check={status.playerCheck} />;
}

interface JoinFormProps
{
    sessionId: Id<'sessions'>;
    /** The session's name, as a title. */
    name: string;
}

/** A player already at the table, which someone whose phone forgot them can take back. */
interface Character
{
    id: Id<'tokens'>;
    name: string;
    color: string;
    avatar?: string;
}

/**
 * Joining in two short steps: the password the game master says out loud, then the character,
 * made here or, signed in, one of the saved ones, see CharacterList.tsx. The token appears at the spawn point when it is done. Someone
 * coming back whose phone forgot them picks their character instead, see rejoin in convex/play.ts.
 */
function JoinForm({ sessionId, name }: JoinFormProps)
{
    const convex = useConvex();
    const join = useMutation(api.play.join);
    const rejoin = useMutation(api.play.rejoin);
    const [password, setPassword] = useState<string | null>(null);
    const [characters, setCharacters] = useState<Character[]>([]);
    // The character being taken back, and why that did not work.
    const [taking, setTaking] = useState<Id<'tokens'> | null>(null);
    const [takeFailure, setTakeFailure] = useState('');
    const [returning, setReturning] = useState(false);
    // Signed in with Discord, the saved characters to join as. Null when anonymous, which keeps none.
    const saved = useQuery(api.characters.mine);
    const { signIn } = useAuthActions();
    const [leaving, setLeaving] = useState(false);

    // Discord sends the browser back to this join page, at the address the phone opened it on,
    // where Backend finishes the sign in, see redirect in convex/auth.ts.
    const signInWithDiscord = () =>
    {
        setLeaving(true);
        signIn('discord', { redirectTo: window.location.href }).catch(() => setLeaving(false));
    };

    const [wrong, check, checking] = useActionState(
        (_: string, form: FormData) =>
        {
            const typed = String(form.get('password'));

            return convex
                .mutation(api.play.check, { sessionId, password: typed })
                .then((players) =>
                {
                    if (!players)
                        return 'That is not the password. Ask the GM.';

                    setPassword(typed);
                    setCharacters(players);

                    return '';
                })
                .catch((reason: unknown) => explain(reason, 'Could not check the password. Check the connection.'));
        },
        '',
    );

    // The GM changed the password since it was checked, by starting again.
    const joined = (tokenId: Id<'tokens'> | null) =>
    {
        if (!tokenId)
            throw new ConvexError('The password changed. Reload the page and type the new one.');

        return { session: sessionId };
    };

    // A saved character joins as it is, picture and companions with it, see join in convex/play.ts.
    const joinAs = ({ id, name, color, size, maxHp, ac, perception, initiative }: NonNullable<typeof saved>[number]) =>
        join({ sessionId, password: password ?? '', name, color, size, maxHp, ac, perception, initiative, characterId: id }).then(joined);

    // Once it is back the page follows the token to the map, see Player.
    const takeBack = (id: Id<'tokens'>) =>
    {
        setTaking(id);
        setTakeFailure('');
        rejoin({ sessionId, password: password ?? '', tokenId: id })
            .then((tokenId) =>
            {
                if (!tokenId)
                    setTakeFailure('The password changed. Reload the page and type the new one.');

            })
            .catch((reason: unknown) => setTakeFailure(explain(reason, 'That did not work. Check the connection and try again.')))
            .finally(() => setTaking(null));
    };

    if (password === null)
    {
        return (
            <main className="ttrpg-dashboard ttrpg-player">
                <header className="ttrpg-dashboard__header">
                    <h1>{name}</h1>
                    <p>Join the table.</p>
                </header>
                <form action={check} className="ttrpg-panel ttrpg-card">
                    <label className="ttrpg-field">
                        Password
                        <input name="password" type="password" autoComplete="off" required autoFocus />
                    </label>
                    {wrong && <p className="ttrpg-error" role="alert">{wrong}</p>}
                    <button type="submit" className="ttrpg-button ttrpg-button--confirm" disabled={checking}>
                        {checking ? 'Checking' : 'Next'}
                    </button>
                </form>
                {/* Before the password, so Discord sending the browser back loses nothing typed. */}
                {saved === null && (
                    <section className="ttrpg-panel ttrpg-card" aria-label="Keep your character">
                        <p className="ttrpg-dashboard__note">Sign in with Discord to keep your character for the next game.</p>
                        <div className="ttrpg-card__actions">
                            <button type="button" className="ttrpg-button" disabled={leaving} onClick={signInWithDiscord}>
                                {leaving ? <Spinner /> : <FontAwesomeIcon icon={faDiscord} />}
                                {leaving ? 'Opening Discord' : 'Sign in with Discord'}
                            </button>
                        </div>
                    </section>
                )}
            </main>
        );
    }

    return (
        <main className="ttrpg-dashboard ttrpg-player">
            <header className="ttrpg-dashboard__header">
                <h1>Your character</h1>
                <p>
                    {saved
                        ? 'Pick a character to join as, or make a new one.'
                        : 'A name, a colour for the ring around your token, a picture, and a few numbers off your sheet.'}
                </p>
            </header>
            {saved ? (
                <CharacterList onJoin={joinAs} />
            ) : (
                // The picture goes up after the token exists, since only a player who joined may
                // upload. One that fails leaves the token with its initial.
                <div className="ttrpg-panel ttrpg-card">
                    <PieceForm
                        title="Your character"
                        start={{}}
                        character
                        joining
                        onSave={(fields) => join({ sessionId, password: password ?? '', ...fields }).then(joined)}
                        onDone={() => undefined}
                    />
                </div>
            )}
            {/* Behind a link, so someone new is not asked to pick from the others' characters. */}
            {characters.length > 0 && !returning && (
                <button type="button" className="ttrpg-link ttrpg-rejoin" onClick={() => setReturning(true)}>
                    Already playing? Pick your character
                </button>
            )}
            {characters.length > 0 && returning && (
                <section className="ttrpg-panel ttrpg-card" aria-label="Back at the table">
                    <h2>Back at the table</h2>
                    <div className="ttrpg-characters">
                        {characters.map((character) => (
                            <button
                                key={character.id}
                                type="button"
                                className="ttrpg-segment ttrpg-character"
                                disabled={taking !== null}
                                onClick={() => takeBack(character.id)}
                            >
                                <span className="ttrpg-sheet__avatar" style={{ borderColor: character.color }} aria-hidden="true">
                                    {character.avatar ? <img src={character.avatar} alt="" /> : character.name.charAt(0)}
                                </span>
                                <span className="ttrpg-character__name">{character.name}</span>
                                {taking === character.id && <Spinner />}
                            </button>
                        ))}
                    </div>
                    {takeFailure && <p className="ttrpg-error" role="alert">{takeFailure}</p>}
                </section>
            )}
        </main>
    );
}

interface TableProps
{
    sessionId: Id<'sessions'>;
    /** The player's own token, or null on the table screen, where the GM moves any token. */
    mine: Id<'tokens'> | null;
    frozen: boolean;
    /** How the GM set the fog to look, null for the default. */
    fogLook: FogSettings | null;
    /** Which blood the GM lets show, null for all of it. */
    blood: BloodSettings | null;
    /** Death saves the GM keeps to themselves, which the player cannot set. */
    secretSaves: boolean;
    /** The session's game, whose conditions the player picks from. */
    system: GameSystem;
    /** The fight as this screen hears of it, null while there is none. */
    fight: PlayerFight | null;
    /** The GM's group check as a phone hears of it, null while there is none. */
    check: PlayerCheck | null;
}

/**
 * The map on the phone: everyone's tokens and the fog, and paths drawn from the player's own
 * token. Without one it is the Player view on the table screen, the editor's own Player view
 * without its top bar: the GM opens doors and moves any token from it. Kept awake, its buttons
 * fade out like the GM view's controls, and it saves what the party saw, so the fog is remembered
 * while the GM view is in Edit, see saveFog in convex/play.ts.
 */
function Table({ sessionId, mine, frozen, fogLook, blood, secretSaves, system, fight, check }: TableProps)
{
    const onTable = mine === null;
    // What a press does with no ruler on: open doors on the table screen, as in the editor, or on
    // a phone draw paths from the own token.
    const resting = onTable ? 'open-doors' : 'select';
    const scenario = useQuery(api.play.scenario, { sessionId });
    const tokens = useQuery(api.play.tokens, { sessionId, asPlayer: onTable });
    const fog = useQuery(api.play.fog, { sessionId });
    const ping = useQuery(api.play.ping, { sessionId });
    const spell = useQuery(api.play.spell, { sessionId });
    const cast = useMutation(api.play.cast);
    const lastHit = useQuery(api.play.lastHit, { sessionId, asPlayer: onTable });
    const decals = useQuery(api.play.decals, { sessionId, asPlayer: onTable });
    const hit = useMutation(api.play.hit);
    // The tokens picked for an attack or a heal, or null when not picking, see HitSheet.
    const [targets, setTargets] = useState<string[] | null>(null);
    const drafts = useQuery(api.play.drafts, { sessionId, asPlayer: onTable });
    const marks = useQuery(api.play.marks, { sessionId, asPlayer: onTable });
    const mark = useMutation(api.play.mark);
    const drawings = useQuery(api.play.drawings, { sessionId });
    const drawLine = useMutation(api.play.drawLine);
    const eraseDrawings = useMutation(api.play.eraseDrawings);
    const [pen, setPen] = useState<Pen>({ width: penWidths.start });
    const [tool, setTool] = useState<Measure | Sketch | typeof resting>(resting);
    // A door the table screen just opened or closed, shown until the editor's save of it comes
    // back as a new scenario, see services/tableChannel.ts.
    const [doorMoved, setDoorMoved] = useState<{ from: Scenario; to: Scenario } | null>(null);
    const move = useMutation(api.play.move);
    const sendPing = useMutation(api.play.sendPing);
    const leaveTable = useMutation(api.play.leave);
    const draw = useMutation(api.play.draw);
    const saveFog = useMutation(api.play.saveFog);
    const saveStats = useMutation(api.play.setStats);
    const saveConditions = useMutation(api.play.setConditions);
    const rollInitiative = useMutation(api.play.rollInitiative);
    const rollCheck = useMutation(api.play.rollCheck);
    const rolls = useQuery(api.dice.list, { sessionId, asPlayer: onTable });
    const rollDice = useMutation(api.dice.roll);
    const [diceOpen, setDiceOpen] = useState(false);
    const chat = useQuery(api.chat.list, { sessionId, asPlayer: onTable });
    const sendChat = useMutation(api.chat.send);
    const [chatOpen, setChatOpen] = useState(false);
    const chatUnread = useUnread(chat, chatOpen, !onTable);
    const endTurn = useMutation(api.play.endTurn);
    const authToken = useAuthToken();
    const [pending, setPending] = useState<PendingMove | null>(null);
    // The map the path and targets were made on. When the GM opens another, they go: confirmed,
    // the old map's path would move the token on the new one.
    const [mapId, setMapId] = useState(scenario?.id);

    if (scenario && scenario.id !== mapId)
    {
        setMapId(scenario.id);
        setPending(null);
        setTargets(null);
    }

    const message = useMessage();
    const [screen, setScreen] = useScreenSettings();
    const [stats, setStats] = useState<FrameStats | null>(null);
    const [uploading, setUploading] = useState(false);
    const { fullscreen, toggle } = useFullscreen();
    const idle = useIdle(screen.hideAfter, onTable && screen.hideAfter > 0);

    useWakeLock(onTable);

    // Haptics on a phone, for what asks for the player while they may be looking away: a roll to
    // send, their turn, and their own token or summons being hit or healed, found by where they stood.
    const asked = onTable ? null : fight && !fight.begun && !fight.rolled && mine ? 'initiative' : check && !check.rolled ? check.text : null;
    const yourTurn = !onTable && fight?.begun === true && fight.turn === mine;
    const own = mine ? (tokens ?? []).filter((candidate) => candidate.id === mine || candidate.summonOf === mine) : [];
    const touched = !onTable && lastHit?.targets.some((target) => own.some((token) => token.x === target.x && token.y === target.y));
    const hitAt = touched && lastHit ? lastHit.at : null;
    const hitKind = lastHit?.kind;
    // Across a wall, see stuckAt in map/spawn.ts.
    const stuck = scenario ? own.filter((token) => stuckAt(scenario, token)) : [];

    useEffect(() =>
    {
        if (asked)
            buzz([30, 60, 30]);

    }, [asked]);

    useEffect(() =>
    {
        if (yourTurn)
            buzz([40, 80, 40, 80, 40]);

    }, [yourTurn]);

    useEffect(() =>
    {
        // Only a fresh one: the last also comes back on opening the page. Healing is a soft pulse.
        if (hitAt !== null && Date.now() - hitAt < 5000)
            buzz(hitKind === 'heal' ? [20, 100, 20] : 200);

    }, [hitAt, hitKind]);

    if (scenario === undefined || tokens === undefined)
        return <Note><Loading>Opening the map</Loading></Note>;

    if (tokens === null)
        return <Note>You are no longer at this table. Scan the QR code to join again.</Note>;

    if (!scenario)
        return <Note><Loading>The GM is setting up the map</Loading></Note>;

    const token = tokens.find((candidate) => candidate.id === mine);
    // The one walking the drawn path: the own token on a phone, any on the table screen.
    const walker = pending ? tokens.find((candidate) => candidate.id === pending.id) : undefined;
    const shown = doorMoved && doorMoved.from === scenario ? doorMoved.to : scenario;

    const failed = (reason: unknown) => message.error(explain(reason, 'That move did not go through. Try again.'));

    // In a fight a phone waits for its turn to move or attack; it rolls first, see Initiative.
    // Without a roll by Begin it sits the fight out, free to move, and only the GM can add it.
    const myTurn = fight?.begun === true && fight.turn === mine;
    const sitsOut = fight?.begun === true && !fight.rolled;
    const held = frozen || (!onTable && fight !== null && !myTurn && !sitsOut);
    const rolling = !onTable && mine !== null && fight !== null && !fight.begun && !fight.rolled;
    // A group check waits behind an initiative roll, so only one sheet shows at a time.
    const checking = !onTable && !rolling && check !== null && !check.rolled;
    const turnName = fight?.turn === 'enemy' ? 'Enemy' : tokens.find((candidate) => candidate.id === fight?.turn)?.name;
    const ownToken = mine ? tokens.find((candidate) => candidate.id === mine) : undefined;
    // The ring colour the server puts on this phone's rolls, which the dice show in its accent.
    const ownColour = ownToken?.color;
    // What the player filled in for their character, or in Pathfinder their Perception, see initiativeBonus.
    const ownBonus = ownToken ? (initiativeBonus(ownToken, [], system) ?? null) : null;

    const sendRoll = (roll: number) =>
        rollInitiative({ sessionId, roll }).then(
            () => undefined,
            (reason: unknown) =>
            {
                throw new Error(explain(reason, 'That roll did not go through. Try again.'));
            },
        );

    const sendDice = (ask: DiceAsk) =>
        rollDice({ sessionId, ...ask }).catch((reason: unknown) =>
        {
            throw new Error(explain(reason, 'That roll did not go through. Try again.'));
        });

    // A player's picture is uploaded first, then sent like a line. Never a handout, see convex/chat.ts.
    const sendMessage = ({ text, to, toGm, picture }: ChatSend) =>
        (picture ? uploadChatPicture(sessionId, picture) : Promise.resolve(undefined))
            .then((storageId) => sendChat({ sessionId, text, to: to as Id<'tokens'> | undefined, toGm, storageId }))
            .then((sent) =>
            {
                if (!sent)
                    throw new ConvexError('That file is not a picture, or it is too big.');
            })
            .then(
                () => undefined,
                (reason: unknown) =>
                {
                    throw new Error(explain(reason, 'That message did not go through. Try again.'));
                },
            );

    const sendCheck = (roll: number) =>
        rollCheck({ sessionId, roll }).then(
            () => undefined,
            (reason: unknown) =>
            {
                throw new Error(explain(reason, 'That roll did not go through. Try again.'));
            },
        );

    const picked = targets ? tokens.filter((candidate) => targets.includes(candidate.id)) : [];

    const dealHit = (kind: HitKind, amount: number) =>
        hit({ sessionId, tokenIds: picked.map((target) => target.id as Id<'tokens'>), kind, amount }).then(
            () => setTargets(null),
            (reason: unknown) =>
            {
                throw new Error(explain(reason, 'That did not go through. Try again.'));
            },
        );

    const pickTarget = (id: string) =>
        setTargets((current) => current && (current.includes(id) ? current.filter((other) => other !== id) : [...current, id]));

    const startTargets = () =>
    {
        setTool(resting);
        setTargets([]);
    };

    const confirm = () =>
    {
        if (!pending)
            return;

        const end = pending.points[pending.points.length - 1];

        setPending(null);
        message.clear();
        move({ tokenId: pending.id as Id<'tokens'>, ...end, path: pending.points }).catch(failed);
    };

    // The door tool hands back the whole map; the one door that changed goes to the editor.
    const doorChanged = (next: Scenario) =>
    {
        const wall = next.walls.find((candidate, index) => candidate.door && candidate.door.open !== shown.walls[index]?.door?.open);

        if (!wall?.door)
            return;

        setDoorMoved({ from: scenario, to: next });
        sendDoor(sessionId, { scenarioId: next.id, wallId: wall.id, open: wall.door.open });
    };

    // The token goes, and the page turns back to the join form, see Player.
    const leave = () =>
    {
        void confirmAction('Leave the table? Your token goes, and you can join again with the password.', 'Leave').then((yes) =>
        {
            if (yes)
                leaveTable({ sessionId }).catch((reason: unknown) => message.error(explain(reason, 'Leaving did not go through. Try again.')));

        });
    };

    // A new picture for the token, or a first one for a player who joined without. The old one is
    // deleted by the server, see keepAvatar in convex/play.ts.
    const changePicture = (picture: File | undefined) =>
    {
        if (!picture)
            return;

        message.clear();
        setUploading(true);
        toAvatar(picture)
            .then(
                async (blob) =>
                {
                    const kept = await uploadAvatar({ session: sessionId }, blob, authToken);

                    if (kept)
                        message.done('Your token has its new picture.');
                    else
                        message.error('That picture was refused. Pick another one.');

                },
                () => message.error('That picture could not be read. Pick another one.'),
            )
            .catch((reason: unknown) => message.error(explain(reason, 'The picture did not upload. Check the connection and try again.')))
            .finally(() => setUploading(false));
    };

    return (
        <main className="ttrpg-player">
            {onTable && (
                <div className={`ttrpg-panel ttrpg-corner${idle ? ' ttrpg-hidden' : ''}`}>
                    <button
                        type="button"
                        className="ttrpg-segment"
                        aria-label={fullscreen ? 'Leave full screen' : 'Full screen'}
                        title={fullscreen ? 'Leave full screen' : 'Full screen'}
                        onClick={toggle}
                    >
                        <FontAwesomeIcon icon={fullscreen ? faCompress : faExpand} />
                    </button>
                </div>
            )}

            {/* Both corners make way for the move sheet and the hit sheet at the bottom. */}
            {!pending && !targets && !rolling && !checking && (
                <div className={`ttrpg-panel ttrpg-corner ttrpg-corner--left${idle ? ' ttrpg-hidden' : ''}`}>
                    <RulerPicker
                        tool={tool}
                        onMeasure={(next) => setTool(next ?? resting)}
                        start
                    />
                    <DrawPicker
                        tool={tool}
                        onSketch={(next) => setTool(next ?? resting)}
                        pen={pen}
                        onPen={setPen}
                        colour={tokens?.find((token) => token.id === mine)?.color ?? highlight}
                        start
                    />
                    {/* Frozen, or waiting for their turn, players cannot attack, see play.hit. */}
                    <AttackButton onClick={startTargets} disabled={held && !onTable} />
                    <button type="button" className="ttrpg-segment" aria-pressed={diceOpen} aria-expanded={diceOpen} aria-label="Dice" title="Roll dice" onClick={() =>
                    {
                        setDiceOpen(!diceOpen);
                        setChatOpen(false);
                    }}
                    >
                        <FontAwesomeIcon icon={faDice} />
                    </button>
                    <ChatButton
                        open={chatOpen}
                        unread={chatUnread}
                        onClick={() =>
                        {
                            setChatOpen(!chatOpen);
                            setDiceOpen(false);
                        }}
                    />
                    {myTurn && (
                        <button
                            type="button"
                            className="ttrpg-segment ttrpg-segment--confirm"
                            onClick={() => void endTurn({ sessionId }).catch((reason: unknown) => message.error(explain(reason, 'That did not go through. Try again.')))}
                        >
                            <FontAwesomeIcon icon={faForwardStep} />
                            End turn
                        </button>
                    )}
                </div>
            )}

            {rolling && !pending && !targets && (
                <RollSheet title="Roll initiative" note={system === 'pf2e' ? 'Usually your Perception' : undefined} rolls={rolls ?? []} system={system} own={ownColour} bonus={ownBonus} onDice={sendDice} onSend={sendRoll} />
            )}

            {diceOpen && !pending && !targets && !rolling && !checking && (
                <DicePanel rolls={rolls ?? []} onRoll={sendDice} system={system} phone own={ownColour} onClose={() => setDiceOpen(false)} />
            )}

            {chatOpen && !pending && !targets && !rolling && !checking && (
                <ChatPanel
                    messages={chat ?? []}
                    onSend={sendMessage}
                    players={mine ? (tokens ?? []).filter((token) => token.kind === 'player' && !token.summonOf && token.id !== mine) : []}
                    own={mine ?? undefined}
                    phone={!onTable}
                    onClose={() => setChatOpen(false)}
                />
            )}

            {/* Keyed on the text, so a new check starts with an empty field. */}
            {check && checking && !pending && !targets && <RollSheet key={check.text} title={check.text} rolls={rolls ?? []} system={system} own={ownColour} onDice={sendDice} onSend={sendCheck} />}

            {!onTable && !pending && !targets && (
                <div className="ttrpg-panel ttrpg-corner">
                    <Settings settings={screen} onChange={setScreen} phone>
                        <section className="ttrpg-shortcuts" aria-label="Your token">
                            <h3 className="ttrpg-subhead">Your token</h3>
                            <div className="ttrpg-token-actions">
                                <label className="ttrpg-segment ttrpg-segment--block" aria-disabled={uploading}>
                                    <FontAwesomeIcon icon={faImage} />
                                    {uploading ? 'Uploading' : 'Change picture'}
                                    <input
                                        type="file"
                                        accept="image/*"
                                        className="ttrpg-hidden-input"
                                        disabled={uploading}
                                        onChange={(event) =>
                                        {
                                            changePicture(event.target.files?.[0]);
                                            event.target.value = '';
                                        }}
                                    />
                                </label>
                                <button type="button" className="ttrpg-segment ttrpg-segment--block" onClick={leave}>
                                    <FontAwesomeIcon icon={faRightFromBracket} />
                                    Leave table
                                </button>
                            </div>
                        </section>
                        {token && mine && (
                            <section className="ttrpg-shortcuts" aria-label="Your numbers">
                                <h3 className="ttrpg-subhead">Your numbers</h3>
                                <StatsForm
                                    token={token}
                                    onSave={(stats) =>
                                        saveStats({ tokenId: mine, ...stats }).then(
                                            () => message.done('Your numbers are saved.'),
                                            (reason: unknown) =>
                                            {
                                                throw new Error(explain(reason, 'That did not save. Check the connection and try again.'));
                                            },
                                        )}
                                />
                            </section>
                        )}
                        {mine && <SummonList sessionId={sessionId} system={system} onError={message.error} />}
                        {token && mine && (
                            <section className="ttrpg-shortcuts" aria-label="Your conditions">
                                <h3 className="ttrpg-subhead">Your conditions</h3>
                                <ConditionPicker
                                    system={system}
                                    conditions={token.conditions ?? []}
                                    down={downPlayer(token)}
                                    saves={!secretSaves}
                                    onChange={(conditions) =>
                                        saveConditions({ tokenId: mine, conditions }).then(
                                            () => undefined,
                                            (reason: unknown) =>
                                            {
                                                throw new Error(explain(reason, 'That did not save. Check the connection and try again.'));
                                            },
                                        )}
                                />
                            </section>
                        )}
                    </Settings>
                </div>
            )}

            <MapCanvas
                scenario={shown}
                tokens={tokens}
                mode="play"
                tool={tool}
                placing={null}
                fogEpoch={0}
                pending={pending}
                frozen={held}
                turn={fight?.turn === 'enemy' ? null : (fight?.turn ?? null)}
                peek={false}
                // Null in the Player view's window, where every token answers the GM.
                own={mine}
                onTokenMove={onTable ? (id, to) => void move({ tokenId: id as Id<'tokens'>, ...to }).catch(failed) : undefined}
                onScenarioChange={onTable ? doorChanged : undefined}
                shared={fog ?? null}
                // A failed save is not said: the next sends everything seen, filling the gap.
                onExplored={onTable ? (shared) => void saveFog({ sessionId, ...shared }).catch(() => undefined) : undefined}
                fogSettings={fogLook ?? defaultFogSettings}
                onPathEnd={setPending}
                onPathCancel={() => setPending(null)}
                // A right click with nothing half done puts the ruler away, as in the editor.
                onToolCancel={() => (targets ? setTargets(null) : setTool(resting))}
                hit={lastHit}
                decals={decals}
                blood={blood ?? defaultBlood}
                system={system}
                targets={targets}
                attacker={mine}
                onTarget={pickTarget}
                onStats={screen.frameRate ? setStats : undefined}
                drafts={drafts}
                marks={marks}
                // Only a preview for the table, like a path being drawn. The table screen keeps its
                // own: it runs as the host, so its ruler would come back to it as the GM's too.
                onMark={onTable ? undefined : (next) => void mark({ sessionId, mark: next }).catch(() => undefined)}
                drawings={drawings}
                // No message when a send fails: the map drops a refused line. The table screen draws too, as the GM.
                onDrawLine={(key, points, used) => drawLine({ sessionId, key, points, pen: used }).then(() => undefined)}
                pen={pen}
                onEraseDrawings={(ids) => void eraseDrawings({ sessionId, drawingIds: ids as Id<'drawings'>[] }).catch((reason: unknown) => message.error(explain(reason, 'That did not go through. Try again.')))}
                onDraft={(id, points, feet) =>
                    void draw({ tokenId: id as Id<'tokens'>, points, feet }).catch(() =>
                    {
                        // Only a preview for the table: the move itself still checks and says what failed.
                    })}
                ping={ping}
                spell={spell}
                onCast={({ kind, from, to }, element) =>
                    void cast({ sessionId, kind, from, to, element }).catch((reason: unknown) =>
                        message.error(explain(reason, 'That spell did not go through. Try again.')),
                    )}
                onPing={(at) =>
                    void sendPing({ sessionId, ...at }).catch((reason: unknown) =>
                        message.error(explain(reason, 'That ping did not go through. Try again.')),
                    )}
            />

            <Toasts>
                {frozen && (
                    <Toast kind="info" icon={faSnowflake}>
                        Movement paused by the GM
                    </Toast>
                )}
                {fight && !fight.begun && (
                    <Toast kind="info" icon={faDiceD20}>
                        Rolling for initiative
                    </Toast>
                )}
                {fight?.begun && turnName && (
                    <Toast kind="info" icon={faDiceD20}>
                        {myTurn ? 'Your turn' : `${turnName}'s turn`}
                    </Toast>
                )}
                {fight?.upNext && !myTurn && (
                    <Toast kind="info" icon={faForwardStep}>
                        You are up next
                    </Toast>
                )}
                {stuck.length > 0 && (
                    <Toast kind="info" icon={faTriangleExclamation}>
                        {`${stuck.map((token) => (token.id === mine ? 'You' : token.name)).join(' and ')} ${stuck.length === 1 && stuck[0].id !== mine ? 'is' : 'are'} stuck in a wall. The GM has to move ${stuck.length === 1 && stuck[0].id === mine ? 'you' : 'them'}.`}
                    </Toast>
                )}
                {uploading && <Toast kind="busy">Uploading your picture</Toast>}
                {message.message && (
                    <Toast kind={message.message.kind} onClose={message.clear}>
                        {message.message.text}
                    </Toast>
                )}
            </Toasts>

            <MoveSheet move={pending} token={walker} onMove={confirm} onCancel={() => setPending(null)} />

            {targets && (
                <HitSheet
                    targets={picked}
                    hurts={(target) => mayHurt(fight !== null, mine, target)}
                    onApply={dealHit}
                    onCancel={() => setTargets(null)}
                />
            )}

            {screen.frameRate && stats && (
                <p className="ttrpg-panel ttrpg-stats" aria-hidden="true">
                    {`${stats.fps} fps Â· ${stats.frameMs.toFixed(1)} ms Â· worst ${stats.worstMs.toFixed(1)} ms`}
                </p>
            )}
        </main>
    );
}
