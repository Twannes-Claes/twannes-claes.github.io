import { authTables } from '@convex-dev/auth/server';
import { defineSchema, defineTable } from 'convex/server';
import { v } from 'convex/values';

export const sizeValidator = v.union(
    v.literal('tiny'),
    v.literal('small'),
    v.literal('medium'),
    v.literal('large'),
    v.literal('huge'),
    v.literal('gargantuan'),
);

/** How the fog looks, see FogSettings in types.ts. */
export const fogSettingsValidator = v.object({
    fade: v.number(),
    softness: v.number(),
    memory: v.number(),
    haze: v.number(),
    smoke: v.number(),
});

/** Which blood shows, see BloodSettings in types.ts. */
export const bloodSettingsValidator = v.object({ ground: v.boolean(), wounds: v.boolean() });

/** Where a bug or an idea was sent from, so a bug can be found again, see feedback.ts. */
export const whereValidator = v.object({
    /** The address, with the session's id in `s` on a session's page. */
    page: v.string(),
    width: v.number(),
    height: v.number(),
    // The last one is gone, but feedback already sent still says it.
    style: v.union(v.literal('tavrn'), v.literal('modern'), v.literal('medieval')),
    theme: v.union(v.literal('dark'), v.literal('light')),
    /** A player's token name, as a player has no account name. */
    as: v.optional(v.string()),
});

/** What a ruler or area is, see Mark in types.ts. */
export const markKindValidator = v.union(v.literal('ruler'), v.literal('line'), v.literal('area'), v.literal('cone'));

/** A spell effect in the shape of a ruler, see Spell in types.ts. */
export const spellFields = {
    kind: markKindValidator,
    from: v.object({ x: v.number(), y: v.number() }),
    to: v.object({ x: v.number(), y: v.number() }),
    element: v.union(v.literal('fire'), v.literal('frost'), v.literal('lightning'), v.literal('acid'), v.literal('radiant')),
};

/** The game a session is played in, see GameSystem in types.ts. */
export const systemValidator = v.union(v.literal('5e'), v.literal('pf2e'), v.literal('other'));

/** A fight in initiative, see Initiative in types.ts. */
export const initiativeValidator = v.object({
    begun: v.boolean(),
    round: v.number(),
    order: v.array(v.object({ tokenId: v.string(), roll: v.number(), away: v.optional(v.boolean()) })),
    turn: v.union(v.string(), v.null()),
});

/** A roll everyone at the table makes at once, see GroupCheck in types.ts. */
export const checkValidator = v.object({
    text: v.string(),
    asked: v.array(v.string()),
    rolls: v.array(v.object({ tokenId: v.string(), roll: v.number() })),
});

/** A condition on a token, see Condition in types.ts. */
export const conditionValidator = v.object({ id: v.string(), value: v.optional(v.number()) });

/** One change to the loot, see LootChange in types.ts. */
export const lootChangeValidator = v.union(
    v.object({ kind: v.literal('add'), text: v.string(), value: v.optional(v.number()), to: v.optional(v.id('tokens')) }),
    v.object({ kind: v.literal('edit'), id: v.string(), text: v.string(), value: v.optional(v.number()), to: v.optional(v.id('tokens')) }),
    v.object({ kind: v.union(v.literal('take'), v.literal('back'), v.literal('remove')), id: v.string() }),
    v.object({ kind: v.literal('gold'), by: v.number() }),
);

/** The figure in a token's picture, see CutOut in types.ts. */
export const cutOutValidator = v.object({ out: v.number(), width: v.number(), height: v.number(), below: v.number(), aside: v.number() });

