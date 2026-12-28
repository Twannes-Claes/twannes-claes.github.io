/** A spot on the map, in world pixels: the pixels of the scenario's background picture. */
export interface Point
{
    x: number;
    y: number;
}

/**
 * One grid cell. Column and row on a square grid, axial coordinates on a hex grid, see
 * map/grid.ts.
 */
export interface Cell
{
    q: number;
    r: number;
}

export interface Grid
{
    /** A scenario without a grid still has a scale, from size and feetPerCell. */
    type: 'square' | 'hex' | 'none';
    /** Hex only. Pointy has a corner at the top, flat has a side there. */
    hexOrientation: 'pointy' | 'flat';
    /**
     * The distance between the centres of two neighbouring cells in world pixels, so a square's
     * side, or a hex measured from flat side to flat side.
     */
    size: number;
    /** Moves the grid to line up with a grid already drawn on the picture. */
    offsetX: number;
    offsetY: number;
    feetPerCell: number;
    /**
     * Square only. Alternate, also when missing, makes every second diagonal cost two cells, the
     * 5, 10, 5 rule; equal makes every diagonal one cell.
     */
    diagonals?: 'alternate' | 'equal';
    color: string;
    /** 0 to 1. */
    opacity: number;
    /** A hidden grid still drives snapping and movement. */
    visible: boolean;
}

export interface Wall
{
    id: string;
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    /** False for a window that lets light through, and for an open door. */
    blocksSight: boolean;
    blocksMove: boolean;
    /**
     * Set on doors and windows. Opening one clears blocksMove and closing it sets it again, and on
     * a door blocksSight too, so the sight and movement maths never need to know about doors. A
     * closed window's blocksSight is the GM's own choice, like curtains, and dark keeps it while the
     * window is open. Locked, it is always closed.
     * Hidden, it blocks both like the wall it looks like, and players are not told it is there.
     */
    door?: { open: boolean; window?: boolean; locked?: boolean; hidden?: boolean; dark?: boolean };
    /**
     * Shared by the walls of one ring drawn round a tree or a pillar, so the eraser takes them
     * together and the Doors tool leaves them alone, see ringTool in map/tools.ts.
     */
    ring?: string;
}

/** A picture placed on the map, like a tree or a barrel. Uploaded by game masters. */
export interface Prop
{
    id: string;
    /** A stored picture's id or an address, see pictureSrc in services/config.ts. */
    src: string;
    /** The centre, in world pixels. */
    x: number;
    y: number;
    width: number;
    height: number;
    /** Clockwise, in radians. */
    rotation: number;
    /** The GM view drags it, like a cart, see movablePropTool in map/tools.ts. */
    movable?: boolean;
    /** Kept off the players' screens until the GM shows it, like loot waiting to be found. */
    hidden?: boolean;
}

/** A picture in the prop library, ready to be placed. */
export interface PropPicture
{
    id: string;
    name: string;
    src: string;
    /** The picture's own size in pixels, which sets its size on the map when placed. */
    width: number;
    height: number;
    /** The stored file's size, for the storage meter in components/PropLibrary.tsx. */
    bytes: number;
}

/**
 * The figure in a picture with a see-through background, in shares of the picture's height, see
 * map/cutOut.ts. Measured in the browser when it is picked, so no screen has to read its pixels.
 */
export interface CutOut
{
    /** How tall it stands out of its token, in hole heights. 0 keeps the picture inside. */
    out: number;
    width: number;
    height: number;
    /** The empty space under it. */
    below: number;
    /** How far its middle is right of the picture's. */
    aside: number;
}

export type CreatureSize = 'tiny' | 'small' | 'medium' | 'large' | 'huge' | 'gargantuan';

