import { useState } from 'react';

import type { ChatMessage, Decal, DiceRoll, Drawing, FogSettings, GameSystem, GroupCheck, Initiative, Live, LoggedHit, Loot, Ping, Point, Preset, Scenario, SharedHit, Sound, Spell, Token, Track } from '../types';

import { cleanConditions } from '../content/conditions';
import { byName, listName, tokenName } from '../content/limits';
import { changedLoot } from '../content/loot';
import { videoId } from '../content/music';
import { demoTokens } from '../content/scenarios';
import { demoOgrePreset } from '../content/statBlocks';
import { defaultAccent, ringColours } from '../map/colours';
import { rollDice } from '../map/dice';
import { defaultFogSettings } from '../map/fog';
import { cleanStats, conditionsAt, defaultBlood, downedPool, hitOn, restedOn, undoneOn, type HitStats } from '../map/health';
import { monsterFrom } from '../map/presets';
import { cleanAura } from '../map/size';
import { regridSpots, resizedSpot, spawnSpots } from '../map/spawn';
import { baseName } from '../services/images';
import { checkSound } from '../services/sounds';

/*
 * The table kept in this tab: the demo's, and a saved session's while it is not live, where the GM
 * tries the test players. It answers as Live does, so MapEditor.tsx calls the one interface either
 * way, and keeps the server's rules through the same map/*.ts and content/*.ts code that
 * convex/play.ts runs. Nothing here reaches another screen.
 */

/** A hit with the tokens as they were and the pools it left, so undoHit can take it back. */
interface LocalHit extends LoggedHit
{
    struck: { token: Token; after: HitStats | null; died: boolean }[];
    pools: string[];
}

/** What only the tab's own table does, on top of Live. */
export interface LocalTable extends Live
{
    /** Who stands on the open map: its monsters, and the test players unless the session is live. */
    standing: Token[];
    /** Opens a map: the players start over at its spawn, and the fight and the blood go. */
    reset: (scenario: Scenario) => void;
    /** Puts the tokens back on the cells of the open map's new grid, from the one before. */
    regrid: (from: Scenario['grid']) => void;
    /** One more test player at the spawn point, numbered after the ones there. */
    addPlayer: () => void;
    /** Renames a test player or changes its ring. */
    setPlayer: (tokenId: string, details: Pick<Token, 'name' | 'color'>) => Promise<void>;
}

/** A walk along a path from now, which every screen plays, see setTokens in map/view.ts. */
function walkFromNow(path: Point[]): Pick<Token, 'path' | 'movedAt'>
{
    return { path, movedAt: Date.now() };
}

/**
 * The first "Player n" from n on that no token has. Out here because the React Compiler skips a
 * component that counts up a variable a callback then reads.
 */
function freePlayerName(names: Set<string>, from: number): string
{
    let number = from;

    while (names.has(`Player ${number}`))
        number++;

    return `Player ${number}`;
}

const done = () => Promise.resolve();

/**
 * The table in this tab, see LocalTable. session is the saved session, whose monsters stand on the
 * open map as others, and whose GM colour and game system count here too. The test players stand
 * with them until it is live.
 */
