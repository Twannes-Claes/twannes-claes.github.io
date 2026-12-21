import { faBell, faCheck, faDiceD20, faDroplet, faHatWizard, faHeartCrack, faPalette, faPen, faSkull, faSnowflake, faTriangleExclamation, faTv, faUserSecret } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useEffect, useEffectEvent, useRef, useState, type DragEvent, type MouseEvent, type ReactNode } from 'react';

import type { BloodSettings, ChatSend, DiceAsk, FogSettings, GameSystem, HitKind, Initiative, Live, MapPick, Mark, PictureBytes, Pen, Point, PropPicture, Scenario, SpellElement, Store, Token, Track } from '../types';

import { isConcealed } from '../content/conditions';
import { maxPlayers } from '../content/limits';
import { defaultVolume } from '../content/music';
import { blankScenario } from '../content/scenarios';
import { gameSystems } from '../content/systems';
import { penWidths } from '../map/drawings';
import { defaultFogSettings, mistColors, type MistLook } from '../map/fog';
import { defaultBlood, mayHurt, withoutNumbers, withoutSaves } from '../map/health';
import { nextTurn } from '../map/initiative';
import { newProp } from '../map/props';
import { landingAt } from '../map/size';
import { sameCells } from '../map/grid';
import { regridSpawn, regridSpots, roomAt, stuckAt } from '../map/spawn';
import { toggleDoor, type ToolId } from '../map/tools';
import { scenarioFromUvtt } from '../map/uvtt';
import type { FrameStats, PendingMove } from '../map/view';
import { pictureSrc } from '../services/config';
import { confirmAction, kickPlayer } from '../services/confirm';
import { fail, notify } from '../services/notify';
import { baseName } from '../services/images';
import { listenForDoors, type DoorChange } from '../services/tableChannel';

import { DrawPicker } from './DrawPicker';
import { Spinner, Toast, Toasts } from './Feedback';
import { FogPanel } from './FogPanel';
import { FullscreenCorner } from './FullscreenCorner';
import { gmAttacker, HitButton, HitSheet } from './HitSheet';
import { GridPanel } from './GridPanel';
import { CheckPanel } from './CheckPanel';
import { ChatPanel } from './ChatPanel';
import { DicePanel } from './DicePanel';
import { InitiativePanel } from './InitiativePanel';
import { LiveControls, Players } from './LiveControls';
import { LootList } from './LootList';
import { MapCanvas } from './MapCanvas';
import { MonsterList, Monsters } from './Monsters';
import { MoveSheet } from './MoveSheet';
import { MusicPanel } from './MusicPanel';
import { PlayDock, type PlayTool } from './PlayDock';
import { Popover } from './Popover';
import { PresetLibrary } from './PresetLibrary';
import { PropLibrary } from './PropLibrary';
import { RulerPicker } from './RulerPicker';
import { ScenarioList } from './ScenarioList';
import { Settings } from './Settings';
import { StatBlock } from './StatBlock';
import { TabBar } from './TabBar';
import { SelectPanel } from './SelectPanel';
import { SettingGroup, SettingRow, SwitchRow } from './SettingGroup';
import { TitleMoment } from './TitleMoment';
import { PropMenu, TokenMenu } from './TokenMenu';
import { Tray } from './Tray';
import { ToolRail } from './ToolRail';
import { useHistory } from './useHistory';
import { useLocalTable } from './useLocalTable';
import { useMoment } from './useMoment';
import { useUnread } from './useUnread';
import { useScreenSettings } from './useScreenSettings';
import { useIdle, useWakeLock } from './useScreen';
import { WallPanel, type WallKind } from './WallPanel';
import { RingPicker } from './RingPicker';
import { MistPanel } from './MistPanel';
import { NotePins } from './NotePins';

/**
 * Both play modes show the map in play. The GM view dims the fog and shows every monster, with
 * the GM's controls; the Player view shows only what the players may see, see GM view
 * and Player view in PLAN.md.
 */
type Mode = 'edit' | 'gm' | 'players';

/** The map tool behind each kind of the walls tool, see WallPanel. */
const wallTools: Record<WallKind, ToolId> = { wall: 'walls', ring: 'rings', change: 'doors' };

/**
 * The fight in a line, for its toast: rolling, or the round and whose turn it is. The Player view
 * says Enemy for one hidden or invisible, as the players' screens do.
 */
function fightLine(fight: Initiative, tokens: Token[], asPlayers: boolean): string
{
    if (!fight.begun)
        return 'Rolling for initiative';

    const token = tokens.find((candidate) => candidate.id === fight.turn);

    if (!token)
        return `Round ${fight.round}`;

    return `Round ${fight.round} · ${asPlayers && isConcealed(token) ? 'Enemy' : token.name}'s turn`;
}

/**
 * A saved session's tokens where the server puts them once the scenario's grid is saved, see
 * regrid in convex/play.ts, so they ride the lines before then too. As they are once it is saved.
 */
function regridded<T extends Token>(scenario: Scenario, tokens: T[], savedGrid: Scenario['grid'] | undefined): T[]
{
    if (!savedGrid || sameCells(savedGrid, scenario.grid))
        return tokens;

    const spots = regridSpots(scenario, tokens, savedGrid);

    return tokens.map((token, at) => ({ ...token, ...spots[at] }));
}

/** How long the editor waits after the last change before it saves. */
const saveDelay = 1000;
const pictureFailed = 'That picture did not upload. Is it a PNG, WebP or JPEG?';

/**
 * Whether the editor's changes are stored, quietly in the bottom right: a spinner while they
 * wait, a tick once saved, and a warning that stays when the last save failed.
 */
function SaveState({ unsaved, failed }: { unsaved: boolean; failed: boolean })
{
    if (failed)
    {
        return (
            <p
                className="ttrpg-panel ttrpg-saved ttrpg-saved--failed"
                role="alert"
                title="Saves again on your next change"
            >
                <FontAwesomeIcon icon={faTriangleExclamation} />
                Not saved
            </p>
        );
    }

    return (
        <p className="ttrpg-panel ttrpg-saved" role="status">
            {unsaved ? <Spinner /> : <FontAwesomeIcon icon={faCheck} />}
            {unsaved ? 'Saving' : 'Saved'}
        </p>
    );
}

interface MapEditorProps
{
    /** The scenarios it opens with. Empty starts with one blank map. */
    initial: Scenario[];
    /** The game master's prop pictures it opens with. */
    library: PropPicture[];
    /** The size of every stored file besides the props, for the storage meter. 0 in the demo. */
    otherBytes?: number;
    /** The size of each stored map picture of the session. Missing in the demo. */
    backgrounds?: PictureBytes[];
    /** Where pictures go and changes are saved, see Store in types.ts. */
    store: Store;
    /** Shows the frame rate, see pages/Editor.tsx. The settings can show it too. */
    debug: boolean;
    /** A saved session's live play: starting it, and the players' tokens. Not in the demo. */
    live?: Live;
    /** Add maps, the list of the GM's other sessions, see AddMaps.tsx. Not in the demo. */
    mapSources?: (onAdd: (picks: MapPick[]) => Promise<void>, onClose: () => void) => ReactNode;
    /** The way to send a bug or an idea, in the settings, see Report.tsx. Not in the demo. */
    feedback?: ReactNode;
}

/**
 * The editor and its play mode: scenarios, the edit tools, undo, play mode with the fog, and
 * importing .dd2vtt maps. The demo and a saved session both use it, with a different store; with
 * a save in the store it saves a second after the last change.
 */