/** A player or monster on the map. */
export interface Token
{
    id: string;
    /** Players light the fog and draw paths; monsters only show where a player can see. */
    kind: 'player' | 'npc';
    name: string;
    /** The ring around the picture. */
    color: string;
    /** A round picture, see pictureSrc in services/config.ts. Without one, the initial shows. */
    avatar?: string;
    /** Only for a picture with a see-through background. */
    cutOut?: CutOut;
    size: CreatureSize;
    /** Feet per move. Past it the feet counter turns red, but the move is still allowed. */
    speed: number;
    /** The centre, in world pixels. */
    x: number;
    y: number;
    /** The last walk, centre to centre, so every screen can play it, see map/view.ts. */
    path?: Point[];
    /** When that walk was confirmed. A new value starts the walk on every screen. */
    movedAt?: number;
    /** A monster the game master keeps out of sight, even where players could see it. */
    hidden?: boolean;
    /**
     * A monster waiting on its map's tray, off the grid, only for the game master, see Monster
     * staging in PLAN.md. Its x and y mean nothing until it is dragged onto the map.
     */
    tray?: boolean;
    /**
     * The numbers, for the game master and the token's own player. Missing on a token without
     * them, like a monster added without HP, and on everyone else's screen, see othersNumbers in
     * map/health.ts.
     */
    hp?: number;
    maxHp?: number;
    tempHp?: number;
    ac?: number;
    /** Passive Perception, for the game master's secret checks. */
    perception?: number;
    /** What a player adds to their initiative roll, as they filled it in, see initiativeBonus. */
    initiative?: number;
    /** What a screen without the numbers sees instead, see HealthState. */
    state?: HealthState;
    /** What it suffers from, for everyone to see, see Condition. */
    conditions?: Condition[];
    /** Feet off the ground, like a flying one, for everyone to see. The ruler counts it, see withRise. */
    elevation?: number;
    /** How many feet a ring around it reaches, like a paladin's aura, see auraReach in map/size.ts. */
    aura?: number;
    /** A monster that goes down at 0 HP like a player instead of dying. Only for the GM. */
    downs?: boolean;
    /** The preset a monster was placed from, for its stat block, see Preset. */
    presetId?: string;
    /**
     * A summon or companion: the player's token it belongs to. It sees and moves like that player,
     * stays out of group checks, and at 0 HP vanishes off the map until summoned
     * again, see convex/summons.ts.
     */
    summonOf?: string;
}

/** A YouTube link in the GM's music, for all their sessions, see Music in PLAN.md. */
export interface Track
{
    id: string;
    name: string;
    /** All that is kept of the link, see content/music.ts. */
    videoId: string;
}

/** A short sound the GM uploaded, for all their sessions, see Music in PLAN.md. */
export interface Sound
{
    id: string;
    name: string;
    /** A storage id, or an address in the demo, see pictureSrc in services/config.ts. */
    src: string;
}

/** A monster's stat block in the GM's library, for all their sessions, see Monster presets. */
export interface Preset
{
    id: string;
    /** From its # heading, see statsOf in content/statBlocks.ts. */
    name: string;
    markdown: string;
    /** What a monster placed from it starts with, see Token. */
    downs: boolean;
    /** The ring of every monster placed from it. */
    color: string;
    /** Its picture, which the monsters placed from it show too. */
    avatar?: string;
    cutOut?: CutOut;
}

/**
 * A condition on a token, like Prone, by its id in content/conditions.ts, with its value for one
 * that has levels, like Exhaustion 2 or Frightened 1.
 */
export interface Condition
{
    id: string;
    value?: number;
}

/**
 * A ruler or an area of effect being dragged out, shown live on every screen at the table, see
 * marks in convex/passing.ts. A ruler only measures from one point to the other; a line is one
 * cell wide between them; an area is a circle around from, out to to; a cone spreads from from
 * towards to, shaped by the game system, see drawMark.
 */
export interface Mark
{
    kind: 'ruler' | 'line' | 'area' | 'cone';
    from: Point;
    to: Point;
    /** A ruler between tokens at different heights: the feet between them, see withRise. */
    rise?: number;
    /** A ruler off the grid: the straight distance, not counted in cells. */
    free?: boolean;
}

/** What a spell effect looks like, see map/spells.ts. */
export type SpellElement = 'fire' | 'frost' | 'lightning' | 'acid' | 'radiant';

/**
 * A spell effect playing in a ruler's shape on every screen for a few seconds, see casts in
 * convex/passing.ts. at is when, by the server's clock, and tells one cast from the next, like Ping.
 */
