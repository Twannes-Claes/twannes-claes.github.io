import {
    faBed,
    faDiceD20,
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
import type { FunctionArgs } from 'convex/server';
import { ConvexError } from 'convex/values';
import { useActionState, useEffect, useState, type ReactNode } from 'react';

import type { BloodSettings, ChatSend, DiceAsk, FogSettings, GameSystem, HitKind, LootChange, Mark, Pen, PlayerCheck, PlayerFight, Scenario, SpellElement } from '../types';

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
import { uploadAvatar, uploadChatPicture } from '../services/backend';
import { sendDoor } from '../services/tableChannel';
import { dismiss, explain, fail, notify } from '../services/notify';

import { Backend } from './Backend';
import { CharacterList, PieceForm } from './CharacterList';
import { ChatPanel } from './ChatPanel';
import { SizeAndAura } from './AuraPicker';
import { ConditionPicker } from './ConditionPicker';
import { DicePanel } from './DicePanel';
import { DrawPicker, type Sketch } from './DrawPicker';
import { Loading, Spinner, Toast, Toasts } from './Feedback';
import { Fold } from './Fold';
import { FullscreenCorner } from './FullscreenCorner';
import { LootList } from './LootList';
import { MapCanvas } from './MapCanvas';
import { HitButton, HitSheet } from './HitSheet';
import { MoveSheet } from './MoveSheet';
import { NotesGroup } from './NotesGroup';
import { ReportGroup } from './Report';
import { RollSheet } from './RollSheet';
import { RulerPicker, type Measure } from './RulerPicker';
import { SettingGroup } from './SettingGroup';
import { Settings } from './Settings';
import { StatsForm } from './StatsForm';
import { SummonList } from './SummonList';
import { TabBar, type PlayTab } from './TabBar';
import { TitleMoment } from './TitleMoment';
import { StickOutRow, TokenFace } from './TokenPicture';
import { usePicture } from './usePicture';
import { useMoment } from './useMoment';
import { useNotes } from './useNotes';
import { useUnread } from './useUnread';
import { useIdle, useWakeLock } from './useScreen';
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
                {/* A prepared session is never played itself, only copies of it, see start in
                    convex/play.ts. Only its GM has a link to it. */}
                <p>{status.played ? 'The table is closed. This page opens it as soon as the GM continues.' : 'Start this session first, then open the Player view again.'}</p>
            </Note>
        );
    }

    if (table && status.host)
        return <Table sessionId={status.sessionId} mine={null} characterId={null} frozen={status.frozen} fogLook={status.fogLook} blood={status.blood} secretSaves={status.secretSaves} system={status.system} fight={status.fight} check={status.playerCheck} />;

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

    return <Table sessionId={status.sessionId} mine={status.mine} characterId={status.characterId} frozen={status.frozen} fogLook={status.fogLook} blood={status.blood} secretSaves={status.secretSaves} system={status.system} fight={status.fight} check={status.playerCheck} />;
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
 * Joining in short steps: the password the game master says out loud, then the character, made
 * here or, signed in, one of the saved ones, see CharacterList.tsx. The token appears at the spawn
 * point when it is done, with the companions made in the last step beside it. Someone
 * coming back whose phone forgot them picks their character instead, see rejoin in convex/play.ts.
 */