/** A token as stored, see the tokens table. */
export const tokenValidator = v.object({
    sessionId: v.id('sessions'),
    userId: v.optional(v.id('users')),
    kind: v.union(v.literal('player'), v.literal('npc')),
    name: v.string(),
    color: v.string(),
    size: sizeValidator,
    speed: v.number(),
    /** A 256 px picture in Convex storage. */
    avatar: v.optional(v.string()),
    cutOut: v.optional(cutOutValidator),
    /** The stored file behind avatar, deleted when the picture is replaced. */
    avatarId: v.optional(v.id('_storage')),
    scenarioId: v.string(),
    x: v.number(),
    y: v.number(),
    path: v.optional(v.array(v.object({ x: v.number(), y: v.number() }))),
    movedAt: v.optional(v.number()),
    /** Where a player stood on each map they left, to come back to, see respawn in convex/play.ts. */
    stood: v.optional(v.array(v.object({ scenarioId: v.string(), x: v.number(), y: v.number() }))),
    /** A monster the host keeps off the players' screens, whatever they can see. */
    hidden: v.optional(v.boolean()),
    /**
     * A monster waiting on its map's tray, off the grid, for the host only, see Monster
     * staging in PLAN.md. Its x and y mean nothing until it is dragged onto the map.
     */
    tray: v.optional(v.boolean()),
    /** Put on the spawn point without room there, in a wall, for the GM to move, see map/spawn.ts. */
    /** A monster a player can see right now, kept by sight.ts. Others are not sent to players. */
    inSight: v.optional(v.boolean()),
    /**
     * A seen monster walking out of sight counts as seen until then, so phones see it walk
     * into the fog rather than vanish where it set off, see move in convex/play.ts.
     */
    leavingUntil: v.optional(v.number()),
    /** Only for the host and the token's own player, see othersNumbers in map/health.ts. */
    hp: v.optional(v.number()),
    maxHp: v.optional(v.number()),
    tempHp: v.optional(v.number()),
    ac: v.optional(v.number()),
    /** Passive Perception. */
    perception: v.optional(v.number()),
    /** A player's initiative bonus, as they filled it in. */
    initiative: v.optional(v.number()),
    /** For everyone to see, kept to the session's list, see cleanConditions. */
    conditions: v.optional(v.array(conditionValidator)),
    /** Feet off the ground, for everyone to see, like the conditions. */
    elevation: v.optional(v.number()),
    /** The feet a ring around it reaches, for everyone who sees the token, see cleanAura. */
    aura: v.optional(v.number()),
    /** A monster that goes down at 0 HP instead of dying. For the host, like the numbers. */
    downs: v.optional(v.boolean()),
    /** The preset a monster was placed from, for its stat block in the GM view. */
    presetId: v.optional(v.id('presets')),
    /** The saved character a player joined as, which owns the picture, see characters.ts. */
    characterId: v.optional(v.id('characters')),
    /** A summon or companion: the player's token it belongs to, see summons.ts. */
    summonOf: v.optional(v.id('tokens')),
    /** The saved companion a summon came from, which owns the picture. */
    companionId: v.optional(v.id('companions')),
    /**
     * A player who has not given the password again since Continue, and their summons with them: off
     * the map, and nobody at the table until then, see resume and comeBack in play.ts.
     */
    away: v.optional(v.boolean()),
});

/** A token's numbers a hit changes, before or after it, see hitLog. */
const hitStatsValidator = v.object({ hp: v.number(), tempHp: v.number(), conditions: v.optional(v.array(conditionValidator)) });

/**
 * A scenario as the editor keeps it, see Scenario in types.ts. The saving and loading calls in
 * components/SessionEditor.tsx only type check while the two match.
 */