export interface Spell extends Mark
{
    element: SpellElement;
    at: number;
}

/** Another screen's mark, in its player's ring colour, or the GM's without one. */
export interface SharedMark extends Mark
{
    id: string;
    color?: string;
}

/**
 * A line drawn freehand on the map being played, seen on every screen at the table and gone when
 * the table closes, see drawings in convex/passing.ts and map/drawings.ts.
 */
export interface Drawing
{
    id: string;
    points: Point[];
    /** The colour picked, else the player's ring colour. Missing for the GM's, drawn in the GM's colour. */
    color?: string;
    /** How thick it is on screen, in pixels, see Pen. */
    width: number;
    /** Whether this screen may erase it: a player only their own, the GM any. */
    erasable: boolean;
}

/** How this screen's next line looks. Without a colour, its player's ring colour or the GM's. */
export interface Pen
{
    color?: string;
    width: number;
}

/** How hurt a token looks to everyone who may not see its numbers, see map/health.ts. */
export type HealthState = 'unhurt' | 'hurt' | 'bloodied' | 'critical' | 'down';

/** Damage or healing dealt to tokens, see applyHit in map/health.ts. */
export type HitKind = 'attack' | 'heal';

/**
 * The last attack or heal on the map being played, for the animation every screen plays, see
 * lastHit in convex/play.ts. Where each target stood, so one that died of it still shows.
 */
export interface SharedHit
{
    at: number;
    kind: HitKind;
    targets: { x: number; y: number; size: CreatureSize; died: boolean }[];
}

/**
 * A hit in the GM's log of the fight, see convex/hitLog.ts: who hit, how much, and on whom. The
 * newest can be undone, then the one before it, and so on.
 */
export interface LoggedHit
{
    id: string;
    by: string;
    /** Who hit's ring colour, or the GM colour. */
    color?: string;
    kind: HitKind;
    amount: number;
    targets: { name: string; color: string; died: boolean; half?: boolean }[];
}

/**
 * A pool of blood on the ground until the game master clears it, see decals in convex/play.ts:
 * where a monster died, or, wider, where a player went down. Decoration only.
 */
export interface Decal
{
    id: string;
    x: number;
    y: number;
    size: CreatureSize;
    /** How much wider than the creature, so a downed player's shows around them. Missing is 1. */
    scale?: number;
}

/** A token's numbers as the game master or its player sets them, see components/StatsForm.tsx. */
export interface Stats
{
    hp: number;
    maxHp: number;
    tempHp: number;
    ac: number;
    perception: number;
    /** A player's initiative bonus, which they may leave out. */
    initiative?: number;
    /** Feet off the ground, left out on the ground, see Token. */
    elevation?: number;
}

/** A stored picture: where it loads from, and its size in pixels. */
export interface StoredPicture
{
    src: string;
    width: number;
    height: number;
    /** Its file size. Missing for a picture the site ships, like the demo map's. */
    bytes?: number;
}

/** A stored map picture's file size, see load in convex/sessions.ts. */
export interface PictureBytes
{
    src: string;
    bytes: number;
}

/**
 * Where the editor keeps what it makes: services/demo.ts holds it in the tab, services/backend.ts
 * in Convex.
 */
export interface Store
{
    /** Adds a picture to the game master's prop library. */
    uploadProp: (file: File) => Promise<PropPicture>;
    /** Takes a picture out of the library and frees its file. */
    removeProp: (picture: PropPicture) => Promise<void>;
    /** Stores a map's background picture. */
    uploadMap: (picture: Blob) => Promise<StoredPicture>;
    /**
     * Saves the scenarios, in order, sending only the changed ones. held is every background undo
     * and redo can still bring back, so its picture is kept. doorsKnown is
     * the last DoorChange the maps hold. Missing in the demo.
     */
    save?: (scenarios: Scenario[], changed: Scenario[], held: string[], doorsKnown: number) => Promise<void>;
    /** Frees the map pictures only undo could still bring back, as the editor closes. */
    release?: () => Promise<void>;
    /** Copies maps from the GM's other sessions into this one, and gives the copies. Not in the demo. */
    addMaps?: (picks: MapPick[]) => Promise<Scenario[]>;
}