export function useLocalTable(active: Scenario, others: Token[], session?: Live): LocalTable
{
    const [tokens, setTokens] = useState(() => demoTokens(active));
    // Where the players stood on each map they left, by map and by token.
    const [stood, setStood] = useState<Record<string, Record<string, Point>>>({});
    const [frozen, setFrozen] = useState(false);
    const [ping, setPing] = useState<Ping | null>(null);
    const [spell, setSpell] = useState<Spell | null>(null);
    const [lastHit, setLastHit] = useState<SharedHit | null>(null);
    const [decals, setDecals] = useState<Decal[]>([]);
    const [hits, setHits] = useState<LocalHit[]>([]);
    const [fight, setFight] = useState<Initiative | null>(null);
    const [check, setCheck] = useState<GroupCheck | null>(null);
    const [rolls, setRolls] = useState<DiceRoll[]>([]);
    const [chat, setChat] = useState<ChatMessage[]>([]);
    const [loot, setLoot] = useState<Loot>({ gold: 0, things: [] });
    // Each on the map it was drawn on.
    const [drawings, setDrawings] = useState<(Drawing & { scenarioId: string })[]>([]);
    const [fogLook, setFogLook] = useState<FogSettings>(defaultFogSettings);
    const [blood, setBlood] = useState(defaultBlood);
    const [secretSaves, setSecretSaves] = useState(false);
    const [gmColor, setGmColor] = useState(defaultAccent);
    const [privateWhispers, setPrivateWhispers] = useState(false);
    const [system, setSystem] = useState<GameSystem>('5e');
    const [upNext, setUpNext] = useState(false);
    // Starting with the ogre on the demo's map.
    const [presets, setPresets] = useState<Preset[]>(() => [demoOgrePreset]);
    const [tracks, setTracks] = useState<Track[]>([]);
    const [sounds, setSounds] = useState<Sound[]>([]);

    const gm = session ? session.gmColor : gmColor;
    const rules = session ? session.system : system;
    const players = tokens.filter((token) => token.kind === 'player');
    // While the session is live its players are real, so the test players stay off every map.
    const standing = session ? [...(session.live ? [] : players), ...others] : tokens.filter((token) => token.tray !== true);

    const change = (id: string, update: (token: Token) => Token) =>
    {
        setTokens((current) => current.map((token) => (token.id === id ? update(token) : token)));

        return done();
    };

    const hit: Live['hit'] = (ids, kind, amount, halved, attackerId, cast) =>
    {
        const by = standing.find((token) => token.id === attackerId);
        const struck = tokens.filter((token) => ids.includes(token.id)).map((token) => ({ token, ...hitOn(token, kind, amount, halved.includes(token.id)) }));
        const pools = struck.flatMap(({ token: { x, y, size }, died, downed }) =>
            died ? [{ id: crypto.randomUUID(), x, y, size }] : downed ? [{ id: crypto.randomUUID(), x, y, size, scale: downedPool }] : [],
        );

        setLastHit({ at: Date.now(), kind, targets: struck.map(({ token: { x, y, size }, died }) => ({ x, y, size, died })) });

        if (cast)
            setSpell({ ...cast, at: Date.now() });

        setDecals((current) => [...current, ...pools]);
        setTokens((current) =>
            current.flatMap((token) =>
            {
                const entry = struck.find((one) => one.token.id === token.id);

                return entry?.died ? [] : [{ ...token, ...entry?.after }];
            }),
        );

        // Logged only in a fight, as hit in convex/play.ts does.
        if (fight)
        {
            const logged: LocalHit = {
                id: crypto.randomUUID(),
                by: by?.name ?? 'GM',
                color: by?.color ?? gm,
                kind,
                amount,
                targets: struck.map(({ token: { id, name, color }, died }) => ({ name, color, died, half: kind === 'attack' && halved.includes(id) })),
                struck,
                pools: pools.map((pool) => pool.id),
            };

            setHits((current) => [logged, ...current].slice(0, 20));
        }

        return done();
    };

    // The newest hit taken back, as undo in convex/hitLog.ts does.
    const undoHit = () =>
    {
        const [last, ...rest] = hits;

        if (!last)
            return done();

        setDecals((current) => current.filter((decal) => !last.pools.includes(decal.id)));
        setTokens((current) => [
            ...current.map((token) =>
            {
                const entry = last.struck.find((one) => one.token.id === token.id);
                const before: HitStats | null = entry?.after ? { hp: entry.token.hp ?? 0, tempHp: entry.token.tempHp ?? 0, conditions: entry.token.conditions } : null;
                const back = entry?.after && before ? undoneOn(token, before, entry.after) : null;

                return back ? { ...token, ...back } : token;
            }),
            ...last.struck.filter(({ token, died }) => died && !current.some((other) => other.id === token.id)).map(({ token }) => token),
        ]);
        setHits(rest);

        return done();
    };

    return {
        sessionId: '',
        played: false,
        joined: false,
        live: false,
        frozen,
        password: '',
        activeScenarioId: active.id,
        tokens,
        standing,
        joinPath: '',
        start: done,
        resume: done,
        end: () => Promise.resolve('closed' as const),
        open: done,
        freeze: (on) =>
        {
            setFrozen(on);

            return done();
        },
        move: (id, to, path) => change(id, (token) => ({ ...token, ...to, ...(path ? walkFromNow(path) : {}) })),
        kick: (id) =>
        {
            // Back to the party, like those of an anonymous player, see releaseLoot in convex/loot.ts.
            setLoot((current) => ({ ...current, things: current.things.map((thing) => (thing.owner?.tokenId === id ? { ...thing, owner: undefined } : thing)) }));
            setTokens((current) => current.filter((token) => token.id !== id));

            return done();
        },
        monsters: tokens.filter((token) => token.kind === 'npc').map((token) => ({ ...token, scenarioId: active.id })),
        // The tab's tokens are the open map's, so a drop only lands there.
        placeMonster: (presetId, scenarioId, at, stack) =>
        {
            const preset = presets.find((other) => other.id === presetId);

            if (preset && scenarioId === active.id)
            {
                setTokens((current) => [
                    ...current,
                    {
                        id: crypto.randomUUID(),
                        presetId,
                        ...monsterFrom(preset, active, at ?? active.spawn, new Set(current.map((token) => token.name)), stack ? [] : current.filter((token) => token.tray !== true)),
                        tray: at ? undefined : true,
                    },
                ]);
            }

            return done();
        },
        setMonster: (id, { name, color, downs }) => change(id, (token) => ({ ...token, name: tokenName(name) || token.name, color, downs: downs || undefined })),
        hide: (id, hidden) => change(id, (token) => ({ ...token, hidden })),
        stage: (id, at, hidden) => change(id, (token) => ({ ...token, ...at, path: undefined, movedAt: undefined, tray: at ? undefined : true, hidden: at ? hidden : true })),
        removeMonster: (id) =>
        {
            setTokens((current) => current.filter((token) => token.id !== id));

            return done();
        },
        setStats: (id, stats) =>
        {
            const clean = cleanStats(stats);

            return change(id, (token) => ({ ...token, ...clean, initiative: clean.initiative, elevation: clean.elevation, conditions: conditionsAt(token.conditions, clean.hp) }));
        },
        setConditions: (id, conditions) => change(id, (token) => ({ ...token, conditions: cleanConditions(rules, conditions) })),
        setAura: (id, feet) => change(id, (token) => ({ ...token, aura: cleanAura(feet) })),
        setSize: (id, size) => change(id, (token) => ({ ...token, size, ...resizedSpot(active, token, size, standing) })),
        lastHit,
        hit,
        hitLog: hits,
        undoHit,
        decals,
        clearDecals: () =>
        {
            setDecals([]);

            return done();
        },
        rest: (tokenId) =>
        {
            setTokens((current) => current.map((token) => (token.kind === 'player' && !token.summonOf && (!tokenId || token.id === tokenId) ? { ...token, ...restedOn(token) } : token)));

            return done();
        },
        fog: null,
        saveFog: done,
        resetFog: done,
        ping,
        sendPing: (at, call) =>
        {
            setPing({ ...at, color: gm, at: Date.now(), call });

            return done();
        },
        spell,
        cast: (mark, element) =>
        {
            setSpell({ ...mark, element, at: Date.now() });

            return done();
        },
        drafts: [],
        draw: done,
        marks: [],
        mark: done,
        drawings: drawings.filter((drawing) => drawing.scenarioId === active.id),
        drawLine: (key, points, pen) =>
        {
            setDrawings((current) => [...current.filter((drawing) => drawing.id !== key), { id: key, points, ...pen, erasable: true, scenarioId: active.id }]);

            return done();
        },
        eraseDrawings: (ids) =>
        {
            setDrawings((current) => current.filter((drawing) => !ids.includes(drawing.id)));

            return done();
        },
        fogLook,
        setFogLook: (look) =>
        {
            setFogLook(look);

            return done();
        },
        blood,
        setBlood: (next) =>
        {
            setBlood(next);

            return done();
        },
        secretSaves,
        setSecretSaves: (secret) =>
        {
            setSecretSaves(secret);

            return done();
        },
        gmColor,
        setGmColor: (color) =>
        {
            setGmColor(color);

            return done();
        },
        privateWhispers,
        setPrivateWhispers: (secret) =>
        {
            setPrivateWhispers(secret);

            return done();
        },
        notesRead: [],
        readNote: done,
        system,
        setSystem: (next) =>
        {
            setSystem(next);

            return done();
        },
        initiative: fight,
        setInitiative: (next) =>
        {
            setFight(next);

            if (!next)
                setHits([]);

            return done();
        },
        // Nobody can answer it here, but the GM can still try the panel.
        check,
        setCheck: (next) =>
        {
            setCheck(next && { ...next, rolls: [] });

            return done();
        },
        rolls,
        roll: (ask) =>
        {
            const rolled = rollDice(ask, Math.random);

            setRolls((current) => [{ id: crypto.randomUUID(), name: 'GM', mine: true, ...ask, ...rolled }, ...current].slice(0, 20));

            return Promise.resolve(rolled);
        },
        chat,
        sendChat: (message) =>
        {
            const to = message.to ? tokens.find((token) => token.id === message.to) : undefined;
            const picture = message.handout && message.picture ? URL.createObjectURL(message.picture) : undefined;

            setChat((current) => [...current, { id: crypto.randomUUID(), name: 'GM', color: gm, byGm: true, text: message.text.trim(), to: message.to, toName: to?.name, toColor: to?.color, handout: message.handout === true, picture, mine: true }].slice(-50));

            return done();
        },
        deleteChat: (id) =>
        {
            setChat((current) => current.filter((message) => message.id !== id));

            return done();
        },
        loot,
        // As the GM, and said in the chat, as convex/loot.ts does.
        changeLoot: (change) =>
        {
            const to = 'to' in change ? tokens.find((token) => token.id === change.to) : undefined;
            const changed = changedLoot(loot, change, { actor: null, to: to && { tokenId: to.id, name: to.name }, id: crypto.randomUUID() });

            if (typeof changed === 'string')
                return Promise.reject(new Error(changed));

            const { gold, things, said } = changed;

            setLoot({ gold, things });

            if (said)
                setChat((current) => [...current, { id: crypto.randomUUID(), name: 'GM', color: gm, byGm: true, text: said, handout: false, mine: true, loot: true }].slice(-50));

            return done();
        },
        upNext,
        setUpNext: (on) =>
        {
            setUpNext(on);

            return done();
        },
        presets,
        savePreset: async (preset, picture, id) =>
        {
            const avatar = picture ? URL.createObjectURL(picture) : undefined;
            const saved = id ?? crypto.randomUUID();

            setPresets((current) =>
            {
                const was = current.find((other) => other.id === saved);
                const next = { ...preset, id: saved, avatar: avatar ?? was?.avatar, cutOut: avatar ? preset.cutOut : (preset.cutOut ?? was?.cutOut) };

                return (was ? current.map((other) => (other.id === saved ? next : other)) : [...current, next]).sort(byName);
            });

            if (avatar || preset.cutOut)
                setTokens((current) => current.map((token) => (token.presetId === saved ? { ...token, avatar: avatar ?? token.avatar, cutOut: preset.cutOut } : token)));

            return saved;
        },
        removePreset: (id) =>
        {
            setPresets((current) => current.filter((preset) => preset.id !== id));
            setTokens((current) => current.map((token) => (token.presetId === id ? { ...token, presetId: undefined, avatar: undefined } : token)));

            return done();
        },
        tracks,
        // Checked and sorted the way convex/music.ts does.
        saveTrack: async ({ name, link }, id) =>
        {
            const linked = videoId(link);

            if (!linked)
                throw new Error('That is not a YouTube video link.');

            const track = { id: id ?? crypto.randomUUID(), name: listName(name) || 'Music', videoId: linked };

            setTracks((current) => [...current.filter((other) => other.id !== track.id), track].sort(byName));
        },
        removeTrack: (id) =>
        {
            setTracks((current) => current.filter((track) => track.id !== id));

            return done();
        },
        sounds,
        // Stays in this tab as a local address, like the demo's pictures.
        addSound: async (file) =>
        {
            await checkSound(file);

            const sound = { id: crypto.randomUUID(), name: listName(baseName(file)) || 'Sound', src: URL.createObjectURL(file) };

            setSounds((current) => [...current, sound].sort(byName));
        },
        removeSound: (id) =>
        {
            setSounds((current) => current.filter((sound) => sound.id !== id));

            return done();
        },
        // Every player goes back where they stood on the map, or to its spawn point the first time, and
        // keeps their numbers, as respawn in convex/play.ts does live.
        reset: (scenario) =>
        {
            const left = { ...stood, [active.id]: Object.fromEntries(players.map(({ id, x, y }) => [id, { x, y }])) };

            setStood(left);
            setTokens((current) => demoTokens(scenario, current.filter((token) => token.kind === 'player'), left[scenario.id]));
            setDecals([]);
            setFight(null);
        },
        regrid: (from) =>
            setTokens((current) =>
            {
                const here = current.filter((token) => token.tray !== true);
                const spots = regridSpots(active, here, from);

                return current.map((token) => (here.includes(token) ? { ...token, ...spots[here.indexOf(token)], path: undefined, movedAt: undefined } : token));
            }),
        addPlayer: () =>
        {
            const name = freePlayerName(new Set(tokens.map((token) => token.name)), players.length + 1);

            setTokens((current) => [
                ...current,
                {
                    id: crypto.randomUUID(),
                    kind: 'player',
                    name,
                    color: ringColours[players.length % ringColours.length],
                    size: 'medium',
                    speed: 30,
                    hp: 20,
                    maxHp: 20,
                    tempHp: 0,
                    ac: 12,
                    perception: 10,
                    ...spawnSpots(active, [{ size: 'medium' }], standing)[0],
                },
            ]);
        },
        setPlayer: (id, { name, color }) => change(id, (token) => ({ ...token, name: tokenName(name) || token.name, color })),
    };
}