function JoinForm({ sessionId, name }: JoinFormProps)
{
    const convex = useConvex();
    const join = useMutation(api.play.join);
    const rejoin = useMutation(api.play.rejoin);
    const addSummon = useMutation(api.summons.add);
    const [password, setPassword] = useState<string | null>(null);
    const [characters, setCharacters] = useState<Character[]>([]);
    // The character being taken back, and why that did not work.
    const [taking, setTaking] = useState<Id<'tokens'> | null>(null);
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

    const [, check, checking] = useActionState(
        (_: void, form: FormData) =>
        {
            const typed = String(form.get('password'));

            return convex
                .mutation(api.play.check, { sessionId, password: typed })
                .then((players) =>
                {
                    if (!players)
                        return notify('That is not the password. Ask the GM.');

                    setPassword(typed);
                    setCharacters(players);
                })
                .catch(fail('Could not check the password. Check the connection.'));
        },
        undefined,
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
        rejoin({ sessionId, password: password ?? '', tokenId: id })
            .then((tokenId) =>
            {
                if (!tokenId)
                    notify('The password changed. Reload the page and type the new one.');

            })
            .catch(fail('That did not work. Check the connection and try again.'))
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
                    <button type="submit" className="ttrpg-button ttrpg-button--confirm" disabled={checking}>
                        {checking ? 'Checking' : 'Next'}
                    </button>
                </form>
                {/* Before the password, so Discord sending the browser back loses nothing typed. */}
                {saved === null && (
                    <section className="ttrpg-panel ttrpg-card" aria-label="Keep your character">
                        <p className="ttrpg-dashboard__note">Sign in to keep your character.</p>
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
                        onSave={(fields, companions) =>
                            join({ sessionId, password: password ?? '', ...fields }).then(async (tokenId) =>
                            {
                                const to = joined(tokenId);

                                // One at a time, so each finds its own spot beside the new token.
                                for (const companion of companions)
                                    await addSummon({ sessionId, ...companion });

                                return to;
                            })}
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
                                <TokenFace {...character} />
                                <span className="ttrpg-character__name">{character.name}</span>
                                {taking === character.id && <Spinner />}
                            </button>
                        ))}
                    </div>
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
    /** The saved character they play, which has notes, or null for a player without an account. */
    characterId: Id<'characters'> | null;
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
 * token. Without one it is the Player view on the table screen, only the map: the GM opens doors
 * and moves any token from it, and has the rest in the GM view. Kept awake, its full screen button
 * fades out like the GM view's controls, and it saves what the party saw, so the fog is remembered
 * while the GM view is in Edit, see saveFog in convex/play.ts.
 */
function Table({ sessionId, mine, characterId, frozen, fogLook, blood, secretSaves, system, fight, check }: TableProps)
{
    const onTable = mine === null;
    // What a press does: open doors on the table screen, as in the editor, or on a phone with no
    // ruler on draw paths from the own token.
    const resting = onTable ? 'open-doors' : 'select';
    const scenario = useQuery(api.play.scenario, { sessionId });
    const tokens = useQuery(api.play.tokens, { sessionId, asPlayer: onTable });
    const fog = useQuery(api.play.fog, { sessionId });
    const ping = useQuery(api.play.ping, { sessionId });
    const spell = useQuery(api.play.spell, { sessionId, asPlayer: onTable });
    const cast = useMutation(api.play.cast);
    const lastHit = useQuery(api.play.lastHit, { sessionId, asPlayer: onTable });
    const decals = useQuery(api.play.decals, { sessionId, asPlayer: onTable });
    const hit = useMutation(api.play.hit);
    const sendFeedback = useMutation(api.feedback.send);
    // The tokens picked for an attack or a heal, or null when not picking, see HitSheet.
    const [targets, setTargets] = useState<string[] | null>(null);
    // The line, circle or cone the targets came from, for an element to play in with the damage.
    const [area, setArea] = useState<Mark>();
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
    const takeRest = useMutation(api.play.rest);
    const draw = useMutation(api.play.draw);
    const saveFog = useMutation(api.play.saveFog);
    const saveStats = useMutation(api.play.setStats);
    const saveConditions = useMutation(api.play.setConditions);
    const saveSize = useMutation(api.play.setSize);
    const saveAura = useMutation(api.play.setAura);
    const rollInitiative = useMutation(api.play.rollInitiative);
    const rollCheck = useMutation(api.play.rollCheck);
    const rolls = useQuery(api.dice.list, onTable ? 'skip' : { sessionId });
    const rollDice = useMutation(api.dice.roll);
    const chat = useQuery(api.chat.list, onTable ? 'skip' : { sessionId });
    const people = useQuery(api.chat.people, onTable ? 'skip' : { sessionId });
    const sendChat = useMutation(api.chat.send);
    const [tab, setTab] = useState<PlayTab>('map');
    const chatUnread = useUnread(chat, tab === 'chat', true);
    // Followed only while the panel it is in is open.
    const loot = useQuery(api.loot.list, tab === 'chat' ? { sessionId } : 'skip');
    const changeLoot = useMutation(api.loot.change);
    const notes = useNotes(characterId);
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

    const { moment, endMoment } = useMoment(scenario ?? null, fight !== null && !fight.begun);
    const [screen, setScreen] = useScreenSettings();
    const [stats, setStats] = useState<FrameStats | null>(null);
    const [uploading, setUploading] = useState(false);
    const picture = usePicture();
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
    const stuck = scenario && !scenario.noSpawn ? own.filter((token) => stuckAt(scenario, token)) : [];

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

    const failed = fail('That move did not go through. Try again.');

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
        (picture ? uploadChatPicture(sessionId, picture, authToken) : Promise.resolve(undefined))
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

    // The panel only names this player's own token, see LootList.tsx.
    const sendLoot = (change: LootChange) => changeLoot({ sessionId, change: change as FunctionArgs<typeof api.loot.change>['change'] }).then(() => undefined);

    const sendCheck = (roll: number) =>
        rollCheck({ sessionId, roll }).then(
            () => undefined,
            (reason: unknown) =>
            {
                throw new Error(explain(reason, 'That roll did not go through. Try again.'));
            },
        );

    const picked = targets ? tokens.filter((candidate) => targets.includes(candidate.id)) : [];

    const dealHit = (kind: HitKind, amount: number, halved: string[], element?: SpellElement) =>
        hit({ sessionId, tokenIds: picked.map((target) => target.id as Id<'tokens'>), kind, amount, halved: halved as Id<'tokens'>[], spell: area && element && { kind: area.kind, from: area.from, to: area.to, element } }).then(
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
        setArea(undefined);
    };

    const confirm = () =>
    {
        if (!pending)
            return;

        const end = pending.points[pending.points.length - 1];

        setPending(null);
        dismiss();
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

    // Full HP again, without temp HP or conditions, see restedOn in map/health.ts.
    const rest = () =>
    {
        void confirmAction('Rest? You get full HP and lose temp HP and conditions.', 'Rest').then((yes) =>
        {
            if (yes)
                takeRest({ sessionId }).catch(fail());

        });
    };

    // The token goes, and the page turns back to the join form, see Player.
    const leave = () =>
    {
        void confirmAction('Leave the table? Your token goes, and you can join again with the password.', 'Leave').then((yes) =>
        {
            if (yes)
                leaveTable({ sessionId }).catch(fail('Leaving did not go through. Try again.'));

        });
    };

    // A new picture for the token, or a first one for a player who joined without. The old one is
    // deleted by the server, see keepAvatar in convex/play.ts.
    const savePicture = () =>
    {
        dismiss();
        setUploading(true);
        picture.blob()
            .then(async (blob) =>
            {
                if (!blob)
                    return;

                const kept = await uploadAvatar({ session: sessionId }, blob, authToken);

                picture.clear();

                if (kept)
                    notify('Your token has its new picture.', 'done');
                else
                    notify('That picture was refused. Pick another one.');

            })
            .catch(fail('The picture did not upload. Check the connection and try again.'))
            .finally(() => setUploading(false));
    };

    // One that can stick out waits for that choice, any other goes up right away.
    const changePicture = (file: File | undefined) => void picture.pick(file).then((cutOut) => cutOut === false && savePicture());

    return (
        <main className="ttrpg-player">
            {/* The bar makes way for the move sheet and the hit sheet at the bottom. */}
            {!onTable && !pending && !targets && !rolling && !checking && (
                <TabBar tab={tab} onTab={setTab} chatUnread={chatUnread} me>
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
                        colour={ownColour ?? highlight}
                        start
                    />
                    {/* Frozen, or waiting for their turn, players cannot attack, see play.hit. */}
                    <HitButton onClick={startTargets} disabled={held} />
                    {myTurn && (
                        <button
                            type="button"
                            className="ttrpg-segment ttrpg-segment--confirm"
                            onClick={() => void endTurn({ sessionId }).catch(fail())}
                        >
                            <FontAwesomeIcon icon={faForwardStep} />
                            End turn
                        </button>
                    )}
                </TabBar>
            )}

            {onTable && <FullscreenCorner hidden={idle} />}

            {/* After the title that says so, see TitleMoment.tsx. */}
            {rolling && moment?.kind !== 'fight' && !pending && !targets && (
                <RollSheet title="Roll initiative" note={system === 'pf2e' ? 'Usually your Perception' : undefined} rolls={rolls ?? []} system={system} own={ownColour} bonus={ownBonus} onDice={sendDice} onSend={sendRoll} />
            )}

            {tab === 'dice' && !pending && !targets && !rolling && !checking && (
                <DicePanel rolls={rolls ?? []} onRoll={sendDice} system={system} phone own={ownColour} onClose={() => setTab('map')} />
            )}

            {tab === 'chat' && !pending && !targets && !rolling && !checking && (
                <ChatPanel
                    messages={chat ?? []}
                    onSend={sendMessage}
                    players={people}
                    own={mine ?? undefined}
                    loot={<LootList loot={loot ?? null} own={mine ?? undefined} onChange={sendLoot} />}
                    phone
                    onClose={() => setTab('map')}
                />
            )}

            {/* Keyed on the text, so a new check starts with an empty field. */}
            {check && checking && !pending && !targets && <RollSheet key={check.text} title={check.text} rolls={rolls ?? []} system={system} own={ownColour} onDice={sendDice} onSend={sendCheck} />}

            {!onTable && !pending && !targets && (
                <Settings settings={screen} onChange={setScreen} phone open={tab === 'me'} onOpen={(open) => setTab(open ? 'me' : 'map')} feedback={<ReportGroup onSend={sendFeedback} as={ownToken?.name} />}>
                    {token && mine && (
                        <SettingGroup title="Your numbers" folds="open">
                            <StatsForm
                                token={token}
                                onSave={(stats) =>
                                    saveStats({ tokenId: mine, ...stats }).then(
                                        () => notify('Your numbers are saved.', 'done'),
                                        (reason: unknown) =>
                                        {
                                            throw new Error(explain(reason, 'That did not save. Check the connection and try again.'));
                                        },
                                    )}
                            />
                        </SettingGroup>
                    )}
                    {notes && <NotesGroup notes={notes} />}
                    {mine && <SummonList sessionId={sessionId} system={system} color={ownColour ?? highlight} />}
                    {token && mine && (
                        <SettingGroup title="Your conditions" folds="open">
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
                        </SettingGroup>
                    )}
                    {token && mine && (
                        <SettingGroup title="Your space" folds="open">
                            <SizeAndAura token={token} grid={scenario?.grid} onSize={(size) => saveSize({ tokenId: mine, size })} onAura={(feet) => saveAura({ tokenId: mine, feet })} />
                        </SettingGroup>
                    )}
                    <SettingGroup title="Your token" folds="open">
                        <button type="button" className="ttrpg-group__row ttrpg-group__row--action" onClick={rest}>
                            <span className="ttrpg-group__label">
                                <FontAwesomeIcon icon={faBed} />
                                Rest
                            </span>
                        </button>
                        <label className="ttrpg-group__row ttrpg-group__row--action" aria-disabled={uploading}>
                            <span className="ttrpg-group__label">
                                <FontAwesomeIcon icon={faImage} />
                                {uploading ? 'Uploading' : 'Change picture'}
                            </span>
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
                        <Fold open={picture.picked?.cutOut === true}>
                            <div className="ttrpg-piece-form__portrait ttrpg-new-picture">
                                <TokenFace name={ownToken?.name ?? ''} color={ownColour ?? highlight} avatar={picture.picked?.src} />
                            </div>
                            <StickOutRow picture={picture} />
                            <div className="ttrpg-popover__foot">
                                <button type="button" className="ttrpg-segment ttrpg-segment--block" disabled={uploading} onClick={picture.clear}>
                                    Cancel
                                </button>
                                <button type="button" className="ttrpg-segment ttrpg-segment--block ttrpg-segment--confirm" disabled={uploading} onClick={savePicture}>
                                    Save
                                </button>
                            </div>
                        </Fold>
                        <button type="button" className="ttrpg-group__row ttrpg-group__row--action ttrpg-group__row--danger" onClick={leave}>
                            <span className="ttrpg-group__label">
                                <FontAwesomeIcon icon={faRightFromBracket} />
                                Leave table
                            </span>
                        </button>
                    </SettingGroup>
                </Settings>
            )}

            <MapCanvas
                scenario={shown}
                // The own one still comes along, for the Me page, see tokens in convex/play.ts.
                tokens={scenario.noSpawn ? [] : tokens}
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
                // The ruler's colour while the own token is not on the map.
                gmColor={ownColour}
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
                // Only a preview for the table, like a path being drawn.
                onMark={(next) => void mark({ sessionId, mark: next }).catch(() => undefined)}
                drawings={drawings}
                // No message when a send fails: the map drops a refused line.
                onDrawLine={(key, points, used) => drawLine({ sessionId, key, points, pen: used }).then(() => undefined)}
                pen={pen}
                onEraseDrawings={(ids) => void eraseDrawings({ sessionId, drawingIds: ids as Id<'drawings'>[] }).catch(fail())}
                onDraft={(id, points, feet) =>
                    void draw({ tokenId: id as Id<'tokens'>, points, feet }).catch(() =>
                    {
                        // Only a preview for the table: the move itself still checks and says what failed.
                    })}
                ping={ping}
                follow
                spell={spell}
                onCast={({ kind, from, to }, element) =>
                    void cast({ sessionId, kind, from, to, element }).catch(fail('That spell did not go through. Try again.'))}
                // Without themselves, who they can still tap to add, see tokensIn in map/view.ts.
                onHit={
                    held
                        ? undefined
                        : (ids, drawn) =>
                        {
                            startTargets();
                            setTargets(ids);
                            setArea(drawn);
                        }
                }
                onPing={(at) =>
                    void sendPing({ sessionId, ...at }).catch(fail('That ping did not go through. Try again.'))}
            />

            {moment && <TitleMoment key={moment.kind + moment.map.id} moment={moment} onDone={endMoment} />}

            <Toasts>
                {frozen && (
                    <Toast kind="info" icon={faSnowflake}>
                        Movement paused by the GM
                    </Toast>
                )}
                {/* After the title that says so too. */}
                {fight && !fight.begun && moment?.kind !== 'fight' && (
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
            </Toasts>

            <MoveSheet move={pending} token={walker} onMove={confirm} onCancel={() => setPending(null)} />

            {targets && (
                <HitSheet
                    targets={picked}
                    hurts={(target) => mayHurt(fight !== null, mine, target)}
                    area={area !== undefined}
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