/** Maps picked from one session to copy into another, see AddMaps.tsx. */
export interface MapPick
{
    sessionId: string;
    scenarioIds: string[];
}

/** What the GM sets for the whole table, kept with the session, see content/tableSettings.ts. */
export interface TableSettings
{
    /** How the fog looks on every screen, null until the game master changes it. */
    fogLook: FogSettings | null;
    /** Which blood every screen shows. */
    blood: BloodSettings;
    /** Death saves only the game master sees, see isSave in content/conditions.ts. */
    secretSaves: boolean;
    /** Players see the HP and AC of the other players, never a monster's, see othersNumbers in map/health.ts. */
    sharedHealth: boolean;
    /** A door or window lights up for a player whose token is near, never a hidden one. */
    doorIcons: boolean;
    /** The GM's colour on every screen: their chat, pings, rulers and lines. */
    gmColor: string;
    /** Players' whispers to each other stay between them. */
    privateWhispers: boolean;
    system: GameSystem;
    /** Whoever comes after the current turn hears so, see Initiative in PLAN.md. */
    upNext: boolean;
}

/**
 * A saved session being played, handed to the editor by components/SessionEditor.tsx, see
 * convex/play.ts. The demo, and a map off the live one, answer the same from the tab, see
 * components/useLocalTable.ts.
 */
/** A door or window opened or closed at the table rather than in the editor, see turnDoor in convex/play.ts. */
export interface DoorChange
{
    /** Counts up through the session, so the editor knows which it had already. */
    number: number;
    scenarioId: string;
    wallId: string;
    open: boolean;
}