export function MapEditor({ initial, library: initialLibrary, otherBytes = 0, backgrounds = [], store, debug, live, mapSources, feedback }: MapEditorProps)
{
    const history = useHistory(() => (initial.length > 0 ? initial : [blankScenario('Map 1')]));
    const scenarios = history.present;
    // What the server has, to tell what changed. An empty session saves its blank map at once.
    const [saved, setSaved] = useState(initial);
    // A game opens on the map its table is on, and an open table in the GM view.
    const [activeId, setActiveId] = useState((live?.played && live.activeScenarioId) || scenarios[0].id);
    const [mode, setMode] = useState<Mode>(live?.live ? 'gm' : 'edit');
    const [addingMaps, setAddingMaps] = useState(false);
    const [tool, setTool] = useState<ToolId>('select');
    const [fogEpoch, setFogEpoch] = useState(0);
    // An upload or import on its way, shown with a spinner until it lands.
    const [busy, setBusy] = useState<string | null>(null);
    const [saveFailed, setSaveFailed] = useState(false);
    // For the background button's tip, see ScenarioList, by picture address.
    const [pictureBytes, setPictureBytes] = useState(() => new Map(backgrounds.map(({ src, bytes }) => [src, bytes])));
    const [library, setLibrary] = useState(initialLibrary);
    const [placing, setPlacing] = useState<PropPicture | null>(null);
    const [wallSnap, setWallSnap] = useState(1);
    const [wallKind, setWallKind] = useState<WallKind>('wall');
    const [mistCircle, setMistCircle] = useState(false);
    const [mistLook, setMistLook] = useState<MistLook>({ color: mistColors[0], density: 0.6 });
    // Where the notes tool pressed, while the new note's words are written.
    const [noteDraft, setNoteDraft] = useState<Point | null>(null);
    const [pending, setPending] = useState<PendingMove | null>(null);
    const [playTool, setPlayTool] = useState<PlayTool>('open-doors');
    // The one panel open above the play dock.
    const [panel, setPanel] = useState<'monsters' | 'fog' | 'initiative' | 'check' | 'music' | 'dice' | 'chat' | null>(null);
    // The music panel stays once opened, or once a map with music is played, so it plays on in Edit
    // and while closed.
    const [musicOpened, setMusicOpened] = useState(false);
    /** The track this tab started the fight with, until it ends. */
    const [fightTrack, setFightTrack] = useState<Track | null>(null);
    const [fighting, setFighting] = useState(false);
    // A map's music volume while its slider is dragged, saved once it is let go, so undo takes one step.
    const [volumeDraft, setVolumeDraft] = useState<{ id: string; volume: number } | null>(null);
    const [pen, setPen] = useState<Pen>({ width: penWidths.start });
    // The tokens picked for an attack or a heal, or null when not picking, see HitSheet.
    const [targets, setTargets] = useState<string[] | null>(null);
    // The line, circle or cone the targets came from, for an element to play in with the damage.
    const [area, setArea] = useState<Mark>();
    // The token the GM picked to hit as, or gmAttacker, over the one whose turn it is.
    const [chosen, setChosen] = useState<string | null>(null);
    // Whether the next token tapped while picking becomes the attacker, see HitSheet.
    const [choosing, setChoosing] = useState(false);
    // The token right-clicked in the GM view, with where, and the preset whose stat block it opened.
    const [menu, setMenu] = useState<{ id: string; at: Point } | null>(null);
    // The prop right-clicked in Edit's Props tool or the GM view, with where, see PropMenu.
    const [propMenu, setPropMenu] = useState<{ id: string; at: Point } | null>(null);
    const [reading, setReading] = useState<string | null>(null);
    // The tokens picked with the Select tool in Edit, see SelectPanel.
    const [selected, setSelected] = useState<string[]>([]);
    const [fogDraft, setFogDraft] = useState<FogSettings | null>(null);
    const [stats, setStats] = useState<FrameStats | null>(null);
    const [screen, setScreen] = useScreenSettings();
    const playing = mode !== 'edit';
    // The screen stays on, and the controls step aside once the mouse rests as long as this
    // screen's settings say, unless a move is waiting on its sheet.
    const idle = useIdle(screen.hideAfter, playing && !pending && screen.hideAfter > 0);
    const showStats = debug || screen.frameRate;
    const unsaved = Boolean(store.save) && scenarios !== saved;

    useWakeLock(playing);

    // Sends only the scenarios that changed. Undo and every edit make new objects, so comparing them
    // by identity is enough. Also run at once before the session is copied, opened or closed.
    const saveChanges = (): Promise<void> =>
    {
        if (!store.save || !unsaved)
            return Promise.resolve();

        const changed = scenarios.filter((scenario) => !saved.includes(scenario));
        // The backgrounds undo and redo can still bring back, so the save keeps their pictures.
        const held = [...new Set(history.states.flatMap((state) => state.flatMap((scenario) => scenario.background ?? [])))];

        return store.save(scenarios, changed, held).then(
            () =>
            {
                setSaved(scenarios);
                setSaveFailed(false);
            },
            () =>
            {
                setSaveFailed(true);

                throw new Error('Your last changes did not save. Check the connection and try again.');
            },
        );
    };

    // SaveState says when it failed. An effect event, so a render alone never delays it.
    const autosave = useEffectEvent(() => void saveChanges().catch(() => undefined));

    // Saves a moment after the last change.
    useEffect(() =>
    {
        if (!store.save || scenarios === saved)
            return;

        const timer = window.setTimeout(() => autosave(), saveDelay);

        return () => window.clearTimeout(timer);
    }, [scenarios, saved, store]);

    // A door opened or closed on the table screen's Player view, which leaves saving the map to
    // this editor, see services/tableChannel.ts. Kept like a click here, undo and autosave alike.
    const sessionId = live ? live.sessionId : null;
    const doorFromTable = useEffectEvent((door: DoorChange) =>
        history.commit((current) =>
            current.map((scenario) =>
                scenario.id === door.scenarioId
                    ? {
                        ...scenario,
                        walls: scenario.walls.map((wall) =>
                            wall.id === door.wallId && wall.door && wall.door.open !== door.open ? toggleDoor(wall) : wall,
                        ),
                    }
                    : scenario,
            ),
        ),
    );

    useEffect(() => (sessionId ? listenForDoors(sessionId, doorFromTable) : undefined), [sessionId]);

    // Leaving the editor drops its undo, so the map pictures only undo still held are freed now, see
    // release in convex/sessions.ts. A failure only leaves them for the next save.
    useEffect(() => () => void store.release?.().catch(() => undefined), [store]);

    // Closing the tab with changes still waiting asks first.
    useEffect(() =>
    {
        if (!unsaved)
            return;

        const leaving = (event: BeforeUnloadEvent) => event.preventDefault();

        window.addEventListener('beforeunload', leaving);

        return () => window.removeEventListener('beforeunload', leaving);
    }, [unsaved]);

    // Another tool puts the picked picture down, so coming back to Props starts with editing.
    const pickTool = (next: ToolId) =>
    {
        setTool(next);
        setPlacing(null);
        setMenu(null);
        setSelected([]);
    };

    // Shows label with a spinner while the work runs.
    function track<T>(label: string, work: Promise<T>): Promise<T>
    {
        setBusy(label);

        return work.finally(() => setBusy(null));
    }

    const upload = (files: File[]) =>
    {
        if (files.length === 0)
            return;

        const count = files.length === 1 ? 'the picture' : `${files.length} pictures`;

        track(`Uploading ${count}`, Promise.all(files.map(store.uploadProp)))
            .then((pictures) =>
            {
                // A picture already in the library comes back as that one, see uploadProp in
                // services/backend.ts, so it is placed but not listed twice.
                const known = new Set(library.map((picture) => picture.id));
                const added = pictures.filter((picture, at) => !known.has(picture.id) && pictures.findIndex((other) => other.id === picture.id) === at);
                const what = added.length === 1 ? 'the picture' : `${added.length} pictures`;

                setLibrary((current) => [...current, ...added]);
                setPlacing(pictures[0] ?? null);
                notify(added.length === 0 ? 'Already in your props. Click the map to place it.' : `Added ${what} to your props. Click the map to place it.`, 'done');
            })
            .catch(fail('One of those pictures did not upload. Is it a PNG, WebP or JPEG?'));
    };

    // Its placed copies go with it, on these maps here and on the others in convex/pictures.ts.
    // Only the maps that had one change, so the autosave sends just those.
    const removePicture = (picture: PropPicture) =>
        void confirmAction(`Delete ${picture.name} from your props? Every copy placed on your maps goes with it.`, 'Delete')
            .then((yes) =>
            {
                if (!yes)
                    return;

                return track(`Deleting ${picture.name}`, store.removeProp(picture)).then(() =>
                {
                    setLibrary((current) => current.filter((other) => other.id !== picture.id));
                    setPlacing((current) => (current?.id === picture.id ? null : current));
                    history.commit((current) =>
                        current.map((scenario) =>
                            scenario.props.some((prop) => prop.src === picture.src)
                                ? { ...scenario, props: scenario.props.filter((prop) => prop.src !== picture.src) }
                                : scenario,
                        ),
                    );
                    notify(`Deleted ${picture.name}.`, 'done');
                });
            })
            .catch(fail(`${picture.name} was not deleted. Check the connection and try again.`));

    // Undo can take away the open scenario, then the first one shows.
    const active = scenarios.find((scenario) => scenario.id === activeId) ?? scenarios[0];
    // The map being played shows the players' tokens, live. Any other map has only its monsters
    // then, and a session that is not live previews play mode with the test players.
    const liveMap = live && live.live && live.activeScenarioId === active.id ? live : null;
    // A saved session's monsters stand on their map whether it is played or not, beside the test
    // players, see placeMonster in convex/play.ts. The demo's are in this tab with the players.
    // The ones on the map's tray are off it, see Tray.tsx; the live map's tokens never hold them.
    const sessionMonsters = live ? live.monsters.filter((monster) => monster.scenarioId === active.id) : [];
    const savedGrid = saved.find((scenario) => scenario.id === active.id)?.grid;
    const fromServer = live ? regridded(active, liveMap ? liveMap.tokens : sessionMonsters.filter((monster) => monster.tray !== true), savedGrid) : [];
    // This tab's table, the demo's or the test players' off the live map, see useLocalTable.ts. The
    // map's things come from the live map when there is one, the session's from the saved session.
    const local = useLocalTable(active, liveMap ? [] : fromServer, live);
    const table = liveMap ?? local;
    const session = live ?? local;
    const monstersOf = live ? sessionMonsters : local.monsters;
    const tray = monstersOf.filter((monster) => monster.tray === true);
    const monstersHere = liveMap ? fromServer.filter((token) => token.kind === 'npc') : live ? fromServer : monstersOf.filter((monster) => monster.tray !== true);
    const standing = liveMap ? fromServer : local.standing;
    // A map without a spawn point shows no one at the table. Edit still has its monsters to place.
    const shown = !active.noSpawn ? standing : playing ? [] : monstersHere;
    // The grid this tab's tokens stand on. Whatever changes it, the Grid panel, undo or redo, puts
    // them back on its cells. A saved session's tokens are moved by its save, see regrid in
    // convex/play.ts.
    const [standingOn, setStandingOn] = useState({ id: active.id, grid: active.grid });

    if (standingOn.id !== active.id || standingOn.grid !== active.grid)
    {
        setStandingOn({ id: active.id, grid: active.grid });

        if (standingOn.id === active.id && !sameCells(standingOn.grid, active.grid))
            local.regrid(standingOn.grid);

    }

    // The map whose music plays: the live session's, whichever is open here. The demo has no session,
    // so there it is the one open in play mode.
    const playedMap = live ? scenarios.find((scenario) => live.live && scenario.id === live.activeScenarioId) : playing ? active : undefined;

    if (!musicOpened && session.tracks.some((track) => track.id === playedMap?.music))
        setMusicOpened(true);

    // The map and the fight the table is at, whichever map is open in Edit. Off a live session, the
    // one tried out in play mode.
    const fightAtTable = (live?.live ? live : local).initiative;

    if (fighting !== (fightAtTable !== null))
    {
        setFighting(!fighting);

        if (fighting)
            setFightTrack(null);

    }

    const tableMap = playing ? active : playedMap;
    const { moment, endMoment } = useMoment(tableMap ?? null, fightAtTable !== null && !fightAtTable.begun);

    const report = (promise: Promise<void>) => void promise.catch(fail());
    // The music panel plays it, so it is there from now on, unseen if it was never opened.
    const startFightMusic = (track: Track | null) =>
    {
        setFightTrack(track);

        if (track)
            setMusicOpened(true);

    };

    const monsterControls = session;
    const playerControls = table;
    const testCount = local.tokens.filter((token) => token.kind === 'player').length;

    // Across a wall, see stuckAt in map/spawn.ts; the map rings them too.
    const stuck = shown.filter((token) => stuckAt(active, token));

    // Where the last press let go on the page, to tell a monster dragged off the map onto the tray.
    // Heard before the map hears it, so the drag it ends is judged from where it ended.
    const letGo = useRef<Point | null>(null);

    useEffect(() =>
    {
        const up = (event: PointerEvent) =>
        {
            letGo.current = { x: event.clientX, y: event.clientY };
        };

        window.addEventListener('pointerup', up, true);

        return () => window.removeEventListener('pointerup', up, true);
    }, []);

    // A monster dragged off the map and let go over the tray goes onto it, hidden,
    // rather than where it was let go. False for anything else.
    const ontoTray = (id: string) =>
    {
        const at = letGo.current;
        const box = document.querySelector('.ttrpg-tray:not(.ttrpg-hidden, .ttrpg-leaving)')?.getBoundingClientRect();

        if (!at || !box || at.x < box.left || at.x > box.right || at.y < box.top || at.y > box.bottom)
            return false;

        if (!monstersHere.some((monster) => monster.id === id))
            return false;

        setMenu(null);
        report(monsterControls.stage(id, null, true));

        return true;
    };

    // The GM view walks a monster along a path, so one let go over the tray goes onto it too.
    const pathEnded = (move: PendingMove) =>
    {
        const taken = ontoTray(move.id);

        if (!taken)
            setPending(move);

        return taken;
    };

    // The token being dragged or walked on the map, so the tray shows and lights up for a monster.
    const [carried, setCarried] = useState<string | null>(null);
    const carryingMonster = carried !== null && monstersHere.some((monster) => monster.id === carried);

    // Dragged freely, or walked along a path: to the server for the live map's tokens and a saved
    // session's monsters on any map, here for the test players and the demo.
    const moveToken = (id: string, to: Point, path?: Point[]) =>
    {
        const mover = liveMap ?? (live && monstersHere.some((monster) => monster.id === id) ? live : local);

        if (!path && ontoTray(id))
            return;

        report(mover.move(id, to, path));
    };

    // Monsters leave the map for good, unlike the walls and props undo brings back, so whatever
    // calls this asks first: the erase tool, or the bin beside one in the Monsters panel.
    const removeMonsters = (ids: string[]) =>
    {
        for (const id of ids)
            report(monsterControls.removeMonster(id));

    };

    const eraseMonster = (monster: Token) =>
        void confirmAction(`Remove ${monster.name} from the map?`, 'Remove').then((yes) =>
        {
            if (yes)
                removeMonsters([monster.id]);

        });

    // Off the tray onto the map, lined up with the grid, hidden like any monster placed.
    const fromTray = (id: string, at: Point, stack: boolean) =>
    {
        const monster = tray.find((other) => other.id === id);

        if (!monster)
            return;

        setMenu(null);
        report(monsterControls.stage(id, landingAt(active, at, monster.size, stack ? [] : shown), true));
    };

    // What the Select tool's panel does to the picked monsters at once, see SelectPanel.
    const pickedMonsters = monstersHere.filter((monster) => selected.includes(monster.id));

    const hidePicked = (hidden: boolean) =>
    {
        for (const monster of pickedMonsters)
        {
            if ((monster.hidden === true) !== hidden)
                report(monsterControls.hide(monster.id, hidden));

        }
    };

    const trayPicked = () =>
    {
        for (const monster of pickedMonsters)
            report(monsterControls.stage(monster.id, null, true));

        setSelected((ids) => ids.filter((id) => !pickedMonsters.some((monster) => monster.id === id)));
    };

    const walker = pending ? shown.find((token) => token.id === pending.id) : undefined;

    // What a confirmed move writes: where the token ends, the path and when, so every screen
    // plays the same walk, see setTokens in map/view.ts.
    const confirmMove = () =>
    {
        if (!pending)
            return;

        moveToken(pending.id, pending.points[pending.points.length - 1], pending.points);
        setPending(null);
    };

    const freeze = () => report(table.freeze(!table.frozen));
    const decals = table.decals;
    const drawings = table.drawings;
    // No message when a send fails: the map drops a refused line, see drawTool in map/tools.ts.
    const drawLine = (key: string, points: Point[], used: Pen) => table.drawLine(key, points, used);
    const eraseDrawings = (ids: string[]) => report(table.eraseDrawings(ids));
    const blood = session.blood ?? defaultBlood;
    const secretSaves = session.secretSaves;
    const setSecretSaves = (secret: boolean) => report(session.setSecretSaves(secret));
    const gmColor = session.gmColor;
    const setGmColor = (color: string) => report(session.setGmColor(color));
    const privateWhispers = session.privateWhispers;
    // Read only means seen at the table: opened in the GM view of a live session, see readNote in convex/play.ts.
    const notesRead = live && live.live ? live.notesRead : [];
    const showNotes = (shown: boolean) => setScreen((current) => ({ ...current, notes: shown }));
    const setPrivateWhispers = (secret: boolean) => report(session.setPrivateWhispers(secret));
    const setBlood = (change: Partial<BloodSettings>) => report(session.setBlood({ ...blood, ...change }));
    const system = session.system;
    const setSystem = (next: GameSystem) => report(session.setSystem(next));
    const fight = table.initiative;
    const setFight = (next: Initiative | null) => report(table.setInitiative(next));
    const hitLog = table.hitLog;
    const undoHit = (id: string) => table.undoHit(id).catch(fail());
    const check = table.check;
    const setCheck = (next: { text: string; asked: string[] } | null) => report(table.setCheck(next));
    const rolls = table.rolls;
    const roll = (ask: DiceAsk) => table.roll(ask);
    // The chat and the loot are a game's, whichever map is open and while its table is closed too. In
    // a prepared session they stay in this tab, to try the panel, and a handout's picture with them.
    const chatting = live?.played ? live : local;
    const chat = chatting.chat;
    const chatUnread = useUnread(chat, panel === 'chat');
    const sendChat = (message: ChatSend) => chatting.sendChat(message);
    const deleteChat = (id: string) => report(chatting.deleteChat(id));
    // So are the players for them, never this tab's test players while its table is closed.
    const chatPlayers = (live?.live ? live.tokens : live?.played ? [] : standing).filter((token) => token.kind === 'player' && !token.summonOf);
    const upNext = session.upNext;
    const setUpNext = (on: boolean) => report(session.setUpNext(on));
    const clearDecals = () => report(table.clearDecals());
    const rest = () => void confirmAction('Rest? Every player gets full HP and loses temp HP and conditions.', 'Rest').then((yes) => yes && report(table.rest()));

    // The Player view hurts like a player without a token of their own, see mayHurt in map/health.ts.
    const hurts = (token: Token) => mode !== 'players' || mayHurt(fight !== null, null, token);

    // The GM hits as a token picked in HitSheet, else the one whose turn it is, else as the GM.
    // The Player view hits as the table does, without one.
    const attackers = mode === 'gm' ? shown.filter((token) => token.tray !== true) : [];
    // A pick only counts while its sheet is open.
    const from = targets && chosen;
    const attacker = from === gmAttacker ? undefined : (attackers.find((token) => token.id === from) ?? attackers.find((token) => token.id === fight?.turn));
    // Never the attacker as well, such as the token whose turn it is targeted from its menu.
    const aimed = targets && targets.filter((id) => id !== attacker?.id);

    const chooseAttacker = (id: string) =>
    {
        setChosen(id);
        setChoosing(false);
        setTargets((picked) => picked && picked.filter((other) => other !== id));
    };

    const dealHit = (kind: HitKind, amount: number, halved: string[], element?: SpellElement) =>
    {
        const ids = shown.filter((token) => aimed?.includes(token.id) && (kind === 'heal' || hurts(token))).map((token) => token.id);

        return table.hit(ids, kind, amount, halved, attacker?.id, area && element && { kind: area.kind, from: area.from, to: area.to, element }).then(() => setTargets(null));

    };

    // Taps pick targets, never the attacker. After HitSheet's crosshairs, a tap picks the attacker.
    const pickTarget = (id: string) =>
    {
        if (choosing && attackers.some((token) => token.id === id))
            chooseAttacker(id);
        else if (id !== attacker?.id)
            setTargets((picked) => picked && (picked.includes(id) ? picked.filter((other) => other !== id) : [...picked, id]));

    };

    // The Hit / Heal sheet opens over the dock like a panel, so it puts the open one away.
    const startTargets = () =>
    {
        setPlayTool('open-doors');
        setPanel(null);
        setChosen(null);
        setChoosing(false);
        setTargets([]);
        setArea(undefined);
    };

    const startTargetsOn = (ids: string[], from?: Mark) =>
    {
        startTargets();
        setTargets(ids);
        setArea(from);
    };

    // A right click with nothing half done: stop picking targets or placing a picture, or go back
    // to no tool.
    const putToolAway = () =>
    {
        if (targets)
            setTargets(null);
        else if (playing)
            setPlayTool('open-doors');
        else if (placing)
            setPlacing(null);
        else
            setTool('select');

    };

    // The right-clicked token, gone with the token itself, a map switch or a fight that killed it.
    // In Edit only with the tools a right click has nothing to cancel in, like a wall chain.
    const menuOpens = mode === 'gm' || (mode === 'edit' && (tool === 'select' || tool === 'pick' || tool === 'monsters'));
    // Not while placing, where a right click stops placing.
    const propMenuOpens = mode === 'gm' || (mode === 'edit' && tool === 'props' && !placing);
    const menuProp = propMenu && propMenuOpens ? active.props.find((prop) => prop.id === propMenu.id) : undefined;
    const menuToken = menu && menuOpens ? [...shown, ...tray].find((token) => token.id === menu.id) : undefined;
    const menuOnTray = menuToken?.tray === true;
    // In Edit, clear of the rail, or beside the Monsters panel when it is open.
    const statBlockBeside = mode !== 'edit' ? '' : tool === 'monsters' ? ' ttrpg-statblock-panel--beside' : ' ttrpg-statblock-panel--rail';
    const menuAt = menu ? menu.at : { x: 0, y: 0 };
    const menuMonster = menuToken?.kind === 'npc';
    const menuControls = menuMonster ? monsterControls : playerControls;
    const menuPreset = menuMonster ? monsterControls.presets.find((preset) => preset.id === menuToken.presetId) : undefined;
    const readPreset = monsterControls.presets.find((preset) => preset.id === reading);
    // A monster leaves the map, a live player the table, a test player this screen.
    const menuRemove = !menuToken
        ? undefined
        : menuMonster
            ? () => eraseMonster(menuToken)
            : liveMap
                ? () => kickPlayer(liveMap, menuToken.id, menuToken.name)
                : () => report(local.kick(menuToken.id));

    // A panel, a tool's pop-out and the Hit / Heal sheet open over the dock in one spot, so opening
    // one puts the others away.
    const togglePanel = (next: 'monsters' | 'fog' | 'initiative' | 'check' | 'music' | 'dice' | 'chat') =>
    {
        if (panel !== next)
        {
            setPlayTool('open-doors');
            setTargets(null);
        }

        setPanel((open) => (open === next ? null : next));
    };

    // A drawer or a pop-out from the top bar, like Players or the gear, opens over where the dock's
    // own sit, so they go.
    const putDockAway = () =>
    {
        setPanel(null);
        setPlayTool('open-doors');
        setTargets(null);
    };

    const pickPlayTool = (next: PlayTool) =>
    {
        setPlayTool(next);

        if (next === 'open-doors')
            return;

        setPanel(null);
        setTargets(null);
    };

    const fogSettings = fogDraft ?? session.fogLook ?? defaultFogSettings;

    // Saved for the session, and the draft dropped once the saved look has come back.
    const saveFog = (look: FogSettings | null) =>
    {
        if (!look)
            return;

        report(session.setFogLook(look).finally(() => setFogDraft(null)));
    };

    // Live, everyone forgets: the phones and every reload, not just this screen.
    const resetFog = () =>
    {
        setFogEpoch((epoch) => epoch + 1);
        notify(liveMap ? 'Fog of war reset on every screen.' : 'Fog of war reset.', 'done');

        report(table.resetFog());
    };

    // From Edit, a live session is run on the map the players are on, whichever was open to edit. With
    // that map deleted, they come to the one open here.
    const switchMode = (next: Mode) =>
    {
        setMode(next);
        setPending(null);
        setTargets(null);
        setMenu(null);
        // A GM tool like Reveal has no button in the Player view to put it away with.
        setPlayTool('open-doors');

        if (playing || next === 'edit' || !live?.live || live.activeScenarioId === active.id)
            return;

        if (playedMap)
            open(playedMap);
        else
            report(live.open(active.id));

    };

    // A plain click shows the Player view here. Ctrl, Shift or the middle button leave the link to
    // the browser, which opens it in a tab or window of its own, for the table screen.
    const showPlayerView = (event: MouseEvent) =>
    {
        if (event.ctrlKey || event.metaKey || event.shiftKey)
            return;

        event.preventDefault();
        switchMode('players');
    };

    // By id, so an upload that finishes after another map opened still lands on its own map.
    const updateScenario = (id: string, update: (scenario: Scenario) => Scenario, merge = false) =>
        history.commit(
            (current) => current.map((scenario) => (scenario.id === id ? update(scenario) : scenario)),
            merge,
        );

    const musicVolume = (scenario: Scenario) => (volumeDraft?.id === scenario.id ? volumeDraft.volume : (scenario.musicVolume ?? defaultVolume));

    // Moving the slider unmutes.
    const musicMuted = (scenario: Scenario) => scenario.musicMuted === true && volumeDraft?.id !== scenario.id;
    const muteMusic = (id: string, muted: boolean) => updateScenario(id, (scenario) => ({ ...scenario, musicMuted: muted || undefined }));

    const saveMusicVolume = () =>
    {
        if (!volumeDraft)
            return;

        updateScenario(volumeDraft.id, (scenario) => ({ ...scenario, musicVolume: volumeDraft.volume, musicMuted: undefined }));
        setVolumeDraft(null);
    };

    const changeScenario = (next: Scenario, merge = false) => updateScenario(next.id, () => next, merge);

    // The players go along, back where they stood on it before, see reset in useLocalTable.ts and
    // respawn in convex/play.ts.
    const open = (scenario: Scenario) =>
    {
        setActiveId(scenario.id);
        local.reset(scenario);
        setPending(null);
        setTargets(null);

        if (playing && live && live.live)
            report(live.open(scenario.id));

    };

    const add = (scenario: Scenario) =>
    {
        history.commit((current) => [...current, scenario]);
        open(scenario);
    };

    // The table opened again on the map it was on, whichever was open here.
    const showTable = () =>
    {
        const at = scenarios.find((scenario) => scenario.id === live?.activeScenarioId);

        if (at)
            open(at);

        setMode('gm');
    };

    // The copies are on the server already. Not counted as saved here, so an autosave that crossed
    // them without knowing them is put right by the next.
    const addMaps = (picks: MapPick[]) =>
        saveChanges()
            .then(() => store.addMaps?.(picks) ?? [])
            .then((added) =>
            {
                history.commit((current) => [...current, ...added]);
                open(added[0]);
                setAddingMaps(false);
                notify(added.length === 1 ? `Added ${added[0].name}.` : `Added ${added.length} maps.`, 'done');
            });

    const select = (id: string) =>
    {
        const scenario = scenarios.find((candidate) => candidate.id === id);

        if (scenario)
            open(scenario);

    };

    // Takes the place of the map at index: after it when dragged down, before it when dragged up.
    const move = (id: string, index: number) =>
        history.commit((current) =>
        {
            const rest = current.filter((scenario) => scenario.id !== id);

            rest.splice(index, 0, ...current.filter((scenario) => scenario.id === id));

            return rest;
        });

    const rename = (id: string, name: string) => updateScenario(id, (scenario) => ({ ...scenario, name }));

    const duplicate = (id: string) =>
    {
        const original = scenarios.find((scenario) => scenario.id === id);

        if (!original)
            return;

        add({ ...original, id: crypto.randomUUID(), name: `${original.name} copy` });
        notify(`Made ${original.name} copy.`, 'done');
    };

    const remove = (id: string) =>
    {
        const rest = scenarios.filter((scenario) => scenario.id !== id);

        if (rest.length === 0)
            return;

        history.commit(() => rest);

        if (id === active.id)
            open(rest[0]);

    };

    const uploadMap = async (picture: Blob) =>
    {
        const stored = await store.uploadMap(picture);
        const { src, bytes } = stored;

        if (bytes !== undefined)
            setPictureBytes((sizes) => new Map(sizes).set(src, bytes));

        return stored;
    };

    // The file's picture is stored first, so the scenario only keeps its address.
    const load = (file: File) =>
    {
        const imported = file.text()
            .then((text) => scenarioFromUvtt(text, crypto.randomUUID(), baseName(file)))
            .then(async (scenario) =>
            {
                if (!scenario.background)
                    return scenario;

                const picture = await fetch(pictureSrc(scenario.background)).then((response) => response.blob());
                const { src } = await uploadMap(picture);

                return { ...scenario, background: src };
            });

        track(`Importing ${file.name}`, imported)
            .then((scenario) =>
            {
                add(scenario);
                notify(`Imported ${scenario.name}, with ${scenario.walls.length} walls.`, 'done');
            })
            .catch(fail());
    };

    // A map from a plain picture, sized to it. The grid is lined up by hand with the G tool.
    const loadPicture = (file: File) =>
    {
        track('Uploading the map picture', uploadMap(file))
            .then(({ src, width, height }) =>
            {
                add({
                    ...blankScenario(baseName(file)),
                    width,
                    height,
                    background: src,
                    spawn: { x: width / 2, y: height / 2 },
                });
                notify('New map made. Line the grid up with the Grid tool (G).', 'done');
            })
            .catch(() => notify(pictureFailed));
    };

    // A picture behind the open map. The map takes the picture's size, and walls, props and the
    // spawn point keep their places; the spawn is pulled inside if the map got smaller.
    const setBackground = (file: File) =>
    {
        const { id } = active;

        track('Uploading the background', uploadMap(file))
            .then(({ src, width, height }) =>
            {
                updateScenario(id, (scenario) => ({
                    ...scenario,
                    background: src,
                    width,
                    height,
                    spawn: { x: Math.min(scenario.spawn.x, width), y: Math.min(scenario.spawn.y, height) },
                }));
                notify('Background set.', 'done');
            })
            .catch(() => notify(pictureFailed));
    };

    const removeBackground = () =>
    {
        updateScenario(active.id, (scenario) => ({ ...scenario, background: null }));
        notify('Background removed.', 'done');
    };

    // A dropped .dd2vtt imports, a dropped picture becomes a map.
    const dropped = (event: DragEvent) =>
    {
        event.preventDefault();

        const file = event.dataTransfer.files[0];

        if (file?.type.startsWith('image/'))
            loadPicture(file);
        else if (file)
            load(file);

    };

    // A picture dragged from the props library lands where it is let go, one cell big like a click.
    const dropProp = (pictureId: string, at: Point, free: boolean) =>
    {
        const picture = library.find((candidate) => candidate.id === pictureId);

        if (picture)
            changeScenario({ ...active, props: [...active.props, newProp(picture, active.grid, at, free)] });

    };

    // The walls and mist tools each draw in more than one way, picked in their panel.
    const editTool: ToolId = tool === 'walls' ? wallTools[wallKind] : tool === 'mist' && mistCircle ? 'mist-circle' : tool;

    // Without this the browser opens a dropped file itself instead of handing it to the page.
    const draggedOver = (event: DragEvent) => event.preventDefault();

    return (
        <main className={`ttrpg-editor ttrpg-editor--${mode}`} onDrop={dropped} onDragOver={draggedOver}>
            <MapCanvas
                scenario={active}
                // The Player view shows how hurt everyone looks, not the numbers.
                tokens={mode === 'players' ? shown.map((token) => (secretSaves ? withoutSaves(withoutNumbers(token)) : withoutNumbers(token))) : shown}
                mode={playing ? 'play' : 'edit'}
                tool={playing ? playTool : editTool}
                placing={playing ? null : placing}
                wallSnap={wallSnap}
                mist={mistLook}
                fogEpoch={fogEpoch}
                pending={pending}
                frozen={table.frozen}
                peek={mode === 'gm'}
                onTokenMove={moveToken}
                onMonstersErase={removeMonsters}
                onPathEnd={pathEnded}
                onCarry={setCarried}
                onPathCancel={() => setPending(null)}
                onScenarioChange={changeScenario}
                onStats={showStats ? setStats : undefined}
                onPresetDrop={playing ? undefined : (presetId, at, stack) => report(monsterControls.placeMonster(presetId, active.id, at, stack))}
                onTrayDrop={mode === 'players' ? undefined : fromTray}
                onPropDrop={playing ? undefined : dropProp}
                onToolCancel={putToolAway}
                shared={liveMap ? liveMap.fog : null}
                onExplored={liveMap ? (fog, forget) => report(liveMap.saveFog(fog, forget)) : undefined}
                ping={table.ping}
                onPing={(at) => report(table.sendPing(at))}
                onCall={(at) => report(table.sendPing(at, true))}
                gmColor={gmColor}
                follow={mode === 'players'}
                spell={table.spell}
                onCast={(drawn, element) => report(table.cast(drawn, element))}
                onHit={startTargetsOn}
                drafts={liveMap ? liveMap.drafts : undefined}
                onDraft={liveMap ? (id, points, feet) => report(liveMap.draw(id, points, feet)) : undefined}
                marks={liveMap ? liveMap.marks : undefined}
                // Only a preview for the table, so a failed send is not worth a message.
                onMark={liveMap ? (next) => void liveMap.mark(next).catch(() => undefined) : undefined}
                drawings={drawings}
                onDrawLine={drawLine}
                pen={{ ...pen, color: pen.color ?? gmColor }}
                onEraseDrawings={eraseDrawings}
                fogSettings={fogSettings}
                fogSource={liveMap ? 'live' : 'preview'}
                // Only the demo has no session, see credit in MapCanvas.tsx.
                credit={!live}
                hit={table.lastHit}
                decals={decals}
                blood={blood}
                system={system}
                turn={fight?.turn ?? null}
                targets={aimed}
                attacker={attacker?.id}
                onTarget={pickTarget}
                selection={mode === 'edit' && tool === 'pick' ? selected : null}
                onSelect={setSelected}
                onTokenMenu={menuOpens ? (id, at) => setMenu({ id, at }) : undefined}
                onPropMenu={propMenuOpens ? (id, at) => setPropMenu({ id, at }) : undefined}
                onNote={setNoteDraft}
                // Never in the Player view, which shows the table what the players see.
                overlay={
                    mode === 'players'
                        ? undefined
                        : (
                            <NotePins
                                // The editor shows every note; only the GM view can switch the layer off.
                                notes={mode === 'edit' || screen.notes ? (active.notes ?? []) : []}
                                read={notesRead}
                                onRead={live && live.live && mode === 'gm' ? (id) => report(live.readNote(id)) : undefined}
                                erasing={mode === 'edit' && tool === 'erase'}
                                draft={noteDraft}
                                onDraftDone={(done) => setNoteDraft((current) => (current === done ? null : current))}
                                onChange={(update) => updateScenario(active.id, (scenario) => ({ ...scenario, notes: update(scenario.notes ?? []) }))}
                            />
                        )
                }
            />

            {moment && <TitleMoment key={moment.kind + moment.map.id} moment={moment} onDone={endMoment} />}

            <div
                className={`ttrpg-panel ttrpg-modes${idle ? ' ttrpg-hidden' : ''}`}
                role="group"
                aria-label="Mode"
                // Its buttons only, not what happens inside a pop-out of theirs.
                onClickCapture={(event) => !(event.target as Element).closest('.ttrpg-popover') && putDockAway()}
            >
                {live && live.live && (
                    <span className="ttrpg-live" role="status" title="Players can join and move">
                        Live
                    </span>
                )}
                <button
                    type="button"
                    className="ttrpg-segment"
                    aria-pressed={mode === 'edit'}
                    title="Build the map"
                    onClick={() => switchMode('edit')}
                >
                    <FontAwesomeIcon icon={faPen} />
                    Edit
                </button>
                <button
                    type="button"
                    className="ttrpg-segment"
                    aria-pressed={mode === 'gm'}
                    title={live?.live ? 'Run the live map' : 'Run with test players'}
                    onClick={() => switchMode('gm')}
                >
                    <FontAwesomeIcon icon={faHatWizard} />
                    GM view
                </button>
                {/* A link for a saved session, so Ctrl+click opens it for the table screen. The
                    demo lives in this tab only, so it has nothing to open there. */}
                {live ? (
                    <a
                        href={`${live.joinPath}&table`}
                        className="ttrpg-segment"
                        aria-current={mode === 'players' ? 'true' : undefined}
                        title="Ctrl+click for its own window"
                        onClick={showPlayerView}
                    >
                        <FontAwesomeIcon icon={faTv} />
                        Player view
                    </a>
                ) : (
                    <button
                        type="button"
                        className="ttrpg-segment"
                        aria-pressed={mode === 'players'}
                        title="What the players will see"
                        onClick={() => switchMode('players')}
                    >
                        <FontAwesomeIcon icon={faTv} />
                        Player view
                    </button>
                )}
                {/* Before going live, the test players' numbers, to try how hurt tokens look. */}
                {!(live && live.live) && (
                    <Players
                        tokens={local.tokens}
                        onSetStats={local.setStats}
                        system={system}
                        onSetConditions={local.setConditions}
                        onSetAura={local.setAura}
                        onSetSize={local.setSize}
                        grid={active.grid}
                        onRest={local.rest}
                        onKick={(id) => report(local.kick(id))}
                        onAdd={testCount < maxPlayers ? local.addPlayer : undefined}
                        onSetDetails={local.setPlayer}
                        hidden={idle}
                    />
                )}
                {live && (
                    <LiveControls
                        live={live}
                        scenarioId={active.id}
                        grid={active.grid}
                        onSave={saveChanges}
                        onContinued={showTable}
                        hidden={idle}
                    />
                )}
                <Settings
                    settings={screen}
                    onChange={setScreen}
                    hidden={idle}
                    feedback={feedback}
                    table={
                        <>
                            <SettingGroup title="Rules">
                                <SettingRow label="Game system" icon={faDiceD20} hint="Its conditions and rules" stacked>
                                    <div className="ttrpg-settings__choices">
                                        {gameSystems.map((choice) => (
                                            <button
                                                key={choice.id}
                                                type="button"
                                                className="ttrpg-segment"
                                                aria-pressed={system === choice.id}
                                                onClick={() => setSystem(choice.id)}
                                            >
                                                {choice.name}
                                            </button>
                                        ))}
                                    </div>
                                </SettingRow>
                                <SwitchRow label="Warn who is up next" icon={faBell} hint="A heads-up for the next player" on={upNext} onChange={setUpNext} />
                                <SwitchRow label="Players see death saves" icon={faSkull} hint="Shown on every screen" on={!secretSaves} onChange={(shown) => setSecretSaves(!shown)} />
                            </SettingGroup>
                            <SettingGroup title="Blood">
                                <SwitchRow label="On the ground" icon={faDroplet} hint="Trails and pools" on={blood.ground} onChange={(ground) => setBlood({ ground })} />
                                <SwitchRow label="On tokens" icon={faHeartCrack} hint="Red on hurt tokens" on={blood.wounds} onChange={(wounds) => setBlood({ wounds })} />
                            </SettingGroup>
                            <SettingGroup title="Chat">
                                <SwitchRow label="Read players' whispers" icon={faUserSecret} hint="Between players, in your chat" on={!privateWhispers} onChange={(seen) => setPrivateWhispers(!seen)} />
                                <SettingRow label="GM colour" icon={faPalette} hint="Your chat, pings and lines" stacked>
                                    <RingPicker value={gmColor} onChange={setGmColor} label="GM colour" />
                                </SettingRow>
                            </SettingGroup>
                        </>
                    }
                />
            </div>

            <Toasts>
                {playing && table.frozen && (
                    <Toast kind="info" icon={faSnowflake}>
                        Movement paused by the GM
                    </Toast>
                )}
                {/* After the title that says so, see TitleMoment.tsx. */}
                {playing && fight && moment?.kind !== 'fight' && (
                    <Toast kind="info" icon={faDiceD20}>
                        {fightLine(fight, shown, mode === 'players')}
                    </Toast>
                )}
                {mode === 'gm' && stuck.length > 0 && (
                    <Toast kind="info" icon={faTriangleExclamation}>
                        {`${stuck.map((token) => token.name).join(', ')} ${stuck.length === 1 ? 'stands' : 'stand'} across a wall. Alt-drag them out.`}
                    </Toast>
                )}
                {mode === 'edit' && tool === 'spawn' && !active.noSpawn && !roomAt(active, active.spawn, 'large') && (
                    <Toast kind="info" icon={faTriangleExclamation}>
                        A Large token has no room around this spawn point.
                    </Toast>
                )}
                {busy && <Toast kind="busy">{busy}</Toast>}
            </Toasts>

            <MoveSheet
                move={playing ? pending : null}
                token={walker}
                onMove={confirmMove}
                onCancel={() => setPending(null)}
            />

            {/* In the place of the controls at the bottom, which make way while picking. */}
            {playing && targets && (
                <HitSheet
                    targets={shown.filter((token) => aimed?.includes(token.id))}
                    hurts={hurts}
                    attackers={attackers}
                    attacker={attacker?.id}
                    onAttacker={chooseAttacker}
                    choosing={choosing}
                    onChoose={() => setChoosing((on) => !on)}
                    area={area !== undefined}
                    onApply={dealHit}
                    onCancel={() => setTargets(null)}
                />
            )}

            {mode === 'edit' ? (
                <>
                    <ToolRail
                        tool={tool}
                        onTool={pickTool}
                        canUndo={history.canUndo}
                        canRedo={history.canRedo}
                        onUndo={history.undo}
                        onRedo={history.redo}
                    />
                    {tool === 'monsters' && (
                        <PresetLibrary
                            presets={monsterControls.presets}
                            system={system}
                            monsters={monstersHere}
                            onSave={monsterControls.savePreset}
                            onRemove={(preset) => monsterControls.removePreset(preset.id).then(() => notify(`Deleted ${preset.name}.`, 'done'))}
                        >
                            <MonsterList
                                controls={monsterControls}
                                monsters={monstersHere}
                                onRemove={eraseMonster}
                                statBlockClass="ttrpg-statblock-panel ttrpg-statblock-panel--beside"
                            />
                        </PresetLibrary>
                    )}
                    {tool === 'pick' && (
                        <SelectPanel
                            picked={shown.filter((token) => selected.includes(token.id)).length}
                            monsters={pickedMonsters.length}
                            onHide={hidePicked}
                            onTray={trayPicked}
                            onAll={() => setSelected(shown.map((token) => token.id))}
                            onClear={() => setSelected([])}
                        />
                    )}
                    {tool === 'props' && (
                        <PropLibrary
                            pictures={library}
                            placing={placing}
                            onPick={setPlacing}
                            onUpload={upload}
                            onRemove={removePicture}
                            otherBytes={otherBytes}
                        />
                    )}
                    {tool === 'walls' && (
                        <WallPanel kind={wallKind} onKind={setWallKind} snap={wallSnap} onSnap={setWallSnap} />
                    )}
                    {tool === 'notes' && (
                        <section className="ttrpg-panel ttrpg-properties ttrpg-settings" aria-label="Notes">
                            <h2>Notes</h2>
                            <ul className="ttrpg-keys" aria-label="Keys">
                                <li>Click the map to pin a note. Only you see them, never the players.</li>
                            </ul>
                        </section>
                    )}
                    {tool === 'mist' && <MistPanel circle={mistCircle} onCircle={setMistCircle} look={mistLook} onLook={setMistLook} />}
                    {tool === 'align' && (
                        <GridPanel
                            grid={active.grid}
                            onChange={(grid, merge) => changeScenario({ ...active, grid, spawn: regridSpawn({ ...active, grid }, active.spawn, active.grid) }, merge)}
                        />
                    )}
                    <ScenarioList
                        scenarios={scenarios}
                        activeId={active.id}
                        playersOn={live?.live ? live.activeScenarioId : null}
                        onPlayers={(id) => live && report(live.open(id))}
                        onSelect={select}
                        onMove={move}
                        onRename={rename}
                        onDuplicate={duplicate}
                        onDelete={remove}
                        onNew={() => add(blankScenario('New map'))}
                        onImport={load}
                        onPicture={loadPicture}
                        onAddMaps={mapSources && (() => setAddingMaps((open) => !open))}
                        addingMaps={addingMaps}
                        onBackground={setBackground}
                        onRemoveBackground={removeBackground}
                        onOutside={(colour) => updateScenario(active.id, (scenario) => ({ ...scenario, outside: colour }))}
                        onFogOff={(off) => updateScenario(active.id, (scenario) => ({ ...scenario, fogOff: off || undefined }))}
                        onNoSpawn={(none) => updateScenario(active.id, (scenario) => ({ ...scenario, noSpawn: none || undefined }))}
                        onWeather={(weather) => updateScenario(active.id, (scenario) => ({ ...scenario, weather }))}
                        onSky={(sky, merge) => updateScenario(active.id, (scenario) => ({ ...scenario, sky: sky || undefined }), merge)}
                        onIntensity={(weatherIntensity, merge) => updateScenario(active.id, (scenario) => ({ ...scenario, weatherIntensity }), merge)}
                        tracks={session.tracks}
                        onMusic={(music) => updateScenario(active.id, (scenario) => ({ ...scenario, music }))}
                        backgroundBytes={active.background ? pictureBytes.get(active.background) : undefined}
                    />
                    {addingMaps && mapSources?.(addMaps, () => setAddingMaps(false))}
                    {store.save && <SaveState unsaved={unsaved} failed={saveFailed} />}
                </>
            ) : (
                mode === 'gm' && !pending && !targets && (
                    <PlayDock
                        tool={playTool}
                        onTool={pickPlayTool}
                        pen={pen}
                        onPen={setPen}
                        frozen={table.frozen}
                        onFreeze={freeze}
                        scenarios={scenarios}
                        activeId={active.id}
                        onScenario={select}
                        hidden={idle}
                        onMonsters={() => togglePanel('monsters')}
                        monstersOpen={panel === 'monsters'}
                        onFog={() => togglePanel('fog')}
                        notesShown={screen.notes}
                        onNotesShown={showNotes}
                        fogOpen={panel === 'fog'}
                        onHit={startTargets}
                        onClearDecals={blood.ground && decals.length > 0 ? clearDecals : undefined}
                        onRest={rest}
                        onInitiative={() => togglePanel('initiative')}
                        initiativeOpen={panel === 'initiative'}
                        onNextTurn={fight?.begun ? () => setFight(nextTurn(fight, (id) => shown.some((token) => token.id === id))) : undefined}
                        onCheck={() => togglePanel('check')}
                        checkOpen={panel === 'check'}
                        onDice={() => togglePanel('dice')}
                        diceOpen={panel === 'dice'}
                        onChat={() => togglePanel('chat')}
                        chatOpen={panel === 'chat'}
                        chatUnread={chatUnread}
                        onMusic={() =>
                        {
                            setMusicOpened(true);
                            togglePanel('music');
                        }}
                        musicOpen={panel === 'music'}
                        onDrawer={putDockAway}
                    />
                )
            )}

            {/* The Player view has a phone's bar, without the Me tab, so it stays the map. */}
            {mode === 'players' && !pending && !targets && (
                <TabBar
                    tab={panel === 'dice' || panel === 'chat' ? panel : 'map'}
                    onTab={(next) => (next === 'dice' || next === 'chat' ? togglePanel(next) : setPanel(null))}
                    chatUnread={chatUnread}
                    hidden={idle}
                >
                    <RulerPicker
                        tool={playTool}
                        onMeasure={(next) => pickPlayTool(next ?? 'open-doors')}
                        start
                    />
                    <DrawPicker
                        tool={playTool}
                        onSketch={(next) => pickPlayTool(next ?? 'open-doors')}
                        pen={pen}
                        onPen={setPen}
                        colour={gmColor}
                        start
                    />
                    <HitButton onClick={startTargets} />
                </TabBar>
            )}

            {mode === 'gm' && !pending && !idle && panel === 'fog' && (
                <FogPanel
                    settings={fogSettings}
                    onChange={setFogDraft}
                    onCommit={() => saveFog(fogDraft)}
                    onReset={() => saveFog(defaultFogSettings)}
                    onResetFog={resetFog}
                    onClose={() => setPanel(null)}
                />
            )}

            {mode === 'gm' && !pending && !idle && panel === 'initiative' && (
                <InitiativePanel fight={fight} tokens={shown} system={system} presets={monsterControls.presets} rolls={rolls} onRoll={roll} onChange={setFight} tracks={session.tracks} onMusic={startFightMusic} hits={hitLog} onUndo={undoHit} onClose={() => setPanel(null)} />
            )}

            {/* In the Player view without the hidden rolls. */}
            {mode !== 'edit' && !pending && !idle && panel === 'dice' && (
                <DicePanel
                    rolls={mode === 'gm' ? rolls : rolls.filter((entry) => !entry.hidden)}
                    onRoll={roll}
                    system={system}
                    host={mode === 'gm'}
                    onClose={() => setPanel(null)}
                />
            )}

            {/* The Player view has only what is for everyone. */}
            {mode !== 'edit' && !pending && !idle && panel === 'chat' && (
                <ChatPanel
                    messages={mode === 'gm' ? chat : chat.filter((message) => !message.to && !message.toGm)}
                    onSend={sendChat}
                    host={mode === 'gm'}
                    onDelete={mode === 'gm' ? deleteChat : undefined}
                    players={mode === 'gm' ? chatPlayers : []}
                    loot={<LootList loot={chatting.loot} host={mode === 'gm'} players={chatPlayers} onChange={(change) => chatting.changeLoot(change)} />}
                    onClose={() => setPanel(null)}
                />
            )}

            {mode === 'gm' && !pending && !idle && panel === 'check' && (
                <CheckPanel check={check} players={standing.filter((token) => token.kind === 'player' && !token.summonOf)} onSend={setCheck} onClose={() => setPanel(null)} />
            )}

            {musicOpened && (
                <MusicPanel
                    controls={session}
                    map={playedMap ?? null}
                    mapVolume={playedMap ? musicVolume(playedMap) : defaultVolume}
                    onMapVolume={(volume) => playedMap && setVolumeDraft({ id: playedMap.id, volume })}
                    onMapVolumeDone={saveMusicVolume}
                    mapMuted={playedMap ? musicMuted(playedMap) : false}
                    onMapMuted={(muted) => playedMap && muteMusic(playedMap.id, muted)}
                    fightTrack={fighting ? fightTrack : null}
                    shown={mode === 'gm' && !pending && !idle && panel === 'music'}
                    onClose={() => setPanel(null)}
                />
            )}

            {mode === 'gm' && !pending && !idle && panel === 'monsters' && (
                <Monsters
                    controls={monsterControls}
                    monsters={monstersHere}
                    onClose={() => setPanel(null)}
                    onRemove={eraseMonster}
                />
            )}

            {/* In Edit with the tools that move monsters, so one can be dragged onto it even while it is
                empty. In the GM view while it holds any, to drag one in mid-fight, still hidden, or
                while a monster is dragged, to put it there. Not hidden when idle like the dock: a
                drag from it moves no mouse, and would lose its tile. */}
            {((mode === 'edit' && (tool === 'monsters' || tool === 'select' || tool === 'pick')) || (mode === 'gm' && !active.noSpawn && (tray.length > 0 || carryingMonster))) && (
                <Tray
                    monsters={tray}
                    onPresetDrop={tool === 'monsters' ? (presetId) => report(monsterControls.placeMonster(presetId, active.id, null)) : undefined}
                    onMenu={(id, at) => setMenu({ id, at })}
                    carrying={carryingMonster}
                />
            )}

            {!pending && !targets && <FullscreenCorner hidden={idle} />}

            {menuToken && (
                <TokenMenu
                    // Keyed, so the last one leaves as the next comes in beside another token.
                    key={menuToken.id}
                    token={menuToken}
                    at={menuAt}
                    grid={active.grid}
                    system={system}
                    onSetStats={(stats) => menuControls.setStats(menuToken.id, stats)}
                    onSetConditions={(conditions) => menuControls.setConditions(menuToken.id, conditions)}
                    onSetAura={(feet) => menuControls.setAura(menuToken.id, feet)}
                    onSetSize={(size) => menuControls.setSize(menuToken.id, size)}
                    onHit={
                        playing && !menuOnTray
                            ? () =>
                            {
                                startTargetsOn([menuToken.id]);
                                setMenu(null);
                            }
                            : undefined
                    }
                    onHide={menuMonster && !menuOnTray ? () => report(monsterControls.hide(menuToken.id, !menuToken.hidden)) : undefined}
                    onTray={
                        menuMonster && !menuOnTray && !playing
                            ? () =>
                            {
                                setMenu(null);
                                report(monsterControls.stage(menuToken.id, null, true));
                            }
                            : undefined
                    }
                    onSetDetails={menuMonster ? (details) => monsterControls.setMonster(menuToken.id, details) : liveMap ? undefined : (details) => local.setPlayer(menuToken.id, details)}
                    detailsAtZero={menuMonster}
                    onStatBlock={menuPreset ? () => setReading(reading === menuPreset.id ? null : menuPreset.id) : undefined}
                    statBlockOpen={Boolean(menuPreset) && reading === menuPreset?.id}
                    onRemove={menuRemove}
                    onClose={() => setMenu(null)}
                />
            )}

            {menuProp && propMenu && (
                <PropMenu
                    prop={menuProp}
                    name={library.find((picture) => picture.src === menuProp.src)?.name ?? 'Prop'}
                    at={propMenu.at}
                    onChange={(next) => changeScenario({ ...active, props: active.props.map((prop) => (prop.id === next.id ? next : prop)) })}
                    onRemove={() =>
                    {
                        setPropMenu(null);
                        changeScenario({ ...active, props: active.props.filter((prop) => prop.id !== menuProp.id) });
                    }}
                    onClose={() => setPropMenu(null)}
                />
            )}

            {mode !== 'players' && readPreset && (
                <Popover title="Stat block" className={`ttrpg-statblock-panel${statBlockBeside}`} onClose={() => setReading(null)}>
                    <div className="ttrpg-popover__body">
                        <StatBlock markdown={readPreset.markdown} />
                    </div>
                </Popover>
            )}

            {showStats && stats && (
                <p className="ttrpg-panel ttrpg-stats" aria-hidden="true">
                    {`${stats.fps} fps · ${stats.frameMs.toFixed(1)} ms · worst ${stats.worstMs.toFixed(1)} ms`}
                </p>
            )}
        </main>
    );
}
