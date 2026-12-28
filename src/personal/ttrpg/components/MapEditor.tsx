import { faDiceD20, faSnowflake, faTriangleExclamation } from '@fortawesome/free-solid-svg-icons';
import { useEffect, useEffectEvent, useRef, useState, type DragEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';

import type { ChatSend, DiceAsk, DoorChange, FogSettings, HitKind, Initiative, Live, MapPick, Mark, PictureBytes, Pen, Point, PropPicture, Scenario, SpellElement, Store, Token } from '../types';

import { isConcealed } from '../content/conditions';
import { maxPlayers } from '../content/limits';
import { blankScenario } from '../content/scenarios';
import { turnDoors } from '../map/doors';
import { penWidths } from '../map/drawings';
import { defaultFogSettings, mistColors, type MistLook } from '../map/fog';
import { mayHurt, othersNumbers, withoutSaves } from '../map/health';
import { nextTurn } from '../map/initiative';
import { newProp } from '../map/props';
import { landingAt } from '../map/size';
import { sameCells } from '../map/grid';
import { regridSpawn, regridSpots, roomAt, stuckAt } from '../map/spawn';
import { sheetFor, type Sheet, type ToolId } from '../map/tools';
import type { FrameStats, PendingMove } from '../map/view';
import { confirmAction, kickPlayer } from '../services/confirm';
import { fail, notify } from '../services/notify';

import { carrying } from './carry';
import { Toast, Toasts } from './Feedback';
import { FogPanel } from './FogPanel';
import { FullscreenCorner } from './FullscreenCorner';
import { gmAttacker, HitSheet } from './HitSheet';
import { GridPanel } from './GridPanel';
import { CheckPanel } from './CheckPanel';
import { ChatPanel } from './ChatPanel';
import { DicePanel } from './DicePanel';
import { InitiativePanel } from './InitiativePanel';
import { LiveControls, Players } from './LiveControls';
import { LootList } from './LootList';
import { MapCanvas } from './MapCanvas';
import { ModeSwitch, type Mode } from './ModeSwitch';
import { MonsterList, Monsters } from './Monsters';
import { MoveSheet } from './MoveSheet';
import { MusicPanel } from './MusicPanel';
import { PlayDock, type PlayTool } from './PlayDock';
import { Popover } from './Popover';
import { PresetLibrary } from './PresetLibrary';
import { PropLibrary } from './PropLibrary';
import { SaveState } from './SaveState';
import { ScenarioList } from './ScenarioList';
import { Settings } from './Settings';
import { StatBlock } from './StatBlock';
import { TabBar } from './TabBar';
import { SelectPanel } from './SelectPanel';
import { TableRules } from './TableRules';
import { TitleMoment } from './TitleMoment';
import { DoorMenu, PropMenu, TokenMenu } from './TokenMenu';
import { Tray, TrayButton } from './Tray';
import { ToolRail } from './ToolRail';
import { useHistory } from './useHistory';
import { useLocalTable } from './useLocalTable';
import { useMoment } from './useMoment';
import { useSaving } from './useSaving';
import { ShapeBar } from './ShapeBar';
import { usePhone, useTouchScreen } from './useKeys';
import { useTableMusic } from './useTableMusic';
import { useTargets } from './useTargets';
import { useTouchDrag } from './useTouchDrag';
import { useUnread } from './useUnread';
import { useUploads } from './useUploads';
import { useScreenSettings } from './useScreenSettings';
import { useIdle, useWakeLock } from './useScreen';
import { WallPanel, type WallKind } from './WallPanel';
import { MistPanel } from './MistPanel';
import { NotePins } from './NotePins';

/** The map tool behind each kind of the walls tool, see WallPanel. */
const wallTools: Record<WallKind, ToolId> = { wall: 'walls', ring: 'rings', door: 'doors', window: 'windows' };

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

interface MapEditorProps
{
    /** The scenarios it opens with. Empty starts with one blank map. */
    initial: Scenario[];
    /** The last of live's doors that initial already holds, see DoorChange. */
    doorsKnown?: number;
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
export function MapEditor({ initial, doorsKnown = 0, library: initialLibrary, otherBytes = 0, backgrounds = [], store, debug, live, mapSources, feedback }: MapEditorProps)
{
    const history = useHistory(() => (initial.length > 0 ? initial : [blankScenario('Map 1')]));
    const scenarios = history.present;

    // By id, so an upload that finishes after another map opened still lands on its own map.
    const updateScenario = (id: string, update: (scenario: Scenario) => Scenario, merge = false) =>
        history.commit(
            (current) => current.map((scenario) => (scenario.id === id ? update(scenario) : scenario)),
            merge,
        );

    // A game opens on the map its table is on, and an open table in the GM view.
    const [activeId, setActiveId] = useState((live?.played && live.activeScenarioId) || scenarios[0].id);
    const [mode, setMode] = useState<Mode>(live?.live ? 'gm' : 'edit');
    const [addingMaps, setAddingMaps] = useState(false);
    const [tool, setTool] = useState<ToolId>('select');
    const [openSheet, setSheet] = useState<Sheet | null>(null);
    const phone = usePhone();
    const touch = useTouchScreen();
    // The token being dragged or walked on the map, so the tray shows and lights up for a monster.
    const [carried, setCarried] = useState<string | null>(null);
    // A tile is being dragged from a panel, see carry.ts.
    const [lifted, setLifted] = useState(false);
    // The corners of a wall chain, a mist or a Reveal half drawn, see onDrawing in map/view.ts.
    const [corners, setCorners] = useState(0);
    // The Grid tool lines up on the map itself, see lineUpTool in map/tools.ts.
    const [lining, setLining] = useState(false);
    // A finger's Alt in play and its Shift, see setHeld in map/view.ts.
    const [playSnap, setPlaySnap] = useState(true);
    const [straight, setStraight] = useState(false);
    // On a phone the panels make way for the map while something is dragged or drawn.
    const clear = phone && (lifted || carried !== null || ((corners > 0 || lining) && mode === 'edit'));
    const sheet = phone && !clear ? sheetFor(openSheet, tool) : null;
    const [fogEpoch, setFogEpoch] = useState(0);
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
    const [panel, setPanel] = useState<'monsters' | 'fog' | 'initiative' | 'check' | 'music' | 'dice' | 'chat' | 'tray' | null>(null);
    const [pen, setPen] = useState<Pen>({ width: penWidths.start });
    const picking = useTargets();
    const { targets } = picking;
    // Whether the next token tapped while picking becomes the attacker, see HitSheet.
    const [choosing, setChoosing] = useState(false);
    // The token right-clicked in the GM view, with where, and the preset whose stat block it opened.
    const [menu, setMenu] = useState<{ id: string; at: Point } | null>(null);
    // The prop right-clicked in Edit's Props tool or the GM view, with where, see PropMenu.
    const [propMenu, setPropMenu] = useState<{ id: string; at: Point } | null>(null);
    // The door or window right-clicked in Edit's walls tool or the GM view, with where, see DoorMenu.
    const [doorMenu, setDoorMenu] = useState<{ id: string; at: Point } | null>(null);
    const [reading, setReading] = useState<string | null>(null);
    // The tokens picked with the Select tool in Edit, see SelectPanel.
    const [selected, setSelected] = useState<string[]>([]);
    const [fogDraft, setFogDraft] = useState<FogSettings | null>(null);
    const [stats, setStats] = useState<FrameStats | null>(null);
    const [screen, setScreen] = useScreenSettings();
    const playing = mode !== 'edit';
    // The screen stays on, and the controls step aside once the mouse rests as long as this
    // screen's settings say, unless a move is waiting on its sheet. Not in the GM view on a phone,
    // which is no table screen, and where the first tap would only bring the bar back.
    const idle = useIdle(screen.hideAfter, playing && !(phone && mode === 'gm') && !pending && !lifted && carried === null && screen.hideAfter > 0);
    const showStats = debug || screen.frameRate;
    // The last door turned at the table that this map holds, told with each save.
    const doorsHeard = useRef(doorsKnown);
    const saving = useSaving(store, history, initial, doorsHeard);

    useWakeLock(playing);
    useTouchDrag();

    // Doors opened or closed by players or on the table screen. The server has them already, but the
    // next save from here would undo them. Kept like a click here, undo and autosave alike.
    const doors = live?.doors;
    const doorsFromTable = useEffectEvent((news: DoorChange[]) =>
    {
        const turned = (scenario: Scenario) => turnDoors(scenario, news);

        if (scenarios.some((scenario) => turned(scenario) !== scenario))
            history.commit((current) => current.map(turned));

    });

    useEffect(() =>
    {
        const news = doors?.filter((door) => door.number > doorsHeard.current) ?? [];

        if (news.length === 0)
            return;

        doorsHeard.current = news[news.length - 1].number;
        doorsFromTable(news);
    }, [doors]);

    // Another tool puts the picked picture down, so coming back to Props starts with editing.
    const pickTool = (next: ToolId) =>
    {
        setTool(next);
        setLining(false);
        setSheet('tool');
        setPlacing(null);
        setMenu(null);
        setSelected([]);
    };

    // Undo can take away the open scenario, then the first one shows.
    const active = scenarios.find((scenario) => scenario.id === activeId) ?? scenarios[0];
    // The map being played shows the players' tokens, live. Any other map has only its monsters
    // then, and a session that is not live previews play mode with the test players.
    const liveMap = live && live.live && live.activeScenarioId === active.id ? live : null;
    // A saved session's monsters stand on their map whether it is played or not, beside the test
    // players, see placeMonster in convex/play.ts. The demo's are in this tab with the players.
    // The ones on the map's tray are off it, see Tray.tsx; the live map's tokens never hold them.
    const sessionMonsters = live ? live.monsters.filter((monster) => monster.scenarioId === active.id) : [];
    const savedGrid = saving.saved.find((scenario) => scenario.id === active.id)?.grid;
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

    // The map and the fight the table is at, whichever map is open in Edit. Off a live session, the
    // one tried out in play mode.
    const fightAtTable = (live?.live ? live : local).initiative;

    const music = useTableMusic(playedMap, session.tracks, fightAtTable !== null, updateScenario);
    const tableMap = playing ? active : playedMap;
    // None while a game's table is closed, so Continue does not play the fight it was left in.
    const momentMap = live?.played && !live.live ? null : tableMap;
    const { moment, endMoment } = useMoment(momentMap ?? null, fightAtTable !== null && !fightAtTable.begun);

    const report = (promise: Promise<void>) => void promise.catch(fail());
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
        // On a phone its button takes one too, see TrayButton.
        const onto = [...document.querySelectorAll('.ttrpg-tray:not(.ttrpg-leaving), .ttrpg-tray__button')].some((element) =>
        {
            const box = element.getBoundingClientRect();

            return at && at.x >= box.left && at.x <= box.right && at.y >= box.top && at.y <= box.bottom;
        });

        if (!onto || !monstersHere.some((monster) => monster.id === id))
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

    const carryingMonster = carried !== null && monstersHere.some((monster) => monster.id === carried);

    // Dragged freely, or walked along a path: to the server for the live map's tokens and a saved
    // session's monsters on any map, here for the test players and the demo.
    const moveToken = (id: string, to: Point, path?: Point[]) =>
    {
        const mover = liveMap ?? (live && monstersHere.some((monster) => monster.id === id) ? live : local);

        if (!path && ontoTray(id))
            return true;

        report(mover.move(id, to, path));

        return false;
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
    const { settings } = session;
    const { blood, doorIcons, gmColor, system } = settings;
    // Read only means seen at the table: opened in the GM view of a live session, see readNote in convex/play.ts.
    const notesRead = live && live.live ? live.notesRead : [];
    const showNotes = (shown: boolean) => setScreen((current) => ({ ...current, notes: shown }));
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
    const clearDecals = () => report(table.clearDecals());
    const rest = () => void confirmAction('Rest? Every player gets full HP and loses temp HP and conditions.', 'Rest').then((yes) => yes && report(table.rest()));

    // The Player view hurts like a player without a token of their own, see mayHurt in map/health.ts.
    const hurts = (token: Token) => mode !== 'players' || mayHurt(fight !== null, null, token);

    // The GM hits as a token picked in HitSheet, else the one whose turn it is, else as the GM.
    // The Player view hits as the table does, without one.
    const attackers = mode === 'gm' ? shown.filter((token) => token.tray !== true) : [];
    // A pick only counts while its sheet is open.
    const from = targets && picking.chosen;
    const attacker = from === gmAttacker ? undefined : (attackers.find((token) => token.id === from) ?? attackers.find((token) => token.id === fight?.turn));
    // Never the attacker as well, such as the token whose turn it is targeted from its menu.
    const aimed = targets && targets.filter((id) => id !== attacker?.id);

    const chooseAttacker = (id: string) =>
    {
        picking.choose(id);
        picking.drop(id);
        setChoosing(false);
    };

    const dealHit = (kind: HitKind, amount: number, halved: string[], element?: SpellElement) =>
    {
        const ids = shown.filter((token) => aimed?.includes(token.id) && (kind === 'heal' || hurts(token))).map((token) => token.id);

        return table.hit(ids, kind, amount, halved, attacker?.id, picking.spellOf(element)).then(picking.stop);
    };

    // Taps pick targets, never the attacker. After HitSheet's crosshairs, a tap picks the attacker.
    const pickTarget = (id: string) =>
    {
        if (choosing && attackers.some((token) => token.id === id))
            chooseAttacker(id);
        else if (id !== attacker?.id)
            picking.toggle(id);

    };

    // The Hit / Heal sheet opens over the dock like a panel, so it puts the open one away.
    const startTargets = (ids: string[], from?: Mark) =>
    {
        setPlayTool('open-doors');
        setPanel(null);
        setChoosing(false);
        picking.start(ids, from);
    };

    // A right click with nothing half done: stop picking targets or placing a picture, or go back
    // to no tool.
    const putToolAway = () =>
    {
        if (targets)
            picking.stop();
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
    // Not while drawing walls, where a right click ends the chain.
    const doorMenuOpens = mode === 'gm' || (mode === 'edit' && (tool === 'select' || (tool === 'walls' && (wallKind === 'door' || wallKind === 'window'))));
    const menuDoor = doorMenu && doorMenuOpens ? active.walls.find((wall) => wall.id === doorMenu.id && wall.door) : undefined;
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
    const togglePanel = (next: 'monsters' | 'fog' | 'initiative' | 'check' | 'music' | 'dice' | 'chat' | 'tray') =>
    {
        if (panel !== next)
        {
            setPlayTool('open-doors');
            picking.stop();
        }

        setPanel((open) => (open === next ? null : next));
    };

    // A drawer or a pop-out from the top bar, like Players or the gear, opens over where the dock's
    // own sit, so they go.
    const putDockAway = () =>
    {
        setPanel(null);
        setPlayTool('open-doors');
        picking.stop();
    };

    const pickPlayTool = (next: PlayTool) =>
    {
        setPlayTool(next);

        if (next === 'open-doors')
            return;

        setPanel(null);
        picking.stop();
    };

    const fogSettings = fogDraft ?? settings.fogLook ?? defaultFogSettings;

    // Saved for the session, and the draft dropped once the saved look has come back.
    const saveFog = (look: FogSettings | null) =>
    {
        if (!look)
            return;

        report(session.setSettings({ fogLook: look }).finally(() => setFogDraft(null)));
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
        setLining(false);
        setPending(null);
        picking.stop();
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

    const changeScenario = (next: Scenario, merge = false) => updateScenario(next.id, () => next, merge);

    // The players go along, back where they stood on it before, see reset in useLocalTable.ts and
    // respawn in convex/play.ts.
    const open = (scenario: Scenario) =>
    {
        setActiveId(scenario.id);
        local.reset(scenario);
        setPending(null);
        picking.stop();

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
        saving.save()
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

    const uploads = useUploads({ store, library: initialLibrary, backgrounds, history, updateScenario, onAdd: add, setPlacing });
    const { busy, library } = uploads;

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
            uploads.loadPicture(file);
        else if (file)
            uploads.load(file);

    };

    // A picture dragged from the props library lands where it is let go, one cell big like a click.
    const dropProp = (pictureId: string, at: Point, free: boolean) =>
    {
        const picture = library.find((candidate) => candidate.id === pictureId);

        if (picture)
            changeScenario({ ...active, props: [...active.props, newProp(picture, active.grid, at, free)] });

    };

    // The walls and mist tools each draw in more than one way, picked in their panel.
    const editTool: ToolId = tool === 'walls' ? wallTools[wallKind] : tool === 'mist' && mistCircle ? 'mist-circle' : lining ? 'line-up' : tool;
    const mapTool = playing ? playTool : editTool;
    const fingerDraws = (phone || touch) && corners > 0;
    // A wall runs from grid point to grid point, so only these are kept straight.
    const straightens = mapTool === 'mist' || mapTool === 'reveal' || mapTool === 'hide';

    // On a phone a press on the map clears the sheet off it. Select's stays, as its buttons act on what
    // is picked there, and so does the tray, as a monster is dragged from the map onto it. Walls' and
    // Mist's come back once what is drawn is done, see clear.
    const pressed = (event: ReactPointerEvent) =>
    {
        if (event.target instanceof HTMLCanvasElement && (sheet === 'map' || (sheet === 'tool' && !['pick', 'walls', 'mist'].includes(tool))))
            setSheet(null);

        if (event.target instanceof HTMLCanvasElement && phone && mode === 'gm')
        {
            setPanel(panel === 'tray' ? panel : null);
            setReading(null);
        }
    };

    // Without this the browser opens a dropped file itself instead of handing it to the page.
    const draggedOver = (event: DragEvent) => event.preventDefault();

    // A monster is dragged that can go onto the tray, from the map or, in Edit, a preset.
    const trayReady = carryingMonster || (lifted && mode === 'edit' && tool === 'monsters' && openSheet !== 'tray');
    // In Edit with the tools that move monsters.
    const movesMonsters = tool === 'monsters' || tool === 'select' || tool === 'pick';
    const hasTray = mode === 'edit' || (mode === 'gm' && !active.noSpawn);
    // On a phone its button opens it, and it stays while one is dragged off it. Elsewhere it is always
    // there in Edit, and in the GM view while it holds any or one can go onto it.
    const trayOpen = mode === 'edit' ? openSheet === 'tray' : panel === 'tray' && !idle && !pending && !targets;
    const trayShown = hasTray && (phone ? trayOpen : mode === 'edit' ? movesMonsters : tray.length > 0 || trayReady);
    const dropOnTray = mode === 'edit' && tool === 'monsters' ? (presetId: string) => report(monsterControls.placeMonster(presetId, active.id, null)) : undefined;

    const toggleTray = () =>
    {
        if (mode !== 'edit')
        {
            togglePanel('tray');

            return;
        }

        if (!movesMonsters)
            pickTool('monsters');

        setSheet(openSheet === 'tray' ? null : 'tray');
    };

    const trayButton = phone && hasTray && (
        <TrayButton
            count={tray.length}
            open={trayOpen}
            onClick={toggleTray}
            ready={trayReady}
            onPresetDrop={dropOnTray}
            carrying={carryingMonster}
        />
    );

    return (
        <main
            className={`ttrpg-editor ttrpg-editor--${mode}${sheet ? ` ttrpg-editor--sheet-${sheet}` : ''}${clear ? ' ttrpg-editor--clear' : ''}`}
            onPointerDownCapture={pressed}
            onDrop={dropped}
            onDragOver={draggedOver}
            onDragStart={() => setLifted(carrying() !== null)}
            onDragEnd={() => setLifted(false)}
        >
            <MapCanvas
                scenario={active}
                // The Player view shows the numbers players get of each other, as the server sends them.
                tokens={mode === 'players' ? shown.map((token) => othersNumbers(settings.secretSaves ? withoutSaves(token) : token, settings.sharedHealth)) : shown}
                mode={playing ? 'play' : 'edit'}
                tool={mapTool}
                placing={playing ? null : placing}
                wallSnap={wallSnap}
                mist={mistLook}
                free={playing && playTool !== 'open-doors' && !playSnap}
                straight={straight && straightens}
                fogEpoch={fogEpoch}
                pending={pending}
                frozen={table.frozen}
                peek={mode === 'gm'}
                onTokenMove={moveToken}
                onMonstersErase={removeMonsters}
                onPathEnd={pathEnded}
                onCarry={setCarried}
                onDrawing={setCorners}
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
                onHit={startTargets}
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
                doorGlow={doorIcons}
                system={system}
                turn={fight?.turn ?? null}
                targets={aimed}
                attacker={attacker?.id}
                onTarget={pickTarget}
                selection={mode === 'edit' && tool === 'pick' ? selected : null}
                onSelect={setSelected}
                onTokenMenu={menuOpens ? (id, at) => setMenu({ id, at }) : undefined}
                onPropMenu={propMenuOpens ? (id, at) => setPropMenu({ id, at }) : undefined}
                onDoorMenu={doorMenuOpens ? (id, at) => setDoorMenu({ id, at }) : undefined}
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
                <ModeSwitch mode={mode} onMode={switchMode} live={live} />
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
                        onSave={saving.save}
                        onContinued={showTable}
                        hidden={idle}
                    />
                )}
                <Settings
                    settings={screen}
                    onChange={setScreen}
                    hidden={idle}
                    fullscreen={phone}
                    feedback={feedback}
                    table={<TableRules settings={settings} onChange={(change) => report(session.setSettings(change))} />}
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
                        {`${stuck.map((token) => token.name).join(', ')} ${stuck.length === 1 ? 'stands' : 'stand'} across a wall. ${touch ? 'Long press, then drag' : 'Alt-drag'} them out.`}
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
                    area={picking.area !== undefined}
                    onApply={dealHit}
                    onCancel={picking.stop}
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
                        sheet={sheet}
                        onSheet={(next) =>
                        {
                            setLining(false);
                            setSheet(next);
                        }}
                        tray={trayButton}
                    />
                    {tool === 'monsters' && (
                        <PresetLibrary
                            presets={monsterControls.presets}
                            system={system}
                            monsters={monstersHere}
                            phone={phone}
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
                            onUpload={uploads.upload}
                            onRemove={uploads.removePicture}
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
                                <li>{touch ? 'Tap' : 'Click'} the map to pin a note. Only you see them, never the players.</li>
                            </ul>
                        </section>
                    )}
                    {tool === 'mist' && <MistPanel circle={mistCircle} onCircle={setMistCircle} look={mistLook} onLook={setMistLook} snap={wallSnap} onSnap={setWallSnap} />}
                    {tool === 'align' && (
                        <GridPanel
                            grid={active.grid}
                            onLineUp={phone || touch ? () => setLining(true) : undefined}
                            onChange={(grid, merge) => changeScenario({ ...active, grid, spawn: regridSpawn({ ...active, grid }, active.spawn, active.grid) }, merge)}
                        />
                    )}
                    <ScenarioList
                        sheet={phone}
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
                        onImport={uploads.load}
                        onPicture={uploads.loadPicture}
                        onAddMaps={mapSources && (() => setAddingMaps((open) => !open))}
                        addingMaps={addingMaps}
                        onBackground={(file) => uploads.setBackground(active.id, file)}
                        onRemoveBackground={removeBackground}
                        onOutside={(colour) => updateScenario(active.id, (scenario) => ({ ...scenario, outside: colour }))}
                        onFogOff={(off) => updateScenario(active.id, (scenario) => ({ ...scenario, fogOff: off || undefined }))}
                        onNoSpawn={(none) => updateScenario(active.id, (scenario) => ({ ...scenario, noSpawn: none || undefined }))}
                        onWeather={(weather) => updateScenario(active.id, (scenario) => ({ ...scenario, weather }))}
                        onSky={(sky, merge) => updateScenario(active.id, (scenario) => ({ ...scenario, sky: sky || undefined }), merge)}
                        onIntensity={(weatherIntensity, merge) => updateScenario(active.id, (scenario) => ({ ...scenario, weatherIntensity }), merge)}
                        tracks={session.tracks}
                        onMusic={(music) => updateScenario(active.id, (scenario) => ({ ...scenario, music }))}
                        backgroundBytes={active.background ? uploads.pictureBytes.get(active.background) : undefined}
                    />
                    {addingMaps && mapSources?.(addMaps, () => setAddingMaps(false))}
                    {store.save && <SaveState unsaved={saving.unsaved} failed={saving.failed} />}
                </>
            ) : (
                mode === 'gm' && !pending && !targets && (
                    <PlayDock
                        tool={playTool}
                        onTool={pickPlayTool}
                        pen={pen}
                        onPen={setPen}
                        snap={playSnap}
                        onSnap={setPlaySnap}
                        frozen={table.frozen}
                        onFreeze={freeze}
                        scenarios={scenarios}
                        activeId={active.id}
                        onScenario={select}
                        hidden={idle || fingerDraws}
                        onMonsters={() => togglePanel('monsters')}
                        monstersOpen={panel === 'monsters'}
                        tray={trayButton}
                        onFog={() => togglePanel('fog')}
                        notesShown={screen.notes}
                        onNotesShown={showNotes}
                        fogOpen={panel === 'fog'}
                        onHit={() => startTargets([])}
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
                            music.open();
                            togglePanel('music');
                        }}
                        musicOpen={panel === 'music'}
                        onDrawer={putDockAway}
                    />
                )
            )}

            {fingerDraws && (mapTool === 'walls' || straightens) && (
                <ShapeBar hint="Tap the next corner" ready={mapTool === 'walls' || corners > 2} straight={straightens ? straight : undefined} onStraight={setStraight} />
            )}
            {/* Its middle was held and pinned, see circleTool in map/tools.ts. */}
            {fingerDraws && corners === 2 && (mapTool === 'rings' || mapTool === 'mist-circle') && <ShapeBar hint="Drag out to the edge" />}
            {mapTool === 'line-up' && (
                <ShapeBar
                    hint={corners === 2 ? 'Drag another corner to size it' : 'Drag a grid corner into place'}
                    ready
                    // The first Done goes to the tool, on to sizing, see lineUpTool in map/tools.ts.
                    onDone={corners === 2 ? () => setLining(false) : undefined}
                    onCancel={null}
                />
            )}

            {/* The Player view has a phone's bar, without the Me tab, so it stays the map. */}
            {mode === 'players' && !pending && !targets && (
                <TabBar
                    tab={panel === 'dice' || panel === 'chat' ? panel : 'map'}
                    onTab={(next) => (next === 'dice' || next === 'chat' ? togglePanel(next) : setPanel(null))}
                    chatUnread={chatUnread}
                    hidden={idle}
                    tool={playTool}
                    onTool={(next) => pickPlayTool(next ?? 'open-doors')}
                    pen={pen}
                    onPen={setPen}
                    snap={playSnap}
                    onSnap={setPlaySnap}
                    colour={gmColor}
                    onHit={() => startTargets([])}
                />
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
                <InitiativePanel fight={fight} tokens={shown} system={system} presets={monsterControls.presets} rolls={rolls} onRoll={roll} onChange={setFight} tracks={session.tracks} onMusic={music.startFight} hits={hitLog} onUndo={undoHit} onClose={() => setPanel(null)} />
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
                    messages={mode === 'gm' ? (chat ?? []) : (chat ?? []).filter((message) => !message.to && !message.toGm)}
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

            {music.opened && (
                <MusicPanel
                    controls={session}
                    map={playedMap ?? null}
                    mapVolume={music.volume}
                    onMapVolume={music.setVolume}
                    onMapVolumeDone={music.saveVolume}
                    mapMuted={music.muted}
                    onMapMuted={music.setMuted}
                    fightTrack={music.fightTrack}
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

            {/* On a laptop not hidden when idle like the dock: a drag from it moves no mouse, and would lose its tile. */}
            {trayShown && (
                <Tray
                    slim={phone}
                    monsters={tray}
                    onPresetDrop={dropOnTray}
                    onMenu={(id, at) => setMenu({ id, at })}
                    carrying={carryingMonster}
                />
            )}

            {!phone && !pending && !targets && <FullscreenCorner hidden={idle} />}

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
                                startTargets([menuToken.id]);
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
                    onStatBlock={
                        menuPreset
                            ? () =>
                            {
                                setReading(reading === menuPreset.id ? null : menuPreset.id);

                                // There it opens where the menu is.
                                if (phone)
                                    setMenu(null);

                            }
                            : undefined
                    }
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

            {menuDoor && doorMenu && (
                <DoorMenu
                    wall={menuDoor}
                    at={doorMenu.at}
                    onChange={(next) => changeScenario({ ...active, walls: active.walls.map((wall) => (wall.id === next.id ? next : wall)) })}
                    onClose={() => setDoorMenu(null)}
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