export interface Live
{
    /** The last doors players and the table screen opened or closed, oldest first. */
    doors: DoorChange[];
    /** A game copied from a prepared session by Start, see start in convex/play.ts. */
    played: boolean;
    /** A player ever joined it, so closing the table keeps it. */
    joined: boolean;
    /** The table is open: players can join and move. */
    live: boolean;
    frozen: boolean;
    /** What players type to join. */
    password: string;
    /** The map everyone plays on. */
    activeScenarioId: string | null;
    /** Who stands on that map, live. */
    tokens: Token[];
    /** The join page with this session, what the QR code holds. */
    joinPath: string;
    /** Copies the prepared session into a game, and opens that in the editor. */
    start: (password: string, scenarioId: string) => Promise<void>;
    /** Opens a game's table again, on scenarioId only when the map it was on is gone. */
    resume: (password: string, scenarioId: string) => Promise<void>;
    /** Closes the table. A game nobody joined is deleted, once discard says so if the GM changed it. */
    end: (discard: boolean) => Promise<'closed' | 'deleted' | 'changed'>;
    freeze: (frozen: boolean) => Promise<void>;
    /** Switches the map everyone plays on, and every player starts over at its spawn point. */
    open: (scenarioId: string) => Promise<void>;
    /** With a path the token walks it on every screen, without one it is put down there. */
    move: (id: string, to: Point, path?: Point[]) => Promise<void>;
    /** Removes a player from the table until it opens again. */
    kick: (tokenId: string) => Promise<void>;
    /** Every monster of the session on all its maps, for Edit and a GM view not yet started. */
    monsters: (Token & { scenarioId: string })[];
    /**
     * Puts a monster from a preset on a map, hidden, near a point and clear of everyone, or on
     * someone with stack; with null on its tray.
     */
    placeMonster: (presetId: string, scenarioId: string, at: Point | null, stack?: boolean) => Promise<void>;
    /** Renames a monster, changes its ring, or whether it goes down at 0. */
    setMonster: (tokenId: string, monster: Pick<Token, 'name' | 'color'> & { downs: boolean }) => Promise<void>;
    hide: (tokenId: string, hidden: boolean) => Promise<void>;
    /** Puts a monster on its map's tray, hidden, or with a point takes it off onto the map there. */
    stage: (tokenId: string, at: Point | null, hidden: boolean) => Promise<void>;
    removeMonster: (tokenId: string) => Promise<void>;
    /** Sets any token's HP, AC and Perception. */
    setStats: (tokenId: string, stats: Stats) => Promise<void>;
    /** Sets any token's conditions, see Condition. */
    setConditions: (tokenId: string, conditions: Condition[]) => Promise<void>;
    /** Sets the feet any token's aura reaches, 0 for none. */
    setAura: (tokenId: string, feet: number) => Promise<void>;
    /** Sets any token's size, moving it onto the grid for its new footprint, see resizedSpot in map/spawn.ts. */
    setSize: (tokenId: string, size: CreatureSize) => Promise<void>;
    /** The last attack or heal, undefined while it loads, see SharedHit. */
    lastHit: SharedHit | null | undefined;
    /** Deals damage to tokens, half to those in halved, or heals them, see hit in convex/play.ts. */
    hit: (tokenIds: string[], kind: HitKind, amount: number, halved: string[], attackerId?: string, spell?: Omit<Spell, 'at' | 'rise' | 'free'>) => Promise<void>;
    /** The fight's hits, newest first, see LoggedHit. */
    hitLog: LoggedHit[];
    /** Takes back the newest hit, see undo in convex/hitLog.ts. */
    undoHit: (hitId: string) => Promise<void>;
    /** What killed monsters left on the map being played, see Decal. */
    decals: Decal[];
    /** Clears them off the map being played. */
    clearDecals: () => Promise<void>;
    /** Gives every player a rest, or only the one given, see restedOn in map/health.ts. */
    rest: (tokenId?: string) => Promise<void>;
    /** What the party has seen of the map being played, null until anything has been. */
    fog: SharedFog | null;
    /**
     * Adds what the table screen has seen to it. Only the game master's screen sends this. With
     * forget it replaces it, as the game master hid some, and every screen starts over from it.
     */
    saveFog: (fog: SharedFog, forget?: boolean) => Promise<void>;
    /** Forgets what everyone has seen of the map being played. */
    resetFog: () => Promise<void>;
    /** The last ping on the map being played, undefined while it loads, see Ping. */
    ping: Ping | null | undefined;
    /** Flashes a spot of the map being played on every screen, and with call moves them there. */
    sendPing: (at: Point, call?: boolean) => Promise<void>;
    /** The last spell effect on the map being played, undefined while it loads, see Spell. */
    spell: Spell | null | undefined;
    /** Plays a spell effect in a ruler's shape on every screen. */
    cast: (mark: Mark, element: SpellElement) => Promise<void>;
    /** The paths players are drawing on other screens, see Draft. */
    drafts: Draft[];
    /** Shares a player's path as it is drawn, or drops it with null. */
    draw: (tokenId: string, points: Point[] | null, feet: number) => Promise<void>;
    /** The rulers and areas players are dragging out, see Mark. */
    marks: SharedMark[];
    /** Shares the game master's ruler or area as it is dragged, or drops it with null. */
    mark: (mark: Mark | null) => Promise<void>;
    /** The lines drawn on the map being played, see Drawing. */
    drawings: Drawing[];
    /** Starts the game master's line with this key, or gives it its points so far. */
    drawLine: (key: string, points: Point[], pen: Pen) => Promise<void>;
    eraseDrawings: (ids: string[]) => Promise<void>;
    settings: TableSettings;
    /** Changes only the settings given. */
    setSettings: (change: Partial<TableSettings>) => Promise<void>;
    /** The notes the GM opened this session, drawn paler, see readNote in convex/play.ts. */
    notesRead: string[];
    readNote: (noteId: string) => Promise<void>;
    /** The fight on the map being played, null while there is none. */
    initiative: Initiative | null;
    /** Sends the fight whole, see map/initiative.ts. Null ends it. */
    setInitiative: (fight: Initiative | null) => Promise<void>;
    /** The group check out to the players, null while there is none. */
    check: GroupCheck | null;
    /** Sends a new check to the asked players' phones, or with null closes it. */
    setCheck: (check: { text: string; asked: string[] } | null) => Promise<void>;
    /** The session's last dice rolls, newest first, the hidden ones too. */
    rolls: DiceRoll[];
    /** Gives the dice and the total, like convex/dice.ts. */
    roll: (ask: DiceAsk) => Promise<Pick<DiceRoll, 'dice' | 'total'>>;
    /** The session's chat, oldest first, every whisper and handout too. Undefined while it loads. */
    chat: ChatMessage[] | undefined;
    /** Sends a message or a handout, see convex/chat.ts. Fails with the message to show. */
    sendChat: (message: ChatSend) => Promise<void>;
    /** The GM takes a message out of the chat. */
    deleteChat: (id: string) => Promise<void>;
    /** The session's loot, also before it starts. Null until it has loaded. */
    loot: Loot | null;
    changeLoot: (change: LootChange) => Promise<void>;
    /** The game master's monster presets, by name. */
    presets: Preset[];
    /** Adds a preset, or with an id changes that one, with a new picture or null. Gives its id. */
    savePreset: (preset: Omit<Preset, 'id' | 'avatar'>, picture: Blob | null, id?: string) => Promise<string>;
    removePreset: (id: string) => Promise<void>;
    /** The game master's music, by name. */
    tracks: Track[];
    /** Adds a link, or with an id renames or relinks that one. */
    saveTrack: (track: { name: string; link: string }, id?: string) => Promise<void>;
    removeTrack: (id: string) => Promise<void>;
    /** The game master's quick sounds, by name. */
    sounds: Sound[];
    /** Keeps a sound under its file's name. Fails with the message to show. */
    addSound: (file: File) => Promise<void>;
    removeSound: (id: string) => Promise<void>;
}