export const scenarioValidator = v.object({
    id: v.string(),
    name: v.string(),
    width: v.number(),
    height: v.number(),
    background: v.union(v.string(), v.null()),
    outside: v.optional(v.string()),
    grid: v.object({
        type: v.union(v.literal('square'), v.literal('hex'), v.literal('none')),
        hexOrientation: v.union(v.literal('pointy'), v.literal('flat')),
        size: v.number(),
        offsetX: v.number(),
        offsetY: v.number(),
        feetPerCell: v.number(),
        diagonals: v.optional(v.union(v.literal('alternate'), v.literal('equal'))),
        color: v.string(),
        opacity: v.number(),
        visible: v.boolean(),
    }),
    props: v.array(
        v.object({
            id: v.string(),
            src: v.string(),
            x: v.number(),
            y: v.number(),
            width: v.number(),
            height: v.number(),
            rotation: v.number(),
            movable: v.optional(v.boolean()),
            hidden: v.optional(v.boolean()),
        }),
    ),
    // ponytail: at most 8192 walls, Convex's array limit. A huge imported map past it would need
    // its walls in a table of their own.
    walls: v.array(
        v.object({
            id: v.string(),
            x1: v.number(),
            y1: v.number(),
            x2: v.number(),
            y2: v.number(),
            blocksSight: v.boolean(),
            blocksMove: v.boolean(),
            door: v.optional(v.object({ open: v.boolean(), window: v.optional(v.boolean()), locked: v.optional(v.boolean()), hidden: v.optional(v.boolean()), dark: v.optional(v.boolean()) })),
            ring: v.optional(v.string()),
        }),
    ),
    fogOff: v.optional(v.boolean()),
    mists: v.optional(
        v.array(
            v.object({
                id: v.string(),
                points: v.array(v.object({ x: v.number(), y: v.number() })),
                color: v.string(),
                density: v.number(),
            }),
        ),
    ),
    weather: v.optional(v.union(v.literal('rain'), v.literal('snow'), v.literal('ash'), v.literal('sand'), v.literal('breeze'), v.literal('gale'), v.literal('fireflies'))),
    /** Both kept in range by save in sessions.ts. */
    weatherIntensity: v.optional(v.number()),
    sky: v.optional(v.number()),
    /** Only ever for the host: play.scenario takes them off before a player gets the map. */
    notes: v.optional(v.array(v.object({ id: v.string(), x: v.number(), y: v.number(), title: v.string(), text: v.string() }))),
    /** One of the host's music, checked by save in sessions.ts. Only ever for the host, like the notes. */
    music: v.optional(v.string()),
    musicVolume: v.optional(v.number()),
    musicMuted: v.optional(v.boolean()),
    spawn: v.object({ x: v.number(), y: v.number() }),
    noSpawn: v.optional(v.boolean()),
});

/**
 * The tables. The users and sign-in tables come from Convex Auth. A host row is the
 * permission to make sessions; the owner, set with OWNER_ID, is always one, see access.ts.
 */
/** What the GM sets for the whole table, see TableSettings in types.ts. content/tableSettings.ts fills in what is missing. */
export const tableSettingsValidator = v.object({
    fogLook: v.optional(fogSettingsValidator),
    blood: v.optional(bloodSettingsValidator),
    secretSaves: v.optional(v.boolean()),
    sharedHealth: v.optional(v.boolean()),
    doorIcons: v.optional(v.boolean()),
    system: v.optional(systemValidator),
    upNext: v.optional(v.boolean()),
    gmColor: v.optional(v.string()),
    privateWhispers: v.optional(v.boolean()),
});