/** What the music panel works with: a saved session's, see Live, or the tab's own. */
export type MusicControls = Pick<Live, 'tracks' | 'saveTrack' | 'removeTrack' | 'sounds' | 'addSound' | 'removeSound'>;

/**
 * What the Monsters panels work with: a saved session's, see Live, or the tab's own,
 * see useLocalTable in components/useLocalTable.ts.
 */
export type MonsterControls = Pick<
    Live,
    'settings' | 'presets' | 'savePreset' | 'removePreset' | 'placeMonster' | 'setMonster' | 'hide' | 'stage' | 'removeMonster' | 'setStats' | 'setConditions' | 'setAura' | 'setSize'
>;

/**
 * A fight in initiative, see map/initiative.ts. Only the GM gets it whole; a phone only hears
 * whether it rolled and whose turn it is, see PlayerFight.
 */
export interface Initiative
{
    /** The turns have begun. Before that the rolls come in. */
    begun: boolean;
    /** From 1 once begun. */
    round: number;
    /**
     * Everyone taking part, in turn order. Away is a player not back since Continue, whose turn is
     * skipped and whose place is kept.
     */
    order: { tokenId: string; roll: number; away?: boolean }[];
    /** Whose turn it is, null before the turns begin. */
    turn: string | null;
}

/**
 * A fight as a phone or the Player view hears of it: whether the own token rolled, and whose turn
 * it is, the token's id when players can see it, enemy when it is a monster they cannot.
 */
export interface PlayerFight
{
    begun: boolean;
    rolled: boolean;
    turn: string | 'enemy' | null;
    /** The turn is the own token's or a companion's, also one that left the map during it. */
    yours: boolean;
    /** The own token or a companion comes after the current turn, when the GM turned Up next on. */
    upNext: boolean;
}

/**
 * A roll the GM asks every player on the map for at once, like a Reflex save, see Group checks in
 * PLAN.md. Only the GM sees the numbers; a phone only hears what to roll, see PlayerCheck.
 */
export interface GroupCheck
{
    /** What to roll and why, as the GM wrote it. */
    text: string;
    /** The players' tokens the GM sent it to. */
    asked: string[];
    rolls: { tokenId: string; roll: number }[];
}

/** What someone asks the dice roller for, see components/DicePanel.tsx. */
export interface DiceAsk
{
    sides: number;
    count: number;
    modifier: number;
    /** Two d20s, keeping the higher or the lower. Only on one d20. */
    edge?: 'advantage' | 'disadvantage';
    /** Only the GM sees it. Only the GM can roll one. */
    hidden?: boolean;
}

/** A roll in the session's log, which everyone at the table sees, see convex/dice.ts. */
export interface DiceRoll extends DiceAsk
{
    id: string;
    /** The player's token, or GM. */
    name: string;
    /** The player's ring colour. Missing for the GM. */
    color?: string;
    /** Rolled by whoever is looking, whose tray throws the dice. */
    mine: boolean;
    dice: number[];
    total: number;
}

/** A roll set up once by a player and thrown with a tap after that, see savedRolls in convex/schema.ts. */
export type SetRoll = Pick<DiceAsk, 'sides' | 'count' | 'modifier'>;

/** A roll saved under a name in a player's dice panel, like Longsword. */
export interface SavedRoll extends SetRoll
{
    id: string;
    name: string;
}

/** A line of the table chat, a whisper or a handout, as one screen may see it, see convex/chat.ts. */
export interface ChatMessage
{
    id: string;
    /** The player's token, or GM. */
    name: string;
    /** The player's ring colour. Missing for the GM. */
    color?: string;
    text: string;
    /** The player's token in a whisper, or a handout for one player. Missing for everyone. */
    to?: string;
    /** A player's whisper to the GM. */
    toGm?: boolean;
    toName?: string;
    /** That player's ring colour, or the GM's for a whisper to the GM. */
    toColor?: string;
    handout: boolean;
    picture?: string;
    /** Sent by the GM. */
    byGm: boolean;
    /** Sent from this account. */
    mine: boolean;
    /** Not written but said by the app, behind the name: what they did with the loot. */
    loot?: boolean;
}

/**
 * The player's character a thing is with. The token is the one it had when it got the thing or last
 * joined, so it can be gone while its player is away, see releaseLoot in convex/loot.ts.
 */
export interface LootOwner
{
    tokenId: string;
    name: string;
}

/** A line of the loot: the party's, or with an owner one character's. */
export interface LootThing
{
    id: string;
    text: string;
    /** What it is worth in GP, missing when nobody said. */
    value?: number;
    owner?: LootOwner;
}

/** What the party has, see Loot in PLAN.md. */
export interface Loot
{
    /**
     * In coins, in GP: the first decimal is silver, the second copper. The party's gold as shown
     * also counts the stash, see stashWorth in content/loot.ts.
     */
    gold: number;
    things: LootThing[];
}

/**
 * One change to the loot, see content/loot.ts for who may. to is a player's token, or none for the
 * party. Take and back are a player's own, the GM edits instead.
 */
export type LootChange =
    | { kind: 'add'; text: string; value?: number; to?: string }
    | { kind: 'edit'; id: string; text: string; value?: number; to?: string }
    | { kind: 'take'; id: string }
    | { kind: 'back'; id: string }
    | { kind: 'remove'; id: string }
    | { kind: 'gold'; by: number };

/** What the chat sends: to everyone, or a whisper to one player's token or the GM. Handouts are the GM's. */
export interface ChatSend
{
    text: string;
    to?: string;
    toGm?: boolean;
    handout?: boolean;
    picture?: File;
}

/** A group check as a phone hears of it: what to roll, and whether it has. */
export interface PlayerCheck
{
    text: string;
    rolled: boolean;
}

/**
 * The game a session is played in, set in the gear's Table tab. It only changes what the games
 * do differently, see Game system in PLAN.md. Other plays as 5e.
 */
export type GameSystem = '5e' | 'pf2e' | 'other';

/**
 * Which blood shows, set by the game master for the whole table from the gear in the editor, as
 * not every group wants it. A downed token keeps its skull either way.
 */
export interface BloodSettings
{
    /** The trails badly hurt tokens leave, and the pools where monsters fell. */
    ground: boolean;
    /** The red rising in a hurt token's picture, and the drips once it is bloodied. */
    wounds: boolean;
}

/**
 * How the fog looks, set by the game master for a session so every screen shows the same, see
 * components/FogPanel.tsx and the defaults in map/fog.ts.
 */