export default defineSchema({
    ...authTables,
    hosts: defineTable({ userId: v.id('users'), approvedAt: v.number() }).index('by_userId', [
        'userId',
    ]),
    hostRequests: defineTable({ userId: v.id('users'), requestedAt: v.number() }).index(
        'by_userId',
        ['userId'],
    ),
    sessions: defineTable({
        ownerId: v.id('users'),
        name: v.string(),
        /** The scenario ids in the order the editor lists them. */
        order: v.array(v.string()),
        updatedAt: v.number(),
        /** A game, copied from a prepared session by start in play.ts. Missing for a prepared one. */
        played: v.optional(v.boolean()),
        /** A player ever joined this game, so closing its table keeps it. */
        joined: v.optional(v.boolean()),
        /** The GM changed something in this game, so closing it without players asks, see touch in access.ts. */
        touched: v.optional(v.boolean()),
        /** The table is open: players can join and move. */
        live: v.optional(v.boolean()),
        /** Asked when joining. Only the session's host reads it, see play.ts. */
        password: v.optional(v.string()),
        /** Players cannot move, see Freeze in PLAN.md. */
        frozen: v.optional(v.boolean()),
        /** The scenario everyone plays on. */
        activeScenarioId: v.optional(v.string()),
        /** That map has no spawn point, so phones get no tokens. Kept by refreshSight in sight.ts. */
        mapOnly: v.optional(v.boolean()),
        /** Players the host removed, who cannot join again until the table opens again. */
        kicked: v.optional(v.array(v.id('users'))),
        ...tableSettingsValidator.fields,
    }).index('by_ownerId', ['ownerId']),
    /**
     * What changes often while a session is played, one row each, kept off the session document
     * that every query at the table reads, see stateOf in table.ts.
     */
    tableState: defineTable({
        sessionId: v.id('sessions'),
        /** The fight on the map being played, only for the host, see Initiative in types.ts. */
        initiative: v.optional(initiativeValidator),
        /** The group check out to the players, only whole for the host, see GroupCheck in types.ts. */
        check: v.optional(checkValidator),
        /** The notes the host opened while live, drawn paler from then on. */
        notesRead: v.optional(v.array(v.string())),
        /** The last doors opened or closed outside the editor, for it to take over, see DoorChange in types.ts. */
        doors: v.optional(v.array(v.object({ number: v.number(), scenarioId: v.string(), wallId: v.string(), open: v.boolean() }))),
    }).index('by_sessionId', ['sessionId']),
    /**
     * Who stands where while a session is played. Players' tokens carry their anonymous user, so a
     * phone that comes back finds its own. Not part of the scenario, so a move never rewrites the map.
     */
    tokens: defineTable(tokenValidator)
        .index('by_sessionId_and_userId', ['sessionId', 'userId'])
        .index('by_userId', ['userId'])
        .index('by_sessionId_and_scenarioId', ['sessionId', 'scenarioId'])
        .index('by_avatarId', ['avatarId'])
        .index('by_presetId', ['presetId'])
        .index('by_characterId', ['characterId'])
        .index('by_summonOf', ['summonOf']),
    /**
     * What the party has seen of each scenario of a session, see SharedFog in types.ts. Its own
     * table, so the frequent fog saves never rewrite the scenario.
     */
    fog: defineTable({
        sessionId: v.id('sessions'),
        scenarioId: v.string(),
        epoch: v.number(),
        columns: v.number(),
        rows: v.number(),
        seen: v.bytes(),
    }).index('by_sessionId_and_scenarioId', ['sessionId', 'scenarioId']),
    /**
     * The last ping of a session, one row each: a spot on the map being played that flashes on
     * every screen, see ping in convex/passing.ts. Its own table, as it changes often.
     */
    pings: defineTable({
        sessionId: v.id('sessions'),
        scenarioId: v.string(),
        x: v.number(),
        y: v.number(),
        /** A player's ring colour. Missing for the host, whose pings take the app's own. */
        color: v.optional(v.string()),
        at: v.number(),
        /** The GM calls everyone there, so every phone and the table screen moves to it. */
        call: v.optional(v.boolean()),
    }).index('by_sessionId', ['sessionId']),
    /**
     * The last spell effect of a session, one row each, played in a ruler's shape on every
     * screen, see cast in convex/passing.ts. Its own table, like pings.
     */
    casts: defineTable({
        sessionId: v.id('sessions'),
        scenarioId: v.string(),
        kind: markKindValidator,
        from: v.object({ x: v.number(), y: v.number() }),
        to: v.object({ x: v.number(), y: v.number() }),
        element: v.union(v.literal('fire'), v.literal('frost'), v.literal('lightning'), v.literal('acid'), v.literal('radiant')),
        /** Like a mark's: a GM's that would give away a monster the players cannot see. */
        secret: v.optional(v.boolean()),
        at: v.number(),
    }).index('by_sessionId', ['sessionId']),
    /**
     * The last attack or heal of a session, one row each, for the animation every screen plays,
     * see hit in convex/play.ts. Its own table, like pings.
     */
    hits: defineTable({
        sessionId: v.id('sessions'),
        scenarioId: v.string(),
        kind: v.union(v.literal('attack'), v.literal('heal')),
        at: v.number(),
        /**
         * Where each target stood, whether players could see it then, and whether it died of it.
         * ownerId is the player it belongs to, who sees it hit even while it is invisible. At most
         * maxTargets, see convex/play.ts.
         */
        targets: v.array(
            v.object({ x: v.number(), y: v.number(), size: sizeValidator, seen: v.boolean(), ownerId: v.optional(v.id('tokens')), died: v.boolean() }),
        ),
    }).index('by_sessionId', ['sessionId']),
    /**
     * The hits of the fight on, newest last, at most maxHits, for the GM's log and its undo, see
     * hitLog.ts. Cleared when the fight ends.
     */
    hitLog: defineTable({
        sessionId: v.id('sessions'),
        /** Who hit: the player's token, or GM. */
        by: v.string(),
        /** Their ring colour, or the GM colour, see gmColorOf in table.ts. */
        color: v.optional(v.string()),
        kind: v.union(v.literal('attack'), v.literal('heal')),
        amount: v.number(),
        /** Each target as the hit left it, with what undo needs to take it back. */
        targets: v.array(
            v.object({
                tokenId: v.id('tokens'),
                name: v.string(),
                color: v.string(),
                /** Missing for a token without numbers, which took nothing. */
                before: v.optional(hitStatsValidator),
                after: v.optional(hitStatsValidator),
                /** A monster it killed, as it stood, to put back. */
                killed: v.optional(tokenValidator),
                /** A summon it sent off the map, see hit in play.ts. */
                trayed: v.optional(v.boolean()),
                /** It took half the damage. */
                half: v.optional(v.boolean()),
                /** The pool of blood it left. */
                decalId: v.optional(v.id('decals')),
            }),
        ),
    }).index('by_sessionId', ['sessionId']),
    /**
     * The blood a killed monster or a downed player left on the ground, until the host clears the
     * map, see Decal in types.ts.
     */
    decals: defineTable({
        sessionId: v.id('sessions'),
        scenarioId: v.string(),
        x: v.number(),
        y: v.number(),
        size: sizeValidator,
        /** How much wider than the creature the pool is, see Decal. Missing is its own size. */
        scale: v.optional(v.number()),
        /** Whether players saw the monster die, so one killed out of sight gives nothing away. */
        seen: v.boolean(),
    }).index('by_sessionId_and_scenarioId', ['sessionId', 'scenarioId']),
    /**
     * A player's path while it is drawn and until it is walked or dropped, one row per token, so
     * every other screen shows it live, see drafts in convex/passing.ts. Its own table, as it
     * changes with every cell.
     */
    drafts: defineTable({
        sessionId: v.id('sessions'),
        scenarioId: v.string(),
        tokenId: v.id('tokens'),
        /** Who drew it, the player or the host, whose own screen already shows it. */
        userId: v.id('users'),
        /** Sent from a phone, also by a GM who joined with one, see sameSeat in table.ts. */
        joined: v.optional(v.boolean()),
        points: v.array(v.object({ x: v.number(), y: v.number() })),
        feet: v.number(),
        /** The last change, so one left by a phone that closed mid path still goes, see dropDraft. */
        at: v.number(),
    })
        .index('by_sessionId', ['sessionId'])
        .index('by_tokenId', ['tokenId']),
    /**
     * A ruler or an area of effect someone at the table is dragging out, one row per person, gone
     * when they let go, see Mark in types.ts.
     */
    marks: defineTable({
        sessionId: v.id('sessions'),
        scenarioId: v.string(),
        /** The player or the host, whose own screen draws it already. */
        userId: v.id('users'),
        /** Sent from a phone, also by a GM who joined with one, see sameSeat in table.ts. */
        joined: v.optional(v.boolean()),
        kind: markKindValidator,
        from: v.object({ x: v.number(), y: v.number() }),
        to: v.object({ x: v.number(), y: v.number() }),
        rise: v.optional(v.number()),
        free: v.optional(v.boolean()),
        /** The player's ring colour. Missing for the host, drawn in the GM's colour. */
        color: v.optional(v.string()),
        /** Lands on a token the other players do not get, so only GM screens get it, see givesAway. */
        secret: v.optional(v.boolean()),
        /** The last change, so one left by a closed phone still goes, see dropMark. */
        at: v.number(),
    }).index('by_sessionId_and_userId', ['sessionId', 'userId']),
    /** A line drawn freehand on a map in play, gone when the table closes, see Drawing in types.ts. */
    drawings: defineTable({
        sessionId: v.id('sessions'),
        scenarioId: v.string(),
        userId: v.id('users'),
        /** Sent from a phone, also by a GM who joined with one, see sameSeat in table.ts. */
        joined: v.optional(v.boolean()),
        /** Made up by the screen drawing it, so the line's next points find it before its id comes back. */
        key: v.string(),
        /** The colour picked, else the player's ring colour. Missing for the host's, drawn in the GM's colour. */
        color: v.optional(v.string()),
        /** How thick it is on screen, in pixels. */
        width: v.number(),
        points: v.array(v.object({ x: v.number(), y: v.number() })),
    }).index('by_sessionId_and_key', ['sessionId', 'key']),
    // One document per scenario, so saving a change to one map never rewrites the others.
    scenarios: defineTable({ sessionId: v.id('sessions'), scenario: scenarioValidator }).index(
        'by_sessionId_and_scenario_id',
        ['sessionId', 'scenario.id'],
    ),
    /** The bytes of every kept file together, one row, see usage.ts. */
    usage: defineTable({ bytes: v.number() }),
    /** Wrong passwords tried on a session lately, so they cannot be guessed at speed, see play.ts. */
    guesses: defineTable({
        sessionId: v.id('sessions'),
        misses: v.number(),
        /** When the current minute of counting began. */
        since: v.number(),
    }).index('by_sessionId', ['sessionId']),
    /** The last dice rolls of a session, at most maxRolls, see DiceRoll in types.ts and dice.ts. */
    rolls: defineTable({
        sessionId: v.id('sessions'),
        /** Who rolled it, whose screen alone throws the dice. */
        userId: v.optional(v.id('users')),
        name: v.string(),
        color: v.optional(v.string()),
        sides: v.number(),
        count: v.number(),
        modifier: v.number(),
        edge: v.optional(v.union(v.literal('advantage'), v.literal('disadvantage'))),
        hidden: v.optional(v.boolean()),
        dice: v.array(v.number()),
        total: v.number(),
    }).index('by_sessionId', ['sessionId']),
    /** The rolls a player set up once, which only they get, see SavedRoll in types.ts and dice.ts. */
    savedRolls: defineTable({
        /** A saved character, or without one the player's token at that one table. */
        owner: v.union(v.id('characters'), v.id('tokens')),
        name: v.string(),
        sides: v.number(),
        count: v.number(),
        modifier: v.number(),
    }).index('by_owner', ['owner']),
    /** The table chat, whispers and handouts of a session, see ChatMessage in types.ts and chat.ts. */
    messages: defineTable({
        sessionId: v.id('sessions'),
        /** Who sent it, so their own show as theirs. */
        userId: v.id('users'),
        /** The player's token, or GM. */
        name: v.string(),
        color: v.optional(v.string()),
        text: v.string(),
        /** The player's token in a whisper or a handout for one player, which only the two see. */
        to: v.optional(v.id('tokens')),
        /** A player's whisper to the GM. */
        toGm: v.optional(v.boolean()),
        toName: v.optional(v.string()),
        toColor: v.optional(v.string()),
        handout: v.boolean(),
        /** A picture sent in the chat or as a handout, deleted with it. */
        storageId: v.optional(v.id('_storage')),
        /** What they did with the loot, said by the app, see say in chat.ts. */
        loot: v.optional(v.boolean()),
    })
        .index('by_sessionId_and_handout', ['sessionId', 'handout'])
        .index('by_storageId', ['storageId']),
    /** The party's gold and at most maxLoot things, one row per session, see loot.ts. */
    loot: defineTable({
        sessionId: v.id('sessions'),
        gold: v.number(),
        things: v.array(
            v.object({
                id: v.string(),
                text: v.string(),
                value: v.optional(v.number()),
                /** None for the party's. The saved character, if it is one, finds its things again. */
                owner: v.optional(v.object({ tokenId: v.id('tokens'), characterId: v.optional(v.id('characters')), name: v.string() })),
            }),
        ),
    }).index('by_sessionId', ['sessionId']),
    /** How often each player did something lately, so a script cannot spam it, see limits.ts. */
    limits: defineTable({
        /** None for the count every anonymous player shares, see spend in limits.ts. */
        userId: v.optional(v.id('users')),
        rate: v.string(),
        count: v.number(),
        /** When the current window of counting began. */
        since: v.number(),
    }).index('by_userId_and_rate', ['userId', 'rate']),
    /** Bugs and ideas sent from the gear, read in the owner's Admin card, see feedback.ts. */
    feedback: defineTable({
        userId: v.id('users'),
        kind: v.union(v.literal('bug'), v.literal('idea')),
        text: v.string(),
        context: whereValidator,
        done: v.boolean(),
    }),
    /**
     * The map pictures uploaded for a session, so each file is deleted once nothing can bring it
     * back, see freeMaps in sessions.ts. Scenarios keep only the storage id.
     */
    mapPictures: defineTable({
        sessionId: v.id('sessions'),
        storageId: v.id('_storage'),
    })
        .index('by_sessionId', ['sessionId'])
        .index('by_storageId', ['storageId']),
    /** The prop library of each game master. */
    pictures: defineTable({
        ownerId: v.id('users'),
        storageId: v.id('_storage'),
        name: v.string(),
        width: v.number(),
        height: v.number(),
        /** The stored file's size, for the storage meter. */
        bytes: v.number(),
        /** The SHA-256 of the file as picked, so the same picture is not stored twice, see findProp. */
        hash: v.string(),
    })
        .index('by_ownerId', ['ownerId'])
        .index('by_ownerId_and_hash', ['ownerId', 'hash'])
        .index('by_storageId', ['storageId']),
    /** The music of each game master, YouTube video ids with a name, see music.ts. */
    music: defineTable({
        ownerId: v.id('users'),
        name: v.string(),
        videoId: v.string(),
    }).index('by_ownerId', ['ownerId']),
    /** The quick sounds of each game master, files of their own, see sounds.ts. */
    sounds: defineTable({
        ownerId: v.id('users'),
        storageId: v.id('_storage'),
        name: v.string(),
    })
        .index('by_ownerId', ['ownerId'])
        .index('by_storageId', ['storageId']),
    /** The monster presets of each game master, stat blocks in Markdown, see presets.ts. */
    presets: defineTable({
        ownerId: v.id('users'),
        name: v.string(),
        markdown: v.string(),
        downs: v.boolean(),
        /** The ring of every monster placed from it. */
        color: v.string(),
        /** A 256 px picture in Convex storage, which monsters placed from it show too. */
        avatar: v.optional(v.string()),
        cutOut: v.optional(cutOutValidator),
        avatarId: v.optional(v.id('_storage')),
    })
        .index('by_ownerId', ['ownerId'])
        .index('by_avatarId', ['avatarId']),
    /**
     * A player's characters, kept for every table they join when signed in with Discord, see
     * characters.ts. An anonymous player keeps none.
     */
    characters: defineTable({
        userId: v.id('users'),
        name: v.string(),
        color: v.string(),
        size: sizeValidator,
        maxHp: v.number(),
        ac: v.number(),
        perception: v.number(),
        initiative: v.optional(v.number()),
        /** A 256 px picture in Convex storage, which every token joined as it shows. */
        avatar: v.optional(v.string()),
        cutOut: v.optional(cutOutValidator),
        avatarId: v.optional(v.id('_storage')),
    })
        .index('by_userId', ['userId'])
        .index('by_avatarId', ['avatarId']),
    /** A player's private notes for a saved character, which only they can read, see notes.ts. */
    notes: defineTable({
        characterId: v.id('characters'),
        text: v.string(),
        /** One higher with every save, so one from another device is noticed. */
        version: v.number(),
    }).index('by_characterId', ['characterId']),
    /** A saved character's summons and companions, which come along to every table, see summons.ts. */
    companions: defineTable({
        characterId: v.id('characters'),
        name: v.string(),
        size: sizeValidator,
        maxHp: v.number(),
        ac: v.number(),
        avatar: v.optional(v.string()),
        cutOut: v.optional(cutOutValidator),
        avatarId: v.optional(v.id('_storage')),
    })
        .index('by_characterId', ['characterId'])
        .index('by_avatarId', ['avatarId']),
});