export interface FogSettings
{
    /** Milliseconds a change in the fog, or a token, takes to fade in or out. */
    fade: number;
    /** 0 to 1: how soft the edges of what players see and of shadows are. Walls stay crisp. */
    softness: number;
    /** 0 to 1: how much of a room seen before shows through. */
    memory: number;
    /** 0 to 1: how much shadow is left far from the players, the distance haze. */
    haze: number;
    /** 0 to 1: how thick the drifting smoke is. */
    smoke: number;
}

/**
 * What the party has seen of the map being played, kept by the server so every screen and every
 * reload shares it, see convex/play.ts. map/fog.ts's explored mask, eight
 * samples to a byte, see packSeen, as every screen reads it again after each save.
 */
export interface SharedFog
{
    scenarioId: string;
    /** Goes up when the game master resets the fog, so every screen forgets what it had. */
    epoch: number;
    columns: number;
    rows: number;
    seen: ArrayBuffer;
}

/**
 * A spot someone at the table flashed on every screen, see convex/passing.ts. at is when, by the
 * server's clock, and tells one ping from the next.
 */
export interface Ping
{
    x: number;
    y: number;
    /** A player's ring colour. Missing for the game master's, which take the app's own. */
    color?: string;
    at: number;
    /** The GM calls everyone there: every phone and the table screen moves to it. */
    call?: boolean;
}

/**
 * A player's path while it is drawn on another screen, and until it is walked or dropped, so the
 * table sees where they mean to go, see drafts in convex/passing.ts.
 */
export interface Draft
{
    /** The token it belongs to. */
    id: string;
    /** Centre to centre, from where the token stands. */
    points: Point[];
    feet: number;
}

/**
 * An area of mist the GM puts on the map, see Mist and weather in PLAN.md: drawn over the fog of
 * war on every screen, only a look, so it never blocks sight.
 */
export interface Mist
{
    id: string;
    /** Its outline in world pixels, a polygon or a circle's points. */
    points: Point[];
    color: string;
    /** How thick it looks, 0 to 1. */
    density: number;
}

/** What drifts over a map on every screen, only a look, see map/weather.ts. */
export type Weather = 'rain' | 'snow' | 'ash' | 'sand' | 'breeze' | 'gale' | 'fireflies';

/** One battle map of a session. */
export interface Scenario
{
    id: string;
    name: string;
    /** The size of the map in world pixels, the background picture's size when it has one. */
    width: number;
    height: number;
    /** The background picture, see pictureSrc in services/config.ts, or null for a plain floor. */
    background: string | null;
    /** The colour around the map on every screen, the default dark when missing. */
    outside?: string;
    grid: Grid;
    /** Drawn in order, so the last one is on top. */
    props: Prop[];
    walls: Wall[];
    /** The fog of war switched off: players see the whole map and every monster not hidden. */
    fogOff?: boolean;
    /** Drawn in order, so the last one is on top. */
    mists?: Mist[];
    /** None when missing. */
    weather?: Weather;
    /** How much of it, up to 1, see cleanIntensity in content/weather.ts. The default when missing. */
    weatherIntensity?: number;
    /** The light over it, with any weather or none: from -1 for grey to 1 for sunny. Plain when missing. */
    sky?: number;
    notes?: Note[];
    /**
     * The GM's track that plays while the table plays this map, a Track's id, see trackToPlay in
     * content/music.ts. One removed since is no music. Never sent to a player, like the notes.
     */
    music?: string;
    /** How loud that track plays, 0 to 100, defaultVolume in content/music.ts when missing. */
    musicVolume?: number;
    /** That track muted, its volume kept for when it is not. */
    musicMuted?: boolean;
    /** Where players appear when they join or the scenario changes. */
    spawn: Point;
    /**
     * A map just to look at: no token shows on it at the table, nor fog of war. The players still
     * stand on it unseen, around spawn, so a join or switching this off needs nothing special.
     */
    noSpawn?: boolean;
}

/**
 * A GM's note pinned to the map, like what is in the chest. Saved with the scenario, but never
 * sent to a player: play.scenario in convex/play.ts takes them off, and the Player view does not
 * draw them, see NotePins.tsx.
 */
export interface Note
{
    id: string;
    /** Where the pin stands, in world pixels. */
    x: number;
    y: number;
    title: string;
    text: string;
}
