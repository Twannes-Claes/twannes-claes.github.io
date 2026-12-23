import { getAuthUserId } from '@convex-dev/auth/server';
import { ConvexError, v } from 'convex/values';

import type { Decal, Draft, Drawing, Grid, Initiative, PlayerFight, Point, Scenario, SharedHit, SharedMark, Spell, Token } from '../types';
import { cleanConditions, isSave } from '../content/conditions';
import { capitalised, listName, maxPlayers, maxSummons, tokenName } from '../content/limits';
import { colourPattern, defaultAccent } from '../map/colours';
import { cleanCutOut } from '../map/cutOut';
import { maxDrawingPoints, maxDrawings, penWidths } from '../map/drawings';
import { distance } from '../map/geometry';
import { cleanStats, conditionsAt, downedPool, hitOn, mayHurt, restedOn, withoutNumbers, withoutSaves } from '../map/health';
import { cleanFight, cleanRoll, hasRolled, nextTurn, upNext, withRoll } from '../map/initiative';
import { pathBlocked } from '../map/path';
import { monsterFrom } from '../map/presets';
import { cellsAcross, cleanAura, ridesOn } from '../map/size';
import { arrivalSpots, regridSpots, resizedSpot, spawnSpots } from '../map/spawn';
import { startWalk } from '../map/walk';

import { internal } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';
import { internalMutation, mutation, query, type MutationCtx, type QueryCtx } from './_generated/server';
import { changeSession, requireHost, requireSession, requireUser, touch } from './access';
import { changeCharacter, changePicture, saveCharacter } from './characters';
import { copyMaps } from './copies';
import { clearRolls } from './dice';
import { clearHitLog, logHit, standing } from './hitLog';
import { limit, spend } from './limits';
import { claimLoot, releaseLoot } from './loot';
import { bloodSettingsValidator, conditionValidator, cutOutValidator, fogSettingsValidator, initiativeValidator, markKindValidator, sizeValidator } from './schema';
import { dropSession } from './sessions';
import { refreshSight, shownTo, tokensOf, tokensOn } from './sight';
import { bringCompanions, controllerOf, dropSummonsOf, summonsOf } from './summons';
import { dropFile, dropShared } from './usage';
import { storedPicture } from './pictures';

/*
 * A session being played, see "Playing a session" in PLAN.md. The host starts it with a
 * password, players join with it from their phone, signed in anonymously, and every screen
 * follows the tokens live. Tokens are placed here, on the server, so two players joining at once
 * never get the same cell.
 */

/** A walk longer than this is not something anyone drew by hand. */
const maxPathPoints = 1000;

/** Monsters and NPCs in one session, on all its maps. With the players it stays under tokensOf's 200. */
export const maxMonsters = 150;

/** A 256 px WebP avatar from services/images.ts is about 20 KB. */
export const maxAvatarBytes = 512 * 1024;
/** A 400 by 300 cell map at two samples per cell, eight samples to a byte, see packSeen in map/fog.ts. */
const maxFogBytes = 64 * 1024;

/**
 * Whether a point is on the scenario, give or take two cells: a big creature's middle can stand
 * past a ragged edge of the grid. Also false for NaN and Infinity, which validators let through.
 */
function onScenario({ width, height, grid }: Scenario, { x, y }: Point): boolean
{
    const margin = grid.size * 2;

    return x >= -margin && y >= -margin && x <= width + margin && y <= height + margin;
}

export async function sessionOf(ctx: QueryCtx, sessionId: Id<'sessions'>): Promise<Doc<'sessions'>>
{
    const session = await ctx.db.get('sessions', sessionId);

    if (!session)
        throw new ConvexError('That session does not exist.');

    return session;
}

/**
 * Whether a ruler, area or spell starting or ending at these points lands on a token its maker
 * gets and the other players do not, so sharing it would give the token away, see marks and spell.
 * maker is a player's own token, or null for the GM, who gets every token.
 */
async function givesAway(ctx: QueryCtx, sessionId: Id<'sessions'>, scenarioId: string, points: Point[], maker: Id<'tokens'> | null): Promise<boolean>
{
    const unseen = (await tokensOn(ctx, sessionId, scenarioId)).filter((token) => !shownTo(token, null) && (maker === null || shownTo(token, maker)));
    // The map is big, and a ruler asks with every cell, so it is only read when it matters.
    const scenario = unseen.length > 0 ? await scenarioOf(ctx, sessionId, scenarioId) : null;

    return scenario !== null && !scenario.noSpawn && unseen.some((token) => points.some((point) => distance(point, token) <= (scenario.grid.size * cellsAcross(token.size)) / 2));
}

/**
 * What changes often at a live table: the fight, the group check and the notes read. Kept off the
 * session, which every query at the table reads, so a turn ending only reruns status.
 */
function stateOf(ctx: QueryCtx, sessionId: Id<'sessions'>)
{
    return ctx.db
        .query('tableState')
        .withIndex('by_sessionId', (q) => q.eq('sessionId', sessionId))
        .unique();
}

/** The fight on the map being played, if there is one. */
export async function fightOf(ctx: QueryCtx, sessionId: Id<'sessions'>): Promise<Initiative | undefined>
{
    return (await stateOf(ctx, sessionId))?.initiative;
}

/** Changes the table's state, see stateOf. An undefined field is cleared. */
export async function setState(ctx: MutationCtx, sessionId: Id<'sessions'>, change: Partial<Pick<Doc<'tableState'>, 'initiative' | 'check' | 'notesRead'>>)
{
    const doc = await stateOf(ctx, sessionId);

    if (doc)
        await ctx.db.patch('tableState', doc._id, change);
    else
        await ctx.db.insert('tableState', { sessionId, ...change });

}

/** The token whose turn it is, also one off the map. */
function turnTokenOf(ctx: QueryCtx, fight: Initiative)
{
    const turnId = fight.turn ? ctx.db.normalizeId('tokens', fight.turn) : null;

    return turnId ? ctx.db.get('tokens', turnId) : null;
}

/** Whether a token is a player's own or one of their companions. */
function belongsTo(token: Doc<'tokens'> | null | undefined, ownerId: Id<'tokens'>): boolean
{
    return token?._id === ownerId || token?.summonOf === ownerId;
}

/**
 * A player held by the fight: everyone while the rolls come in, then all but whose turn it is. On
 * their companion's turn they play all their tokens too, see Summons and companions in PLAN.md.
 */
async function waitsTurn(ctx: QueryCtx, fight: Initiative | undefined, ownerId: Id<'tokens'>): Promise<boolean>
{
    if (!fight?.begun)
        return fight !== undefined;

    // Without a roll by Begin, a player sits the fight out and moves freely.
    return hasRolled(fight, ownerId) && !belongsTo(await turnTokenOf(ctx, fight), ownerId);
}

/**
 * Refuses a player's token moving while the GM pauses the table or it is not their turn: moves,
 * and summons called or sent off in summons.ts, which are moves too. Those, with calling, may also
 * go before the turns begin, once the player's own roll is in for the companion to take.
 */
export async function requireTurn(ctx: QueryCtx, session: Doc<'sessions'>, ownerId: Id<'tokens'>, calling = false)
{
    if (session.live !== true || session.frozen === true)
        throw new ConvexError('Movement is paused by the GM.');

    const fight = await fightOf(ctx, session._id);

    if (calling && fight?.begun === false && hasRolled(fight, ownerId))
        return;

    if (await waitsTurn(ctx, fight, ownerId))
        throw new ConvexError('Wait for your turn.');

}

/** The token kept for a player, also while they are away. Only for coming back, see ownToken. */
function keptToken(ctx: QueryCtx, sessionId: Id<'sessions'>, userId: Id<'users'>)
{
    return ctx.db
        .query('tokens')
        .withIndex('by_sessionId_and_userId', (q) => q.eq('sessionId', sessionId).eq('userId', userId))
        .unique();
}

/**
 * The token of a player at the table, which every call of theirs asks for. Null while the table is
 * closed, and after Continue until they give the password again, so they reach nothing of it.
 */
export async function ownToken(ctx: QueryCtx, sessionId: Id<'sessions'>, userId: Id<'users'>)
{
    if ((await ctx.db.get('sessions', sessionId))?.live !== true)
        return null;

    const token = await keptToken(ctx, sessionId, userId);

    return token?.away === true ? null : token;
}

export async function scenarioOf(ctx: QueryCtx, sessionId: Id<'sessions'>, scenarioId: string): Promise<Scenario | null>
{
    const doc = await ctx.db
        .query('scenarios')
        .withIndex('by_sessionId_and_scenario_id', (q) =>
            q.eq('sessionId', sessionId).eq('scenario.id', scenarioId),
        )
        .unique();

    return doc ? doc.scenario : null;
}

function fogOf(ctx: QueryCtx, sessionId: Id<'sessions'>, scenarioId: string)
{
    return ctx.db
        .query('fog')
        .withIndex('by_sessionId_and_scenarioId', (q) => q.eq('sessionId', sessionId).eq('scenarioId', scenarioId))
        .unique();
}

/** Forgets what was seen of a map. A new epoch, so every screen forgets too, see SharedFog. */
function forgetFog(ctx: MutationCtx, doc: Doc<'fog'>)
{
    return ctx.db.patch('fog', doc._id, { epoch: doc.epoch + 1, seen: new ArrayBuffer(doc.seen.byteLength) });
}

/**
 * The session, for its host or, while the table is open, a player who joined it. Null for anyone
 * else, and for a session that is gone: the pages follow these queries live, so they show a message rather than fail.
 */
export async function memberOf(ctx: QueryCtx, sessionId: Id<'sessions'>): Promise<Doc<'sessions'> | null>
{
    const userId = await getAuthUserId(ctx);
    const session = await ctx.db.get('sessions', sessionId);

    if (!userId || !session)
        return null;

    return session.ownerId === userId || (await ownToken(ctx, sessionId, userId)) ? session : null;
}

/** Maps a token remembers where it stood on, the last ones it left. A session holds no more, see sessions.ts. */
const maxStood = 100;

/** Where a token stood on each map, with the one it is on now. */
function stoodOf(token: Doc<'tokens'>)
{
    const { scenarioId, x, y } = token;

    return [...(token.stood ?? []).filter((spot) => spot.scenarioId !== scenarioId), { scenarioId, x, y }].slice(-maxStood);
}

/**
 * Sends every player to a scenario, back where they stood on it or around its spawn point the first
 * time, see arrivalSpots in map/spawn.ts. Monsters stay on their own map.
 */
async function respawn(ctx: MutationCtx, session: Doc<'sessions'>, scenarioId: string)
{
    const scenario = await scenarioOf(ctx, session._id, scenarioId);

    if (!scenario)
        throw new ConvexError('That map is not saved yet. Wait for Saved and try again.');

    // Who is away comes to it when they are back, see comeBack.
    const tokens = (await tokensOf(ctx, session._id)).filter((token) => token.away !== true);
    // Summons waiting off the map come along to it, still off.
    const players = tokens.filter((token) => token.kind === 'player' && token.tray !== true);
    const monsters = tokens.filter((token) => token.kind === 'npc' && token.scenarioId === scenarioId && token.tray !== true);
    const arriving = players.map((player) => ({ ...mapped(player), stood: stoodOf(player).find((spot) => spot.scenarioId === scenarioId) }));
    const spots = arrivalSpots(scenario, arriving, monsters);

    for (const summon of tokens.filter((token) => token.kind === 'player' && token.tray === true))
        await ctx.db.patch('tokens', summon._id, { scenarioId });


    for (const [index, player] of players.entries())
    {
        await ctx.db.patch('tokens', player._id, {
            scenarioId,
            ...spots[index],
            stood: stoodOf(player),
            path: undefined,
            movedAt: undefined,
        });
    }

    // A fight stays on the map it was fought on.
    await ctx.db.patch('sessions', session._id, { activeScenarioId: scenarioId });
    await setState(ctx, session._id, { initiative: undefined });
    await clearHitLog(ctx, session._id);
    await refreshSight(ctx, session._id, scenario);
}

/**
 * Puts every token on a map back on its cells after the editor saved a new grid for it, see
 * regridSpots, players and monsters not yet shown alike, played or not, and the spots players left
 * on it. The caller refreshes sight.
 */
export async function regrid(ctx: MutationCtx, sessionId: Id<'sessions'>, scenario: Scenario, from: Grid)
{
    const tokens = await tokensOf(ctx, sessionId);
    const here = tokens.filter((token) => token.scenarioId === scenario.id && token.tray !== true);
    const spots = regridSpots(scenario, here, from);

    for (const [index, token] of here.entries())
    {
        const { x, y } = spots[index];

        if (x !== token.x || y !== token.y)
            await ctx.db.patch('tokens', token._id, { x, y, path: undefined, movedAt: undefined, leavingUntil: undefined });

    }

    for (const { _id, size, stood } of tokens)
    {
        if (stood?.some((spot) => spot.scenarioId === scenario.id))
            await ctx.db.patch('tokens', _id, { stood: stood.map((spot) => (spot.scenarioId === scenario.id ? { ...spot, ...regridSpots(scenario, [{ ...spot, size }], from)[0] } : spot)) });

    }
}

/**
 * A fight as a phone or the Player view hears of it, see PlayerFight: a turn names its token only
 * when they get that token. Null while there is none.
 */
async function fightFor(ctx: QueryCtx, session: Doc<'sessions'>, fight: Initiative | undefined, mine: Id<'tokens'> | null): Promise<PlayerFight | null>
{
    if (!fight || !session.activeScenarioId)
        return null;

    // Only the token whose turn it is, so a move elsewhere does not rerun this on every screen.
    const turnToken = await turnTokenOf(ctx, fight);
    const current = turnToken && turnToken.sessionId === session._id && turnToken.scenarioId === session.activeScenarioId && turnToken.tray !== true && turnToken.away !== true ? turnToken : null;
    const here = mine !== null && session.upNext === true ? await tokensOn(ctx, session._id, session.activeScenarioId) : [];
    const next = upNext(fight, (id) => here.some((token) => token._id === id));

    return {
        begun: fight.begun,
        rolled: mine !== null && hasRolled(fight, mine),
        turn: current ? (shownTo(current, mine) ? current._id : 'enemy') : null,
        yours: mine !== null && belongsTo(turnToken, mine),
        upNext: mine !== null && next !== null && belongsTo(here.find((token) => token._id === next), mine),
    };
}

/**
 * Where a session stands, for its host and for a phone that opened the join link: whether it is
 * live, and the caller's own token. The password only goes to the host. Null for a link to a
 * session that is gone, which the page says rather than fails on.
 */
export const status = query({
    args: { sessionId: v.string() },
    handler: async (ctx, args) =>
    {
        const userId = await getAuthUserId(ctx);
        const sessionId = ctx.db.normalizeId('sessions', args.sessionId);
        const session = sessionId ? await ctx.db.get('sessions', sessionId) : null;

        if (!userId || !sessionId || !session)
            return null;

        const host = session.ownerId === userId;
        const mine = await ownToken(ctx, sessionId, userId);
        const state = await stateOf(ctx, sessionId);
        const check = state?.check;

        return {
            sessionId,
            name: capitalised(session.name),
            host,
            played: session.played === true,
            joined: session.joined === true,
            live: session.live === true,
            frozen: session.frozen === true,
            activeScenarioId: session.activeScenarioId ?? null,
            mine: mine ? mine._id : null,
            // Only a saved one, for its notes, see notes.ts.
            characterId: mine?.characterId ?? null,
            kicked: session.kicked?.includes(userId) === true,
            fogLook: session.fogLook ?? null,
            blood: session.blood ?? null,
            secretSaves: session.secretSaves === true,
            gmColor: gmColorOf(session),
            privateWhispers: session.privateWhispers === true,
            system: session.system ?? '5e',
            upNext: session.upNext === true,
            // The whole fight only for the GM view; everyone else hears only what concerns them.
            initiative: host ? (state?.initiative ?? null) : null,
            fight: await fightFor(ctx, session, state?.initiative, mine?._id ?? null),
            // Like the fight: the numbers only for the GM, an asked phone hears what to roll.
            check: host ? (check ?? null) : null,
            playerCheck:
                mine && check && check.asked.includes(mine._id)
                    ? { text: check.text, rolled: check.rolls.some((entry) => entry.tokenId === mine._id) }
                    : null,
            password: host ? (session.password ?? '') : null,
            notesRead: host ? (state?.notesRead ?? []) : [],
        };
    },
});

/**
 * The map being played, for players. Their host has it open in the editor already. Without the
 * props the GM hides, so the dev tools on a phone show nothing the table does not, and without the
 * GM's notes and the map's music, which only the host ever gets, see Scenario in types.ts.
 */
export const scenario = query({
    args: { sessionId: v.id('sessions') },
    handler: async (ctx, { sessionId }) =>
    {
        const session = await memberOf(ctx, sessionId);
        const scenario = session && session.activeScenarioId ? await scenarioOf(ctx, sessionId, session.activeScenarioId) : null;

        return scenario && { ...scenario, notes: undefined, music: undefined, musicVolume: undefined, musicMuted: undefined, props: scenario.props.filter((prop) => prop.hidden !== true) };
    },
});

/**
 * The tokens on the map being played, live on every screen. Null for anyone not at the table.
 * Players only get what shownTo in sight.ts lets them see, so the dev tools on a phone show
 * nothing the table does not; the host gets them all, for the GM view. The same goes for the
 * numbers: a player gets their own token's, and of the rest only how hurt each looks. With asPlayer
 * the host gets what players get, for the Player view on the table screen, see PlayerView.tsx.
 * On a map without a spawn point a phone gets only its own token, for its Me page.
 */
export const tokens = query({
    args: { sessionId: v.id('sessions'), asPlayer: v.optional(v.boolean()) },
    handler: async (ctx, { sessionId, asPlayer }): Promise<Token[] | null> =>
    {
        const session = await memberOf(ctx, sessionId);

        if (!session)
            return null;

        const userId = await getAuthUserId(ctx);
        const host = session.ownerId === userId && asPlayer !== true;

        if (!session.activeScenarioId)
            return [];

        const here = await tokensOn(ctx, sessionId, session.activeScenarioId);
        const mine = here.find((token) => userId !== null && token.userId === userId);
        const hideSaves = !host && session.secretSaves === true;

        return here
            .filter((token) => host || (session.mapOnly === true ? token._id === mine?._id : shownTo(token, mine?._id ?? null)))
            .map((doc) =>
            {
                // Only the host can open a stat block, so only the host hears which.
                const token = { ...tokenOf(doc), presetId: host ? doc.presetId : undefined };
                const own = doc.userId === userId || (mine !== undefined && doc.summonOf === mine._id);

                const shown = host || own ? token : withoutNumbers(token);

                return hideSaves ? withoutSaves(shown) : shown;
            });
    },
});

/** A token as the host's screen gets it, everything but its storage and bookkeeping. */
export function tokenOf(doc: Doc<'tokens'>): Token
{
    const { kind, name, color, size, speed, avatar, cutOut, x, y, path, movedAt, hidden, tray, conditions, elevation, aura } = doc;
    const { hp, maxHp, tempHp, ac, perception, initiative, downs, presetId } = doc;

    return {
        id: doc._id,
        kind,
        // Always shown with a capital, also a name saved before tokenName gave it one.
        name: capitalised(name),
        color,
        size,
        speed,
        avatar,
        cutOut,
        x,
        y,
        path,
        movedAt,
        hidden,
        tray,
        hp,
        maxHp,
        tempHp,
        ac,
        perception,
        initiative,
        conditions,
        elevation,
        aura,
        downs,
        presetId,
        summonOf: doc.summonOf,
    };
}

/**
 * Every monster of a session on all its maps, for its host: Edit and the GM view show a map's own
 * whether the session runs or not, see placeMonster. None once the session is gone, as closing a
 * game nobody joined deletes it under the open editor.
 */
export const monsters = query({
    args: { sessionId: v.id('sessions') },
    handler: async (ctx, { sessionId }) =>
    {
        await requireHost(ctx);

        if (!(await ctx.db.get('sessions', sessionId)))
            return [];

        await requireSession(ctx, sessionId);

        return (await tokensOf(ctx, sessionId))
            .filter((doc) => doc.kind === 'npc')
            .map((doc) => ({ ...tokenOf(doc), scenarioId: doc.scenarioId }));
    },
});

/** The token, for the game master or the player it belongs to, a summon's too. Throws for anyone else. */
async function requireControl(ctx: MutationCtx, tokenId: Id<'tokens'>)
{
    const userId = await requireUser(ctx);
    const token = await ctx.db.get('tokens', tokenId);

    if (!token || token.away)
        throw new ConvexError('That token is gone.');

    const session = await sessionOf(ctx, token.sessionId);

    if (session.ownerId !== userId && !(await controllerOf(ctx, token, userId)))
        throw new ConvexError('That is not your token.');

    if (session.ownerId === userId)
        await touch(ctx, session);

    return { userId, token, session };
}

/**
 * The game master sets any token's numbers, a player only their own, in the open: at a real
 * table they keep their own sheet too. Taken as given, see cleanStats in map/health.ts.
 */
export const setStats = mutation({
    args: {
        tokenId: v.id('tokens'),
        hp: v.number(),
        maxHp: v.number(),
        tempHp: v.number(),
        ac: v.number(),
        perception: v.number(),
        initiative: v.optional(v.number()),
        elevation: v.optional(v.number()),
    },
    handler: async (ctx, { tokenId, ...stats }) =>
    {
        const { token } = await requireControl(ctx, tokenId);
        const clean = cleanStats(stats);

        // An initiative bonus or a height left out is cleared, as the field was emptied.
        await ctx.db.patch('tokens', tokenId, { ...clean, initiative: clean.initiative, elevation: clean.elevation, conditions: conditionsAt(token.conditions, clean.hp) });

        return null;
    },
});

/**
 * The game master sets any token's conditions, a player only their own, kept to the session's
 * list, see cleanConditions in content/conditions.ts.
 */
export const setConditions = mutation({
    args: { tokenId: v.id('tokens'), conditions: v.array(conditionValidator) },
    handler: async (ctx, { tokenId, conditions }) =>
    {
        const { userId, token, session } = await requireControl(ctx, tokenId);

        // A player who cannot see their death saves keeps the ones the GM set.
        const kept = session.ownerId !== userId && session.secretSaves === true ? (token.conditions ?? []).filter(isSave) : [];
        const sent = conditions.slice(0, 50).filter((condition) => kept.length === 0 || !isSave(condition));

        await ctx.db.patch('tokens', tokenId, { conditions: cleanConditions(session.system ?? '5e', [...kept, ...sent]) });

        return null;
    },
});

/** The game master sets the aura around any token, a player only their own and their summons'. 0 takes it off. */
export const setAura = mutation({
    args: { tokenId: v.id('tokens'), feet: v.number() },
    handler: async (ctx, { tokenId, feet }) =>
    {
        await requireControl(ctx, tokenId);
        await ctx.db.patch('tokens', tokenId, { aura: cleanAura(feet) });

        return null;
    },
});

/** A token document as the shared map code reads it, see resizedSpot in map/spawn.ts. */
export function mapped(doc: Doc<'tokens'>)
{
    return { id: doc._id as string, x: doc.x, y: doc.y, size: doc.size, summonOf: doc.summonOf as string | undefined };
}

/**
 * A token's name, ring and size, and how its picture sticks out when that changed. A new size moves it to the nearest room for its new footprint, or
 * grows it where it stands, see resizedSpot in map/spawn.ts. Its companions share its ring, and the
 * loot says its name.
 */
export async function showLook(ctx: MutationCtx, token: Doc<'tokens'>, { name, color, size, cutOut }: Pick<Token, 'name' | 'color' | 'size' | 'cutOut'>)
{
    const scenario = size !== token.size ? await scenarioOf(ctx, token.sessionId, token.scenarioId) : null;
    const at = scenario ? resizedSpot(scenario, mapped(token), size, (await tokensOn(ctx, token.sessionId, token.scenarioId)).map(mapped)) : null;

    await ctx.db.patch('tokens', token._id, { name, color, size, ...(cutOut && { cutOut }), ...at });

    if (scenario)
        await refreshSight(ctx, token.sessionId, scenario);

    if (token.kind !== 'player' || token.summonOf)
        return;

    for (const summon of await summonsOf(ctx, token._id))
        await ctx.db.patch('tokens', summon._id, { color });

    await claimLoot(ctx, token.sessionId, token.characterId, token._id, name);
}

/**
 * A player changes how they look at the table. A saved character changes with it, and its tokens at
 * other tables, see changeCharacter in characters.ts.
 */
export const setLook = mutation({
    args: { sessionId: v.id('sessions'), name: v.string(), color: v.string(), size: sizeValidator, cutOut: v.optional(cutOutValidator) },
    handler: async (ctx, { sessionId, name, color, size, cutOut }) =>
    {
        const userId = await requireUser(ctx);
        const own = await ownToken(ctx, sessionId, userId);
        const look = { name: tokenName(name), color, size, ...cleanCutOut(cutOut) };

        if (!own)
            throw new ConvexError('Join the table first.');

        if (!look.name)
            throw new ConvexError('Your character needs a name.');

        if (!colourPattern.test(color))
            throw new ConvexError('Pick a ring colour.');

        await limit(ctx, userId, 'make');

        const character = own.characterId ? await ctx.db.get('characters', own.characterId) : null;

        if (character?.userId === userId)
            await changeCharacter(ctx, character, look);
        else
            await showLook(ctx, own, look);

        return null;
    },
});

/**
 * The game master sets any token's size, a player only their own and their summons'. Only for
 * this table, as a spell may have done it: the saved character stays as it was, see setLook.
 */
export const setSize = mutation({
    args: { tokenId: v.id('tokens'), size: sizeValidator },
    handler: async (ctx, { tokenId, size }) =>
    {
        const { token } = await requireControl(ctx, tokenId);

        await showLook(ctx, token, { name: token.name, color: token.color, size });

        return null;
    },
});

/** Wrong passwords a session takes in a minute before it takes no more tries until it is over. */
const maxMisses = 10;
const missWindow = 60 * 1000;

/**
 * Whether a password opens a live session, counting the wrong ones. The count is per session, not
 * per player, since anyone can sign in anonymously as many players as they like. Past maxMisses
 * every try is refused for the rest of the minute, the right password too, so guessing runs at
 * ten a minute at most. A wrong password returns false rather than throwing, which would undo the
 * count.
 */
async function tryPassword(ctx: MutationCtx, session: Doc<'sessions'>, password: string): Promise<boolean>
{
    const guesses = await ctx.db
        .query('guesses')
        .withIndex('by_sessionId', (q) => q.eq('sessionId', session._id))
        .unique();
    const now = Date.now();
    const counting = guesses !== null && guesses.since > now - missWindow;

    if (counting && guesses.misses >= maxMisses)
        throw new ConvexError('Too many wrong passwords. Wait a minute and try again.');

    if (session.live === true && password.trim() === session.password)
        return true;

    if (!guesses)
        await ctx.db.insert('guesses', { sessionId: session._id, misses: 1, since: now });
    else
        await ctx.db.patch('guesses', guesses._id, counting ? { misses: guesses.misses + 1 } : { misses: 1, since: now });

    return false;
}

/** Refuses one more player at a full table. Who is away takes no seat, so another group fits. */
function requireSeat(tokens: Doc<'tokens'>[])
{
    if (tokens.filter((token) => token.kind === 'player' && !token.summonOf && !token.away).length >= maxPlayers)
        throw new ConvexError('The table is full.');

}

/**
 * A player who gave the password again after Continue is back with their own token and summons,
 * with everything they had, in their place in the fight. They stand where they stood, or in the
 * nearest room when someone took that spot, or around the spawn point of a map new to them.
 */
async function comeBack(ctx: MutationCtx, session: Doc<'sessions'>, token: Doc<'tokens'>)
{
    const scenario = session.activeScenarioId ? await scenarioOf(ctx, session._id, session.activeScenarioId) : null;

    if (!scenario)
        throw new ConvexError('The map is not ready yet. Try again in a moment.');

    const all = await tokensOf(ctx, session._id);

    requireSeat(all);

    const back = all.filter((other) => other._id === token._id || other.summonOf === token._id);
    const placed = back.filter((other) => other.tray !== true);
    const stoodOn = (other: Doc<'tokens'>) => stoodOf(other).find((spot) => spot.scenarioId === scenario.id);
    const here = all.filter((other) => other.scenarioId === scenario.id && other.tray !== true && other.away !== true);
    const spots = arrivalSpots({ ...scenario, spawn: stoodOn(token) ?? scenario.spawn }, placed.map((other) => ({ ...mapped(other), stood: stoodOn(other) })), here);

    for (const other of back)
        await ctx.db.patch('tokens', other._id, { away: undefined, scenarioId: scenario.id });

    for (const [index, other] of placed.entries())
        await ctx.db.patch('tokens', other._id, { ...spots[index], stood: stoodOf(other) });

    const fight = await fightOf(ctx, session._id);

    if (fight)
        await setState(ctx, session._id, { initiative: { ...fight, order: fight.order.map((entry) => (back.some((other) => other._id === entry.tokenId) ? { ...entry, away: undefined } : entry)) } });

    await refreshSight(ctx, session._id, scenario);
}

/**
 * Whether a password opens a live session, so the join page can ask it before the character. Null
 * for a wrong one. The right one brings a player who was away back at once, see comeBack. For
 * anyone else it gives the anonymous players of the table, so someone whose phone forgot them can
 * take their character back, see rejoin.
 */
export const check = mutation({
    args: { sessionId: v.id('sessions'), password: v.string() },
    handler: async (ctx, { sessionId, password }) =>
    {
        const userId = await requireUser(ctx);
        const session = await sessionOf(ctx, sessionId);

        if (!(await tryPassword(ctx, session, password)))
            return null;

        const kept = await keptToken(ctx, sessionId, userId);

        if (kept?.away)
        {
            await comeBack(ctx, session, kept);

            return [];
        }

        const players = (await tokensOf(ctx, sessionId)).filter((token) => token.kind === 'player');
        const open = [];

        for (const player of players)
        {
            if (await takeable(ctx, player))
                open.push({ id: player._id, name: capitalised(player.name), color: player.color, avatar: player.avatar, cutOut: player.cutOut });

        }

        return open;
    },
});

/**
 * Whether someone else may take a player's token back with rejoin: only an anonymous player's. One
 * signed in with Discord gets theirs back by signing in again, so nobody can take it over.
 */
async function takeable(ctx: QueryCtx, token: Doc<'tokens'>): Promise<boolean>
{
    const user = token.userId ? await ctx.db.get('users', token.userId) : null;

    return user?.isAnonymous === true;
}

/**
 * A player whose phone forgot them, after a closed browser or cleared data, signs in as someone
 * new. Rather than make a second character beside the first, they take theirs back after the
 * password. The phone it was on then gets the join form, where it can take it back in turn. Null
 * for a wrong password, see tryPassword.
 */
export const rejoin = mutation({
    args: { sessionId: v.id('sessions'), password: v.string(), tokenId: v.id('tokens') },
    handler: async (ctx, { sessionId, password, tokenId }) =>
    {
        const userId = await requireUser(ctx);
        const session = await sessionOf(ctx, sessionId);

        if (session.kicked?.includes(userId))
            throw new ConvexError('The GM removed you from this table.');

        if (!(await tryPassword(ctx, session, password)))
            return null;

        const token = await ctx.db.get('tokens', tokenId);

        if (!token || token.sessionId !== sessionId || token.kind !== 'player')
            throw new ConvexError('That character has left the table.');

        if (!(await takeable(ctx, token)))
            throw new ConvexError('That player signed in with Discord. They sign in again to get it back.');

        // Also one who is away, as nobody has two tokens.
        if (await keptToken(ctx, sessionId, userId))
            throw new ConvexError('You are at the table already.');

        await ctx.db.patch('tokens', tokenId, { userId });
        await dropDraftOf(ctx, tokenId);

        if (token.away)
            await comeBack(ctx, session, token);

        return tokenId;
    },
});

/**
 * A player joins with the password and their character, and appears at the spawn point. Null for
 * a wrong password, see tryPassword.
 */
export const join = mutation({
    args: {
        sessionId: v.id('sessions'),
        password: v.string(),
        name: v.string(),
        color: v.string(),
        maxHp: v.number(),
        ac: v.number(),
        perception: v.number(),
        initiative: v.optional(v.number()),
        size: sizeValidator,
        /** A saved character the player picked, which this join changes, see characters.ts. */
        characterId: v.optional(v.id('characters')),
    },
    handler: async (ctx, { sessionId, password, name, color, maxHp, ac, perception, initiative, size, characterId }) =>
    {
        const userId = await requireUser(ctx);
        // Joining at full health, with no temp HP yet.
        const stats = cleanStats({ hp: maxHp, maxHp, tempHp: 0, ac, perception, initiative });
        const session = await sessionOf(ctx, sessionId);
        const character = tokenName(name);

        if (session.live !== true || !session.activeScenarioId)
            throw new ConvexError('The session has not started yet.');

        if (session.kicked?.includes(userId))
            throw new ConvexError('The GM removed you from this table.');

        if (!(await tryPassword(ctx, session, password)))
            return null;

        const existing = await keptToken(ctx, sessionId, userId);

        // As they were, not as the form says, which would heal them.
        if (existing?.away)
        {
            await comeBack(ctx, session, existing);

            return existing._id;
        }

        await limit(ctx, userId, 'make');

        if (!character)
            throw new ConvexError('Your character needs a name.');

        if (!colourPattern.test(color))
            throw new ConvexError('Pick a ring colour.');

        // Signed in with Discord, the character is kept for next time, picture and all.
        const saved = await saveCharacter(ctx, userId, characterId, { name: character, color, size, maxHp: stats.maxHp, ac: stats.ac, perception: stats.perception, initiative: stats.initiative });
        const kept = saved ? { characterId: saved._id, ...(saved.avatar ? { avatar: saved.avatar, cutOut: saved.cutOut } : {}) } : {};

        if (existing)
        {
            await ctx.db.patch('tokens', existing._id, { ...stats, initiative: stats.initiative, ...kept });
            await showLook(ctx, { ...existing, ...kept }, { name: character, color, size });

            return existing._id;
        }

        const scenario = await scenarioOf(ctx, sessionId, session.activeScenarioId);

        if (!scenario)
            throw new ConvexError('The map is not ready yet. Try again in a moment.');

        const all = await tokensOf(ctx, sessionId);

        requireSeat(all);

        const here = all.filter((token) => token.scenarioId === session.activeScenarioId && token.tray !== true && token.away !== true);
        const [spot] = spawnSpots(scenario, [{ size }], here);

        if (session.joined !== true)
            await ctx.db.patch('sessions', sessionId, { joined: true });

        const tokenId = await ctx.db.insert('tokens', {
            sessionId,
            userId,
            kind: 'player',
            name: character,
            color,
            size,
            speed: 30,
            scenarioId: session.activeScenarioId,
            ...spot,
            ...stats,
            ...kept,
        });

        if (saved)
        {
            const owner = await ctx.db.get('tokens', tokenId);

            if (owner)
                await bringCompanions(ctx, owner, saved._id);

            await claimLoot(ctx, sessionId, saved._id, tokenId, character);
        }

        await refreshSight(ctx, sessionId, scenario);

        return tokenId;
    },
});

/**
 * Puts a stored picture on the player's token, or with tokenId one of their summons, and deletes
 * the one before. Only the /avatar route in http.ts calls it, with a file it already checked and
 * stored, so a player never gets an upload address of their own to fill storage with. The file is
 * deleted when it cannot be kept: from someone who has not joined, or refused by storedPicture in
 * pictures.ts.
 */
export const keepAvatar = internalMutation({
    args: { sessionId: v.id('sessions'), userId: v.id('users'), storageId: v.id('_storage'), tokenId: v.optional(v.string()), cutOut: v.optional(cutOutValidator) },
    handler: async (ctx, { sessionId, userId, storageId, tokenId, cutOut }) =>
    {
        const own = await ownToken(ctx, sessionId, userId);
        const summonId = tokenId ? ctx.db.normalizeId('tokens', tokenId) : null;
        const summon = summonId ? await ctx.db.get('tokens', summonId) : null;
        const token = tokenId ? (summon && own && summon.summonOf === own._id ? summon : null) : own;

        if (!token)
        {
            await ctx.storage.delete(storageId);

            return 'not joined';
        }

        const avatar = await storedPicture(ctx, storageId, maxAvatarBytes);

        if (!avatar)
            return 'refused';

        if (token.avatarId && token.avatarId !== storageId)
            await dropFile(ctx, token.avatarId);

        // A saved character or companion keeps the file for next time; the token only shows it.
        const companion = token.companionId ? await ctx.db.get('companions', token.companionId) : null;
        const characterId = companion?.characterId ?? token.characterId;
        const character = characterId ? await ctx.db.get('characters', characterId) : null;

        const picture = { avatar, cutOut: cleanCutOut(cutOut).cutOut };

        if (character)
            await changePicture(ctx, character, companion, storageId, picture);

        await ctx.db.patch('tokens', token._id, { ...picture, avatarId: character ? undefined : storageId });

        return 'kept';
    },
});

/** The player or companion riding a token where it stands, see ridesOn in map/size.ts. */
async function ridersOf(ctx: QueryCtx, carrier: Doc<'tokens'>, grid: Scenario['grid'])
{
    const owner = carrier.summonOf ? await ctx.db.get('tokens', carrier.summonOf) : null;
    const companions = await ctx.db
        .query('tokens')
        .withIndex('by_summonOf', (q) => q.eq('summonOf', carrier._id))
        .take(10);
    const mount = (doc: Doc<'tokens'>) => ({ ...doc, id: doc._id as string, summonOf: doc.summonOf as string | undefined });

    return [...(owner ? [owner] : []), ...companions].filter((other) => other.scenarioId === carrier.scenarioId && ridesOn(grid, mount(other), mount(carrier)));
}

/**
 * A token moves. A player walks their own along the path they drew, while the session is live
 * and not frozen. The host moves any token, with a path to walk or dragged straight there.
 */
export const move = mutation({
    args: {
        tokenId: v.id('tokens'),
        x: v.number(),
        y: v.number(),
        path: v.optional(v.array(v.object({ x: v.number(), y: v.number() }))),
    },
    handler: async (ctx, { tokenId, x, y, path }) =>
    {
        const userId = await requireUser(ctx);
        const token = await ctx.db.get('tokens', tokenId);

        if (!token || token.away)
            throw new ConvexError('That token is gone.');

        await limit(ctx, userId, 'move');

        const session = await sessionOf(ctx, token.sessionId);
        const host = session.ownerId === userId;

        if (host)
            await touch(ctx, session);
        else
        {
            // A summon walks on its owner's turn, see summons.ts.
            const owner = await controllerOf(ctx, token, userId);

            if (!owner)
                throw new ConvexError('That is not your token.');

            await requireTurn(ctx, session, owner._id);

            if (token.scenarioId !== session.activeScenarioId)
                throw new ConvexError('That map is not being played.');
        }

        const scenario = await scenarioOf(ctx, token.sessionId, token.scenarioId);

        if (!scenario)
            throw new ConvexError('That map is not saved yet. Wait for Saved and try again.');

        if (path && path.length > maxPathPoints)
            throw new ConvexError('That path is too long.');

        if (path && (path.length < 2 || path[path.length - 1].x !== x || path[path.length - 1].y !== y))
            throw new ConvexError('That path does not end where the token goes.');

        if (![...(path ?? []), { x, y }].every((point) => onScenario(scenario, point)))
            throw new ConvexError('That is off the map.');

        // The game master's hand goes anywhere. A player walks from their token and around walls,
        // the way the view lets them draw it, see map/view.ts. Their speed is the GM's to judge.
        if (!host)
        {
            if (!path)
                throw new ConvexError('Draw the path to walk.');

            if (distance(path[0], token) > scenario.grid.size)
                throw new ConvexError('That path does not start at your token.');

            if (pathBlocked(scenario.walls, path))
                throw new ConvexError('A wall is in the way.');
        }

        const now = Date.now();
        // A monster the players see, walking: it stays seen until it gets where it goes, and sight
        // is judged again then, see settleSight. Out of sight by then, phones see it walk off.
        const walk = token.kind === 'npc' && token.inSight === true && path ? startWalk(path, now, scenario.grid.size) : null;
        const leavingUntil = walk ? now + walk.duration : undefined;

        await ctx.db.patch('tokens', tokenId, { x, y, path, movedAt: path ? now : undefined, leavingUntil });
        await dropDraftOf(ctx, tokenId);

        // Whoever rides it comes along: the familiar on a shoulder, the player on their horse.
        for (const rider of await ridersOf(ctx, token, scenario.grid))
        {
            await ctx.db.patch('tokens', rider._id, { x, y, path, movedAt: path ? now : undefined });
            await dropDraftOf(ctx, rider._id);
        }

        await refreshSight(ctx, token.sessionId, scenario);

        // A moment past leavingUntil, so the walk counts as over when sight is judged again.
        if (walk)
            await ctx.scheduler.runAfter(walk.duration + 200, internal.play.settleSight, { sessionId: token.sessionId, scenarioId: scenario.id });

        return null;
    },
});

/** Judges sight again once a monster's walk has ended, see leavingUntil in convex/schema.ts. */
export const settleSight = internalMutation({
    args: { sessionId: v.id('sessions'), scenarioId: v.string() },
    handler: async (ctx, { sessionId, scenarioId }) =>
    {
        const scenario = await scenarioOf(ctx, sessionId, scenarioId);

        if (scenario)
            await refreshSight(ctx, sessionId, scenario);

        return null;
    },
});

/** A password as the host typed it, tidied, or an error for the page to show. */
function cleanPassword(password: string): string
{
    const secret = password.trim();

    if (!secret)
        throw new ConvexError('Pick a password for the players.');

    if (secret.length > 50)
        throw new ConvexError('Keep the password under 50 characters.');

    return secret;
}

/**
 * The host starts a game from a prepared session, on one of its maps: a copy of its maps, monsters
 * and settings, which the table plays in, so the prepared one stays as it is. It is named after it
 * with the date, as the host's browser writes it. Gives the game's id.
 */
export const start = mutation({
    args: { sessionId: v.id('sessions'), password: v.string(), scenarioId: v.string(), date: v.string() },
    handler: async (ctx, { sessionId, password, scenarioId, date }) =>
    {
        const session = await requireSession(ctx, sessionId);
        const day = date.trim().slice(0, 30);

        if (session.played === true)
            throw new ConvexError('This game is already started. Continue it instead.');

        const { ownerId, name, fogLook, blood, secretSaves, system, upNext, gmColor, privateWhispers } = session;
        const gameId = await ctx.db.insert('sessions', {
            ownerId,
            // A long name makes room for the date.
            name: `${listName(name).slice(0, 58 - day.length)}, ${day}`,
            order: [],
            updatedAt: Date.now(),
            played: true,
            live: true,
            password: cleanPassword(password),
            fogLook,
            blood,
            secretSaves,
            system,
            upNext,
            gmColor,
            privateWhispers,
        });
        const copies = await copyMaps(ctx, session, gameId, session.order);
        const first = copies.get(scenarioId);

        if (!first)
            throw new ConvexError('That map is not saved yet. Wait for Saved and try again.');

        await ctx.db.patch('sessions', gameId, { order: [...copies.values()].map((scenario) => scenario.id), activeScenarioId: first.id });
        await refreshSight(ctx, gameId, first);

        return gameId;
    },
});

/**
 * The host opens the table of a game again, with the same password or a new one. Every player is
 * away until they give it, see comeBack. On scenarioId only when the map they were on is gone.
 */
export const resume = mutation({
    args: { sessionId: v.id('sessions'), scenarioId: v.string(), password: v.optional(v.string()) },
    handler: async (ctx, { sessionId, scenarioId, password }) =>
    {
        const session = await requireSession(ctx, sessionId);

        if (session.played !== true)
            throw new ConvexError('Start this session first.');

        // Continued from another window already, so nobody is sent off again.
        if (session.live === true)
            return null;

        const scenario = session.activeScenarioId ? await scenarioOf(ctx, sessionId, session.activeScenarioId) : null;

        // Opening the table again forgives whoever was removed: they still need the password.
        await ctx.db.patch('sessions', sessionId, {
            live: true,
            kicked: undefined,
            updatedAt: Date.now(),
            ...(password !== undefined && { password: cleanPassword(password) }),
        });

        const players = new Set<string>();

        for (const token of await tokensOf(ctx, sessionId))
        {
            if (token.kind !== 'player')
                continue;

            players.add(token._id);
            await ctx.db.patch('tokens', token._id, { away: true, path: undefined, movedAt: undefined });
        }

        const fight = await fightOf(ctx, sessionId);

        // A turn of someone away stays theirs until the GM passes it on, so nobody loses a turn
        // by typing the password a moment later.
        if (fight)
            await setState(ctx, sessionId, { initiative: { ...fight, order: fight.order.map((entry) => (players.has(entry.tokenId) ? { ...entry, away: true } : entry)) } });

        if (scenario)
            await refreshSight(ctx, sessionId, scenario);
        else
            await respawn(ctx, session, scenarioId);

        return null;
    },
});

/**
 * A player leaves the table: their token and its picture go. Unlike a kick they can join again
 * with the password, as anyone else could.
 */
export const leave = mutation({
    args: { sessionId: v.id('sessions') },
    handler: async (ctx, { sessionId }) =>
    {
        const userId = await requireUser(ctx);
        const token = await ownToken(ctx, sessionId, userId);

        if (!token)
            return null;

        await dropToken(ctx, token);
        await dropSummonsOf(ctx, token._id);

        const scenario = await scenarioOf(ctx, sessionId, token.scenarioId);

        if (scenario)
            await refreshSight(ctx, sessionId, scenario);

        return null;
    },
});

/**
 * The host removes a player from the table: their token and its picture go, and they cannot join
 * again until the table opens again, see resume.
 */
export const kick = mutation({
    args: { tokenId: v.id('tokens') },
    handler: async (ctx, { tokenId }) =>
    {
        const token = await ctx.db.get('tokens', tokenId);

        if (!token)
            return null;

        const session = await requireSession(ctx, token.sessionId);

        if (token.kind !== 'player' || (!token.userId && !token.summonOf))
            throw new ConvexError('Only players can be removed.');

        await dropToken(ctx, token);
        await dropSummonsOf(ctx, tokenId);

        const scenario = await scenarioOf(ctx, token.sessionId, token.scenarioId);

        if (scenario)
            await refreshSight(ctx, token.sessionId, scenario);

        // A summon only leaves the table; a saved one comes back with its player next time.
        if (!token.userId)
            return null;

        // One entry per removal by hand, and emptied on every start, so the list stays short.
        await ctx.db.patch('sessions', session._id, { kicked: [...(session.kicked ?? []), token.userId] });

        return null;
    },
});

/** A monster of the session, for its host. */
async function requireMonster(ctx: MutationCtx, tokenId: Id<'tokens'>): Promise<Doc<'tokens'>>
{
    const token = await ctx.db.get('tokens', tokenId);

    if (!token)
        throw new ConvexError('That monster is gone.');

    await changeSession(ctx, token.sessionId);

    if (token.kind !== 'npc')
        throw new ConvexError('That is a player, not a monster.');

    return token;
}

/**
 * The host drags a preset onto a map, or with no point onto its tray, in Edit, whether the session
 * runs or not, see monsterFrom in map/presets.ts and Monster staging in PLAN.md.
 */
export const placeMonster = mutation({
    args: {
        sessionId: v.id('sessions'),
        scenarioId: v.string(),
        presetId: v.id('presets'),
        at: v.union(v.object({ x: v.number(), y: v.number() }), v.null()),
        stack: v.optional(v.boolean()),
    },
    handler: async (ctx, { sessionId, scenarioId, presetId, at, stack }) =>
    {
        const session = await changeSession(ctx, sessionId);
        const preset = await ctx.db.get('presets', presetId);
        const scenario = await scenarioOf(ctx, sessionId, scenarioId);

        if (!preset || preset.ownerId !== session.ownerId)
            throw new ConvexError('That preset is gone.');

        if (!scenario)
            throw new ConvexError('That map is not saved yet. Wait for Saved and try again.');

        if (at && !onScenario(scenario, at))
            throw new ConvexError('That is off the map.');

        const all = await tokensOf(ctx, sessionId);

        if (all.filter((token) => token.kind === 'npc').length >= maxMonsters)
            throw new ConvexError(`A session holds at most ${maxMonsters} monsters.`);

        const here = all.filter((token) => token.scenarioId === scenarioId);
        const names = new Set(here.map((token) => token.name));

        // One on the tray stands on the spawn point until it is dragged onto the map.
        const monster = monsterFrom(preset, scenario, at ?? scenario.spawn, names, stack ? [] : here.filter((token) => token.tray !== true));

        await ctx.db.insert('tokens', { sessionId, scenarioId, presetId, ...monster, tray: at ? undefined : true });

        return null;
    },
});

/** The host renames a monster, changes its ring, or whether it goes down at 0 instead of dying. */
export const setMonster = mutation({
    args: { tokenId: v.id('tokens'), name: v.string(), color: v.string(), downs: v.boolean() },
    handler: async (ctx, { tokenId, name, color, downs }) =>
    {
        await requireMonster(ctx, tokenId);
        const monster = tokenName(name);

        if (!monster)
            throw new ConvexError('The monster needs a name.');

        if (!colourPattern.test(color))
            throw new ConvexError('Pick a ring colour.');

        await ctx.db.patch('tokens', tokenId, { name: monster, color, downs: downs ? true : undefined });

        return null;
    },
});

/** The host hides a monster from the players' screens, or shows it again. */
export const hide = mutation({
    args: { tokenId: v.id('tokens'), hidden: v.boolean() },
    handler: async (ctx, { tokenId, hidden }) =>
    {
        await requireMonster(ctx, tokenId);
        await ctx.db.patch('tokens', tokenId, { hidden });

        return null;
    },
});

/**
 * The host puts a monster on its map's tray, hidden, or with a point takes it off onto the map
 * there, hidden or not as the host says. See Monster staging in PLAN.md.
 */
export const stage = mutation({
    args: { tokenId: v.id('tokens'), at: v.union(v.object({ x: v.number(), y: v.number() }), v.null()), hidden: v.boolean() },
    handler: async (ctx, { tokenId, at, hidden }) =>
    {
        const token = await requireMonster(ctx, tokenId);
        const scenario = await scenarioOf(ctx, token.sessionId, token.scenarioId);

        if (!scenario)
            throw new ConvexError('That map is not saved yet. Wait for Saved and try again.');

        if (at && !onScenario(scenario, at))
            throw new ConvexError('That is off the map.');

        const walk = { path: undefined, movedAt: undefined, leavingUntil: undefined };

        await ctx.db.patch('tokens', tokenId, at ? { ...at, ...walk, tray: undefined, hidden } : { ...walk, tray: true, hidden: true, inSight: false });
        await dropDraftOf(ctx, tokenId);
        await refreshSight(ctx, token.sessionId, scenario);

        return null;
    },
});

/** The host takes a monster off the map, picture and all. */
export const removeMonster = mutation({
    args: { tokenId: v.id('tokens') },
    handler: async (ctx, { tokenId }) =>
    {
        await dropToken(ctx, await requireMonster(ctx, tokenId));

        return null;
    },
});

/** What the party has seen of the map being played, for everyone at the table. */
export const fog = query({
    args: { sessionId: v.id('sessions') },
    handler: async (ctx, { sessionId }) =>
    {
        const session = await memberOf(ctx, sessionId);
        const doc = session && session.activeScenarioId ? await fogOf(ctx, sessionId, session.activeScenarioId) : null;

        return doc ? { scenarioId: doc.scenarioId, epoch: doc.epoch, columns: doc.columns, rows: doc.rows, seen: doc.seen } : null;
    },
});

/**
 * The host's table screen adds what it has seen, merged with what was seen before, so a save
 * never takes anything away. A save from before a reset, with an older epoch, is dropped. A map
 * whose grid changed starts over with the new size. With forget, the host hid some again: it
 * replaces what was seen and raises the epoch, so every screen starts over from it.
 */
export const saveFog = mutation({
    args: {
        sessionId: v.id('sessions'),
        scenarioId: v.string(),
        epoch: v.number(),
        columns: v.number(),
        rows: v.number(),
        seen: v.bytes(),
        forget: v.optional(v.boolean()),
    },
    handler: async (ctx, { sessionId, scenarioId, epoch, columns, rows, seen, forget }) =>
    {
        await requireSession(ctx, sessionId);

        if (!Number.isInteger(columns) || !Number.isInteger(rows) || Math.ceil((columns * rows) / 8) !== seen.byteLength)
            throw new ConvexError('That fog of war does not fit the map.');

        if (seen.byteLength > maxFogBytes)
            throw new ConvexError('That map is too big to remember its fog of war.');

        const doc = await fogOf(ctx, sessionId, scenarioId);

        if (!doc)
        {
            await ctx.db.insert('fog', { sessionId, scenarioId, epoch: 0, columns, rows, seen });

            return null;
        }

        if (doc.epoch !== epoch)
            return null;

        if (doc.columns !== columns || doc.rows !== rows || doc.seen.byteLength !== seen.byteLength)
        {
            await ctx.db.patch('fog', doc._id, { columns, rows, seen });

            return null;
        }

        if (forget)
        {
            await ctx.db.patch('fog', doc._id, { seen, epoch: doc.epoch + 1 });

            return null;
        }

        const merged = new Uint8Array(doc.seen);
        const incoming = new Uint8Array(seen);
        let more = false;

        incoming.forEach((bits, index) =>
        {
            if ((bits | merged[index]) !== merged[index])
            {
                merged[index] |= bits;
                more = true;
            }
        });

        if (more)
            await ctx.db.patch('fog', doc._id, { seen: merged.buffer });

        return null;
    },
});

/** The host forgets what everyone has seen of the map being played. */
export const resetFog = mutation({
    args: { sessionId: v.id('sessions') },
    handler: async (ctx, { sessionId }) =>
    {
        const session = await requireSession(ctx, sessionId);
        const doc = session.activeScenarioId ? await fogOf(ctx, sessionId, session.activeScenarioId) : null;

        if (doc)
            await forgetFog(ctx, doc);

        return null;
    },
});

/** A number kept between two others, and a number at all: NaN becomes the lowest. */
function clamp(value: number, low: number, high: number): number
{
    return Number.isFinite(value) ? Math.min(high, Math.max(low, value)) : low;
}

/** The host sets how the fog looks, for every screen at the table. */
export const setFogLook = mutation({
    args: { sessionId: v.id('sessions'), look: fogSettingsValidator },
    handler: async (ctx, { sessionId, look }) =>
    {
        await changeSession(ctx, sessionId);
        await ctx.db.patch('sessions', sessionId, {
            fogLook: {
                fade: clamp(look.fade, 0, 3000),
                softness: clamp(look.softness, 0, 1),
                memory: clamp(look.memory, 0, 1),
                haze: clamp(look.haze, 0, 1),
                smoke: clamp(look.smoke, 0, 1),
            },
        });

        return null;
    },
});

/** The GM's colour on every screen, as players have their ring, see gmColor in the schema. */
export function gmColorOf(session: Doc<'sessions'>)
{
    return session.gmColor ?? defaultAccent;
}

/** The host picks their colour at the table. */
export const setGmColor = mutation({
    args: { sessionId: v.id('sessions'), color: v.string() },
    handler: async (ctx, { sessionId, color }) =>
    {
        await changeSession(ctx, sessionId);

        if (!colourPattern.test(color))
            throw new ConvexError('That is not a colour.');

        await ctx.db.patch('sessions', sessionId, { gmColor: color });

        return null;
    },
});

/**
 * The host opened a note in the GM view while the table is open, so its pin turns pale on every
 * GM screen from then on. While it is closed no note is read.
 */
export const readNote = mutation({
    args: { sessionId: v.id('sessions'), noteId: v.string() },
    handler: async (ctx, { sessionId, noteId }) =>
    {
        const session = await requireSession(ctx, sessionId);
        const read = (await stateOf(ctx, sessionId))?.notesRead ?? [];

        // ponytail: past 500 notes opened in one game the rest stay at full strength.
        if (session.live === true && !read.includes(noteId) && read.length < 500 && noteId.length <= 64)
            await setState(ctx, sessionId, { notesRead: [...read, noteId] });

        return null;
    },
});

/** The host leaves players' whispers to each other between them, or sees them again. */
export const setPrivateWhispers = mutation({
    args: { sessionId: v.id('sessions'), secret: v.boolean() },
    handler: async (ctx, { sessionId, secret }) =>
    {
        await changeSession(ctx, sessionId);
        await ctx.db.patch('sessions', sessionId, { privateWhispers: secret });

        return null;
    },
});

/** The host keeps death saves off the players' screens, or shows them again. */
export const setSecretSaves = mutation({
    args: { sessionId: v.id('sessions'), secret: v.boolean() },
    handler: async (ctx, { sessionId, secret }) =>
    {
        await changeSession(ctx, sessionId);
        await ctx.db.patch('sessions', sessionId, { secretSaves: secret });

        return null;
    },
});

/** The host sets which blood every screen at the table shows. */
export const setBlood = mutation({
    args: { sessionId: v.id('sessions'), blood: bloodSettingsValidator },
    handler: async (ctx, { sessionId, blood }) =>
    {
        await changeSession(ctx, sessionId);
        await ctx.db.patch('sessions', sessionId, { blood });

        return null;
    },
});

/** The host turns Up next on or off, see Initiative in PLAN.md. */
export const setUpNext = mutation({
    args: { sessionId: v.id('sessions'), upNext: v.boolean() },
    handler: async (ctx, { sessionId, upNext: on }) =>
    {
        await changeSession(ctx, sessionId);
        await ctx.db.patch('sessions', sessionId, { upNext: on });

        return null;
    },
});

/**
 * The host starts, runs and ends a fight, sending it whole, worked out on their screen with
 * map/initiative.ts. Null ends it. A player's roll landing at the same moment can be lost; their
 * phone then asks for it again.
 */
export const setInitiative = mutation({
    args: { sessionId: v.id('sessions'), initiative: v.union(initiativeValidator, v.null()) },
    handler: async (ctx, { sessionId, initiative }) =>
    {
        await requireSession(ctx, sessionId);
        await setState(ctx, sessionId, { initiative: initiative ? cleanFight(initiative) : undefined });

        if (!initiative)
            await clearHitLog(ctx, sessionId);

        return null;
    },
});

/** The tokens on the map being played, for ties, companions and who is still here. */
async function fighters(ctx: QueryCtx, session: Doc<'sessions'>): Promise<Pick<Token, 'id' | 'kind' | 'summonOf'>[]>
{
    const here = session.activeScenarioId ? await tokensOn(ctx, session._id, session.activeScenarioId) : [];

    return here.map(({ _id, kind, summonOf }) => ({ id: _id, kind, summonOf }));
}

/** A companion called during a fight takes its player's roll, unless it still has its place. */
export async function joinFight(ctx: MutationCtx, session: Doc<'sessions'>, ownerId: Id<'tokens'>, tokenId: Id<'tokens'>)
{
    const fight = await fightOf(ctx, session._id);
    const roll = fight?.order.find((entry) => entry.tokenId === ownerId)?.roll;

    if (fight && roll !== undefined && !hasRolled(fight, tokenId))
        await setState(ctx, session._id, { initiative: withRoll(fight, { id: tokenId, kind: 'player', summonOf: ownerId }, roll, await fighters(ctx, session), session.system ?? '5e') });

}

/**
 * A player's roll for their own token, slotted into the order, and for any companion that got
 * another than theirs. A second roll is left to the GM, and so is a late one once the turns have
 * begun.
 */
export const rollInitiative = mutation({
    args: { sessionId: v.id('sessions'), roll: v.number(), companions: v.optional(v.array(v.object({ tokenId: v.id('tokens'), roll: v.number() }))) },
    handler: async (ctx, { sessionId, roll, companions = [] }) =>
    {
        const userId = await requireUser(ctx);
        const session = await sessionOf(ctx, sessionId);
        const own = await ownToken(ctx, sessionId, userId);
        const fight = await fightOf(ctx, sessionId);
        const value = cleanRoll(roll);

        if (!own || !fight || own.scenarioId !== session.activeScenarioId)
            throw new ConvexError('There is no fight to roll for.');

        if (value === null)
            throw new ConvexError('Type the number you rolled.');

        if (fight.begun)
            throw new ConvexError('The turns have begun. Ask the GM to add your roll.');

        if (hasRolled(fight, own._id))
            return null;

        const here = await fighters(ctx, session);
        const system = session.system ?? '5e';
        let rolled = withRoll(fight, { id: own._id, kind: own.kind }, value, here, system);

        for (const companion of companions.slice(0, maxSummons))
        {
            const token = here.find((other) => other.id === companion.tokenId && other.summonOf === own._id);
            const other = cleanRoll(companion.roll);

            // One sent off or fallen since is left out.
            if (token && other !== null)
                rolled = withRoll(rolled, token, other, here, system);

        }

        await setState(ctx, sessionId, { initiative: rolled });

        return null;
    },
});

/**
 * A player ends their own turn, or their companion's. Quietly nothing when it is not theirs, like a second press. False
 * when the turn came straight back, as nobody else is in the order, which their screen says.
 */
export const endTurn = mutation({
    args: { sessionId: v.id('sessions') },
    handler: async (ctx, { sessionId }) =>
    {
        const userId = await requireUser(ctx);
        const session = await sessionOf(ctx, sessionId);
        const own = await ownToken(ctx, sessionId, userId);
        const fight = await fightOf(ctx, sessionId);

        if (!own || !fight || !belongsTo(await turnTokenOf(ctx, fight), own._id))
            return null;

        const here = await fighters(ctx, session);
        const next = nextTurn(fight, (id) => here.some((token) => token.id === id));

        await setState(ctx, sessionId, { initiative: next });

        return next.turn !== fight.turn;
    },
});

/**
 * The host sends a group check to the players they picked, a new one replacing the last, or with
 * null closes it.
 */
export const setCheck = mutation({
    args: { sessionId: v.id('sessions'), check: v.union(v.object({ text: v.string(), asked: v.array(v.string()) }), v.null()) },
    handler: async (ctx, { sessionId, check }) =>
    {
        await requireSession(ctx, sessionId);

        if (!check)
        {
            await setState(ctx, sessionId, { check: undefined });

            return null;
        }

        const text = check.text.trim().slice(0, 200);
        const asked = [...new Set(check.asked)].slice(0, maxPlayers);

        if (!text)
            throw new ConvexError('Write what to roll.');

        if (asked.length === 0)
            throw new ConvexError('Pick who rolls.');

        await setState(ctx, sessionId, { check: { text, asked, rolls: [] } });

        return null;
    },
});

/** A player's roll for the group check. A second one is quietly nothing, like a second press. */
export const rollCheck = mutation({
    args: { sessionId: v.id('sessions'), roll: v.number() },
    handler: async (ctx, { sessionId, roll }) =>
    {
        const userId = await requireUser(ctx);

        await sessionOf(ctx, sessionId);

        const own = await ownToken(ctx, sessionId, userId);
        const check = (await stateOf(ctx, sessionId))?.check;
        const value = cleanRoll(roll);

        if (!own || !check || !check.asked.includes(own._id))
            throw new ConvexError('There is no check to roll for.');

        if (value === null)
            throw new ConvexError('Type the number you rolled.');

        if (check.rolls.some((entry) => entry.tokenId === own._id))
            return null;

        await setState(ctx, sessionId, { check: { ...check, rolls: [...check.rolls, { tokenId: own._id, roll: value }] } });

        return null;
    },
});

/**
 * The host closes the table: the players go offline, and everything stays for when it goes on, a
 * fight too, but what only lasts a moment. A game no player ever joined is deleted, after a yes
 * from the host when they changed something in it, which discard says.
 */
export const end = mutation({
    args: { sessionId: v.id('sessions'), discard: v.boolean() },
    handler: async (ctx, { sessionId, discard }): Promise<'closed' | 'deleted' | 'changed'> =>
    {
        const session = await requireSession(ctx, sessionId);

        if (session.played === true && session.joined !== true)
        {
            if (session.touched === true && !discard)
                return 'changed';

            await dropSession(ctx, sessionId);

            return 'deleted';
        }

        await ctx.db.patch('sessions', sessionId, { live: false, frozen: false, updatedAt: Date.now() });
        await setState(ctx, sessionId, { check: undefined });
        await clearPassing(ctx, sessionId);

        return 'closed';
    },
});

export const freeze = mutation({
    args: { sessionId: v.id('sessions'), frozen: v.boolean() },
    handler: async (ctx, { sessionId, frozen }) =>
    {
        await requireSession(ctx, sessionId);
        await ctx.db.patch('sessions', sessionId, { frozen });

        return null;
    },
});

/** The host switches the map everyone plays on, see respawn. */
export const open = mutation({
    args: { sessionId: v.id('sessions'), scenarioId: v.string() },
    handler: async (ctx, { sessionId, scenarioId }) =>
    {
        const session = await requireSession(ctx, sessionId);

        await respawn(ctx, session, scenarioId);

        return null;
    },
});

/** How soon after one ping the next is taken, so a held finger or a stuck key cannot flood screens. */
const pingGap = 500;

/**
 * How long a ping, spell or hit stays, enough for every screen to play it once. Gone after that, so
 * a screen that joins or wakes up later never takes an old one for new, whatever its clock says.
 */
const effectLife = 5000;

/** Drops a ping, spell or hit that had its time, unless a newer one took its place. */
export const dropEffect = internalMutation({
    args: { table: v.union(v.literal('pings'), v.literal('casts'), v.literal('hits')), sessionId: v.id('sessions'), at: v.number() },
    handler: async (ctx, { table, sessionId, at }) =>
    {
        const doc = await ctx.db
            .query(table)
            .withIndex('by_sessionId', (q) => q.eq('sessionId', sessionId))
            .unique();

        if (doc?.at === at)
            await ctx.db.delete(table, doc._id);

        return null;
    },
});

/**
 * The last ping on the map being played, for the host and the players. Every screen flashes one
 * when it changes, never the one already there when the page opens, so the clock stays out of
 * this query.
 */
export const ping = query({
    args: { sessionId: v.id('sessions') },
    handler: async (ctx, { sessionId }) =>
    {
        const session = await memberOf(ctx, sessionId);
        const doc = session
            ? await ctx.db
                .query('pings')
                .withIndex('by_sessionId', (q) => q.eq('sessionId', sessionId))
                .unique()
            : null;

        if (!session || !doc || !session.live || doc.scenarioId !== session.activeScenarioId)
            return null;

        return { x: doc.x, y: doc.y, color: doc.color, at: doc.at, call: doc.call };
    },
});

/**
 * The host or a player at the table flashes a spot on the map being played, on every screen. With
 * call, the host's alone, every phone and the table screen moves there too.
 */
export const sendPing = mutation({
    args: { sessionId: v.id('sessions'), x: v.number(), y: v.number(), call: v.optional(v.boolean()) },
    handler: async (ctx, { sessionId, x, y, call }) =>
    {
        const userId = await requireUser(ctx);
        const session = await sessionOf(ctx, sessionId);
        const scenarioId = session.activeScenarioId;
        const mine = session.ownerId === userId ? null : await ownToken(ctx, sessionId, userId);

        if (session.ownerId !== userId && !mine)
            throw new ConvexError('Join the session to ping.');

        if (call && mine)
            throw new ConvexError('Only the GM can call everyone.');

        const scenario = scenarioId && session.live ? await scenarioOf(ctx, sessionId, scenarioId) : null;

        if (!scenarioId || !scenario || !onScenario(scenario, { x, y }))
            return null;

        const doc = await ctx.db
            .query('pings')
            .withIndex('by_sessionId', (q) => q.eq('sessionId', sessionId))
            .unique();
        const at = Date.now();
        const ping = { sessionId, scenarioId, x, y, at, color: mine ? mine.color : gmColorOf(session), call };

        // A call always goes through, also right after someone's ping.
        if (doc && !call && at - doc.at < pingGap)
            return null;

        if (doc)
            await ctx.db.replace('pings', doc._id, ping);
        else
            await ctx.db.insert('pings', ping);

        await ctx.scheduler.runAfter(effectLife, internal.play.dropEffect, { table: 'pings', sessionId, at });

        return null;
    },
});

/** The last spell effect on the map being played, played like a ping, see Spell in types.ts. */
export const spell = query({
    args: { sessionId: v.id('sessions'), asPlayer: v.optional(v.boolean()) },
    handler: async (ctx, { sessionId, asPlayer }): Promise<Spell | null> =>
    {
        const session = await memberOf(ctx, sessionId);
        const userId = await getAuthUserId(ctx);
        const doc = session
            ? await ctx.db
                .query('casts')
                .withIndex('by_sessionId', (q) => q.eq('sessionId', sessionId))
                .unique()
            : null;

        if (!session || !doc || !session.live || doc.scenarioId !== session.activeScenarioId)
            return null;

        if (doc.secret === true && (session.ownerId !== userId || asPlayer === true))
            return null;

        return { kind: doc.kind, from: doc.from, to: doc.to, element: doc.element, at: doc.at };
    },
});

const spellFields = {
    kind: markKindValidator,
    from: v.object({ x: v.number(), y: v.number() }),
    to: v.object({ x: v.number(), y: v.number() }),
    element: v.union(v.literal('fire'), v.literal('frost'), v.literal('lightning'), v.literal('acid'), v.literal('radiant')),
};

/**
 * A spell effect ready to play, or null off the map. Apart from playing it, as a hit has to ask
 * what it would give away before it takes the dead off the map.
 */
async function spellOf(ctx: QueryCtx, session: Doc<'sessions'>, userId: Id<'users'>, shape: Omit<Spell, 'at' | 'rise'>): Promise<Omit<Doc<'casts'>, '_id' | '_creationTime'> | null>
{
    const sessionId = session._id;
    const scenarioId = session.activeScenarioId;
    const scenario = scenarioId && session.live ? await scenarioOf(ctx, sessionId, scenarioId) : null;

    if (!scenarioId || !scenario || !onScenario(scenario, shape.from) || ![shape.to.x, shape.to.y].every(Number.isFinite))
        return null;

    const secret = session.ownerId === userId && (await givesAway(ctx, sessionId, scenarioId, [shape.from, shape.to], null));

    return { sessionId, scenarioId, ...shape, secret: secret || undefined, at: Date.now() };
}

async function playSpell(ctx: MutationCtx, row: NonNullable<Awaited<ReturnType<typeof spellOf>>>)
{
    const doc = await ctx.db
        .query('casts')
        .withIndex('by_sessionId', (q) => q.eq('sessionId', row.sessionId))
        .unique();

    if (doc)
        await ctx.db.replace('casts', doc._id, row);
    else
        await ctx.db.insert('casts', row);

    await ctx.scheduler.runAfter(effectLife, internal.play.dropEffect, { table: 'casts', sessionId: row.sessionId, at: row.at });
}

/**
 * The host or a player at the table plays a spell effect in the shape of the ruler they drew, on
 * every screen. Anyone who may measure may cast, as it is only a picture.
 */
export const cast = mutation({
    args: {
        sessionId: v.id('sessions'),
        ...spellFields,
    },
    handler: async (ctx, { sessionId, ...shape }) =>
    {
        const userId = await requireUser(ctx);
        const session = await sessionOf(ctx, sessionId);

        if (session.ownerId !== userId && !(await ownToken(ctx, sessionId, userId)))
            throw new ConvexError('Join the session to cast.');

        const played = await spellOf(ctx, session, userId, shape);

        if (!played)
            return null;

        await limit(ctx, userId, 'cast');
        await playSpell(ctx, played);

        return null;
    },
});

/** The most tokens one attack or heal reaches, more than a fireball into a horde. */
const maxTargets = 50;
/** Decals a session keeps, more than a night of fighting leaves. Past it, new ones are not kept. */
const maxDecals = 200;

/** A session's decals, or only those of one of its maps. */
function decalsOf(ctx: QueryCtx, sessionId: Id<'sessions'>, scenarioId?: string)
{
    return ctx.db
        .query('decals')
        .withIndex('by_sessionId_and_scenarioId', (q) =>
            scenarioId === undefined ? q.eq('sessionId', sessionId) : q.eq('sessionId', sessionId).eq('scenarioId', scenarioId),
        )
        .take(maxDecals);
}

/**
 * What killed monsters left on the map being played, for everyone at the table. Players only get
 * those of monsters they saw die, like lastHit; asPlayer gives the host what players get.
 */
export const decals = query({
    args: { sessionId: v.id('sessions'), asPlayer: v.optional(v.boolean()) },
    handler: async (ctx, { sessionId, asPlayer }): Promise<Decal[]> =>
    {
        const session = await memberOf(ctx, sessionId);
        const userId = await getAuthUserId(ctx);

        if (!session || !session.live || !session.activeScenarioId)
            return [];

        const host = session.ownerId === userId && asPlayer !== true;
        const docs = await decalsOf(ctx, sessionId, session.activeScenarioId);

        return docs.filter((doc) => host || doc.seen).map(({ _id, x, y, size, scale }) => ({ id: _id, x, y, size, scale }));
    },
});

/** The host clears the decals off the map being played. */
export const clearDecals = mutation({
    args: { sessionId: v.id('sessions') },
    handler: async (ctx, { sessionId }) =>
    {
        const session = await requireSession(ctx, sessionId);

        if (!session.activeScenarioId)
            return null;

        for (const doc of await decalsOf(ctx, sessionId, session.activeScenarioId))
            await ctx.db.delete('decals', doc._id);

        return null;
    },
});

/**
 * The host gives every player a rest, or only the one given, a player only themselves, see restedOn
 * in map/health.ts.
 */
export const rest = mutation({
    args: { sessionId: v.id('sessions'), tokenId: v.optional(v.id('tokens')) },
    handler: async (ctx, { sessionId, tokenId }) =>
    {
        const userId = await requireUser(ctx);
        const session = await sessionOf(ctx, sessionId);
        const own = session.ownerId === userId ? null : await ownToken(ctx, sessionId, userId);

        if (session.ownerId !== userId && !own)
            throw new ConvexError('Join the session to rest.');

        if (own && tokenId && tokenId !== own._id)
            throw new ConvexError('Only the GM can rest someone else.');

        const players = own
            ? [own]
            : (await tokensOf(ctx, sessionId)).filter((token) => token.kind === 'player' && !token.summonOf && !token.away && (!tokenId || token._id === tokenId));

        for (const player of players)
        {
            const rested = restedOn(player);

            if (rested)
                await ctx.db.patch('tokens', player._id, rested);

        }

        return null;
    },
});

/**
 * The last attack or heal on the map being played, for everyone at the table. Players only get
 * the targets they could see then and their own, so a hit on a hidden monster or an invisible
 * player gives nothing away. With asPlayer the host gets what players get, like tokens.
 */
export const lastHit = query({
    args: { sessionId: v.id('sessions'), asPlayer: v.optional(v.boolean()) },
    handler: async (ctx, { sessionId, asPlayer }): Promise<SharedHit | null> =>
    {
        const session = await memberOf(ctx, sessionId);
        const userId = await getAuthUserId(ctx);
        const doc = session
            ? await ctx.db
                .query('hits')
                .withIndex('by_sessionId', (q) => q.eq('sessionId', sessionId))
                .unique()
            : null;

        if (!session || !doc || !session.live || doc.scenarioId !== session.activeScenarioId)
            return null;

        const host = session.ownerId === userId && asPlayer !== true;
        const mine = userId && !host ? await ownToken(ctx, sessionId, userId) : null;
        const targets = doc.targets.filter((target) => host || target.seen || (mine && target.ownerId === mine._id)).map(({ x, y, size, died }) => ({ x, y, size, died }));

        return targets.length > 0 ? { at: doc.at, kind: doc.kind, targets } : null;
    },
});

/**
 * Deals amount of damage to tokens, or heals them, see applyHit in map/health.ts. The game master
 * reaches any token on the map being played. A player only tokens they can see, heals any of them,
 * damages them only in a fight, else only themselves and their summons, see mayHurt in
 * map/health.ts, and does nothing while the table is frozen. A monster brought to 0
 * dies and leaves the map, and a decal where it fell; a player is down and stays, in a pool. A
 * token without numbers takes nothing, but still shows the hit. attackerId is who it comes from, a
 * token on the map being played, for a player their own or a companion, whose name and colour go in
 * the hit log. Those in halved take half the
 * damage, see hitOn in map/health.ts. A spell plays along with the damage, as cast plays it.
 */
export const hit = mutation({
    args: {
        sessionId: v.id('sessions'),
        tokenIds: v.array(v.id('tokens')),
        kind: v.union(v.literal('attack'), v.literal('heal')),
        amount: v.number(),
        attackerId: v.optional(v.id('tokens')),
        halved: v.optional(v.array(v.id('tokens'))),
        spell: v.optional(v.object(spellFields)),
    },
    handler: async (ctx, { sessionId, tokenIds, kind, amount, attackerId, halved = [], spell }) =>
    {
        const userId = await requireUser(ctx);
        const session = await sessionOf(ctx, sessionId);
        const host = session.ownerId === userId;
        const scenarioId = session.activeScenarioId;
        const fight = await fightOf(ctx, sessionId);
        const own = host ? null : await ownToken(ctx, sessionId, userId);

        if (!host && !own)
            throw new ConvexError('Join the session to damage or heal.');

        await limit(ctx, userId, 'hit');

        if (!session.live || !scenarioId)
            throw new ConvexError('The session is not running.');

        if (host)
            await touch(ctx, session);

        if (!host && session.frozen === true)
            throw new ConvexError('The GM froze the table.');

        if (own && (await waitsTurn(ctx, fight, own._id)))
            throw new ConvexError('Wait for your turn.');

        const attacker = attackerId ? await ctx.db.get('tokens', attackerId) : null;

        if (attackerId && (!attacker || attacker.sessionId !== sessionId || attacker.scenarioId !== scenarioId || attacker.tray === true || attacker.away === true))
            throw new ConvexError('That token is not on the map.');

        if (own && attacker && !belongsTo(attacker, own._id))
            throw new ConvexError('That is not your token.');

        const by = attacker ?? own;
        const played = spell ? await spellOf(ctx, session, userId, spell) : null;
        const points = Number.isFinite(amount) ? Math.min(9999, Math.max(0, Math.round(amount))) : 0;
        const targets = [];
        const logged: Doc<'hitLog'>['targets'] = [];
        let room = maxDecals - (await decalsOf(ctx, sessionId)).length;

        for (const tokenId of new Set(tokenIds.slice(0, maxTargets)))
        {
            const token = await ctx.db.get('tokens', tokenId);

            if (!token || token.sessionId !== sessionId || token.scenarioId !== scenarioId || token.tray === true || token.away === true)
                continue;

            if (own && !shownTo(token, own._id))
                continue;

            if (own && kind === 'attack' && !mayHurt(fight !== undefined, own._id, { id: token._id, summonOf: token.summonOf }))
                continue;

            const { after, died, downed } = hitOn(token, kind, points, halved.includes(tokenId));
            const seen = shownTo(token, null);
            const ownerId = token.kind === 'player' ? (token.summonOf ?? token._id) : undefined;

            targets.push({ x: token.x, y: token.y, size: token.size, seen, ownerId, died });

            const entry: Doc<'hitLog'>['targets'][number] = {
                tokenId,
                name: token.name,
                color: token.color,
                before: after ? { hp: token.hp ?? 0, tempHp: token.tempHp ?? 0, conditions: token.conditions } : undefined,
                after: after ?? undefined,
                killed: died && !token.summonOf ? standing(token) : undefined,
                trayed: died && token.summonOf ? true : undefined,
                half: kind === 'attack' && halved.includes(tokenId) ? true : undefined,
            };

            logged.push(entry);

            // A summon brought to 0 vanishes off the map, for its player to summon again, see summons.ts.
            if (died && token.summonOf)
            {
                await dropDraftOf(ctx, tokenId);
                await ctx.db.patch('tokens', tokenId, { ...after, tray: true, path: undefined, movedAt: undefined });
            }
            else if (died)
                await dropToken(ctx, token);
            else if (after)
                await ctx.db.patch('tokens', tokenId, after);

            // Blood where a monster fell, or under a player going down, staying once they are up.
            if ((died || downed) && room-- > 0)
            {
                const pool = { sessionId, scenarioId, x: token.x, y: token.y, size: token.size, seen };

                entry.decalId = await ctx.db.insert('decals', downed ? { ...pool, scale: downedPool } : pool);
            }

        }

        if (targets.length === 0)
            return null;

        if (played)
            await playSpell(ctx, played);

        if (fight)
            await logHit(ctx, { sessionId, by: by ? by.name : 'GM', color: by ? by.color : gmColorOf(session), kind, amount: points, targets: logged });

        const doc = await ctx.db
            .query('hits')
            .withIndex('by_sessionId', (q) => q.eq('sessionId', sessionId))
            .unique();
        const row = { sessionId, scenarioId, kind, at: Date.now(), targets };

        if (doc)
            await ctx.db.replace('hits', doc._id, row);
        else
            await ctx.db.insert('hits', row);

        await ctx.scheduler.runAfter(effectLife, internal.play.dropEffect, { table: 'hits', sessionId, at: row.at });

        return null;
    },
});

/** How long a path drawn but not walked shows without a change, so one left behind still goes. */
const draftLife = 5 * 60 * 1000;

function draftOf(ctx: QueryCtx, tokenId: Id<'tokens'>)
{
    return ctx.db
        .query('drafts')
        .withIndex('by_tokenId', (q) => q.eq('tokenId', tokenId))
        .unique();
}

export async function dropDraftOf(ctx: MutationCtx, tokenId: Id<'tokens'>)
{
    const doc = await draftOf(ctx, tokenId);

    if (doc)
        await ctx.db.delete('drafts', doc._id);

}

/**
 * Takes a token off the table with its own picture, unless a copy of it still shows it. A saved
 * character's or companion's stays. What
 * happens to a player's things is in releaseLoot in loot.ts.
 */
export async function dropToken(ctx: MutationCtx, token: Doc<'tokens'>)
{
    if (token.kind === 'player' && !token.summonOf)
        await releaseLoot(ctx, token);

    await ctx.db.delete('tokens', token._id);
    await dropDraftOf(ctx, token._id);

    if (token.avatarId)
        await dropShared(ctx, token.avatarId);

}

/**
 * The paths players are drawing on the map being played, or waiting to walk, for everyone at the
 * table but whoever draws each one, whose own screen shows it already. Only players' paths are
 * shared: a monster's is the GM's plan, and only the GM view shows it. A path starts at its
 * token, so one of a token a player does not get stays off their phone. With asPlayer the host
 * gets the ones they draw too: the Player view on the table screen runs as the host, but does
 * not show what the GM view draws, see PlayerView.tsx.
 */
export const drafts = query({
    args: { sessionId: v.id('sessions'), asPlayer: v.optional(v.boolean()) },
    handler: async (ctx, { sessionId, asPlayer }): Promise<Draft[]> =>
    {
        const session = await memberOf(ctx, sessionId);
        const userId = await getAuthUserId(ctx);

        if (!userId || !session || !session.live)
            return [];

        const docs = await ctx.db
            .query('drafts')
            .withIndex('by_sessionId', (q) => q.eq('sessionId', sessionId))
            .take(maxPlayers * 2);

        const host = session.ownerId === userId && asPlayer !== true;
        const mine = await ownToken(ctx, sessionId, userId);
        const shared: Draft[] = [];

        for (const { scenarioId, userId: drawnBy, tokenId, points, feet } of docs)
        {
            if (scenarioId !== session.activeScenarioId || (asPlayer !== true && drawnBy === userId))
                continue;

            const token = host ? null : await ctx.db.get('tokens', tokenId);

            if (host || (token && shownTo(token, mine?._id ?? null)))
                shared.push({ id: tokenId, points, feet });

        }

        return shared;
    },
});

/**
 * A player's path as it is drawn, or null once it is walked or dropped. The host draws for any
 * player, a player only for their own token, while the session is live and not frozen.
 */
export const draw = mutation({
    args: {
        tokenId: v.id('tokens'),
        points: v.union(v.array(v.object({ x: v.number(), y: v.number() })), v.null()),
        feet: v.number(),
    },
    handler: async (ctx, { tokenId, points, feet }) =>
    {
        const userId = await requireUser(ctx);
        const token = await ctx.db.get('tokens', tokenId);

        if (!token || token.kind !== 'player' || token.away)
            return null;

        const session = await sessionOf(ctx, token.sessionId);
        const host = session.ownerId === userId;

        const owner = host ? null : await controllerOf(ctx, token, userId);

        if (!host && !owner)
            throw new ConvexError('That is not your token.');

        const allowed = session.live === true && token.scenarioId === session.activeScenarioId && (host || (session.frozen !== true && !(await waitsTurn(ctx, await fightOf(ctx, token.sessionId), owner?._id ?? tokenId))));
        const scenario = points && allowed ? await scenarioOf(ctx, token.sessionId, token.scenarioId) : null;

        if (!points || !scenario)
        {
            await dropDraftOf(ctx, tokenId);

            return null;
        }

        if (points.length > maxPathPoints)
            throw new ConvexError('That path is too long.');

        // Over the rate the path only shows a moment late, so nothing is said.
        if (!(await spend(ctx, userId, 'drag')))
            return null;

        if (!points.every((point) => onScenario(scenario, point)))
            throw new ConvexError('That is off the map.');

        const doc = await draftOf(ctx, tokenId);
        const draft = {
            sessionId: token.sessionId,
            scenarioId: token.scenarioId,
            tokenId,
            userId,
            points,
            feet: Math.round(clamp(feet, 0, 100000)),
            at: Date.now(),
        };

        if (doc)
        {
            await ctx.db.replace('drafts', doc._id, draft);

            return null;
        }

        const draftId = await ctx.db.insert('drafts', draft);

        await ctx.scheduler.runAfter(draftLife, internal.play.dropDraft, { draftId });

        return null;
    },
});

/** Drops a path nobody has changed in a while, or checks again when it last changed. */
export const dropDraft = internalMutation({
    args: { draftId: v.id('drafts') },
    handler: async (ctx, { draftId }) =>
    {
        const doc = await ctx.db.get('drafts', draftId);

        if (!doc)
            return null;

        const left = doc.at + draftLife - Date.now();

        if (left > 0)
            await ctx.scheduler.runAfter(left, internal.play.dropDraft, { draftId });
        else
            await ctx.db.delete('drafts', draftId);

        return null;
    },
});

/** How long a ruler or area shows without a change, so one left by a closed phone still goes. */
const markLife = 60 * 1000;

/**
 * The rulers and areas of effect being dragged out on the map being played, for everyone at the
 * table but whoever drags each one, whose own screen draws it. With asPlayer the host gets their
 * own too, for the Player view on the table screen, like drafts.
 */
export const marks = query({
    args: { sessionId: v.id('sessions'), asPlayer: v.optional(v.boolean()) },
    handler: async (ctx, { sessionId, asPlayer }): Promise<SharedMark[]> =>
    {
        const session = await memberOf(ctx, sessionId);
        const userId = await getAuthUserId(ctx);

        if (!session || !session.live)
            return [];

        const docs = await ctx.db
            .query('marks')
            .withIndex('by_sessionId_and_userId', (q) => q.eq('sessionId', sessionId))
            .take(maxPlayers + 1);
        const host = session.ownerId === userId && asPlayer !== true;

        return docs
            .filter((doc) => doc.scenarioId === session.activeScenarioId && (asPlayer === true || doc.userId !== userId) && (host || doc.secret !== true))
            .map(({ _id, kind, from, to, rise, color }) => ({ id: _id, kind, from, to, rise, color }));
    },
});

/**
 * Someone at the table drags out a ruler or an area, or lets go of it with null. The host and
 * players who joined, on the map being played, while the session is live. Frozen or not: measuring
 * is talking, not moving.
 */
export const mark = mutation({
    args: {
        sessionId: v.id('sessions'),
        mark: v.union(
            v.object({
                kind: markKindValidator,
                from: v.object({ x: v.number(), y: v.number() }),
                to: v.object({ x: v.number(), y: v.number() }),
                rise: v.optional(v.number()),
            }),
            v.null(),
        ),
    },
    handler: async (ctx, { sessionId, mark }) =>
    {
        const userId = await requireUser(ctx);
        const session = await sessionOf(ctx, sessionId);
        const token = session.ownerId === userId ? null : await ownToken(ctx, sessionId, userId);
        const doc = await ctx.db
            .query('marks')
            .withIndex('by_sessionId_and_userId', (q) => q.eq('sessionId', sessionId).eq('userId', userId))
            .unique();
        const finite = mark !== null && [mark.from.x, mark.from.y, mark.to.x, mark.to.y].every(Number.isFinite);
        const atTable = session.ownerId === userId || token !== null;

        if (!mark || !finite || !atTable || session.live !== true || !session.activeScenarioId)
        {
            if (doc)
                await ctx.db.delete('marks', doc._id);

            return null;
        }

        if (!(await spend(ctx, userId, 'drag')))
            return null;

        const secret = await givesAway(ctx, sessionId, session.activeScenarioId, [mark.from, mark.to], token?._id ?? null);
        const row = {
            sessionId,
            scenarioId: session.activeScenarioId,
            userId,
            ...mark,
            secret: secret || undefined,
            rise: mark.rise === undefined || !Number.isFinite(mark.rise) ? undefined : Math.min(9999, Math.abs(Math.round(mark.rise))),
            color: token?.color ?? gmColorOf(session),
            at: Date.now(),
        };

        if (doc)
        {
            await ctx.db.replace('marks', doc._id, row);

            return null;
        }

        const markId = await ctx.db.insert('marks', row);

        await ctx.scheduler.runAfter(markLife, internal.play.dropMark, { markId });

        return null;
    },
});

/** Every line drawn in a session, on any map, oldest first. */
async function drawingsOf(ctx: QueryCtx, sessionId: Id<'sessions'>): Promise<Doc<'drawings'>[]>
{
    const docs = await ctx.db
        .query('drawings')
        .withIndex('by_sessionId_and_key', (q) => q.eq('sessionId', sessionId))
        .take(maxDrawings * (maxPlayers + 1));

    return docs.sort((a, b) => a._creationTime - b._creationTime);
}

/**
 * Clears what only lasts a moment at the table, when it closes or the session is deleted: pings,
 * spells and hits, which would play again once it opens, paths and rulers half drawn, the lines
 * drawn and the dice log.
 */
export async function clearPassing(ctx: MutationCtx, sessionId: Id<'sessions'>)
{
    for (const table of ['pings', 'casts', 'hits'] as const)
    {
        const doc = await ctx.db
            .query(table)
            .withIndex('by_sessionId', (q) => q.eq('sessionId', sessionId))
            .unique();

        if (doc)
            await ctx.db.delete(table, doc._id);

    }

    const drafts = await ctx.db
        .query('drafts')
        .withIndex('by_sessionId', (q) => q.eq('sessionId', sessionId))
        .take(100);

    for (const draft of drafts)
        await ctx.db.delete('drafts', draft._id);

    const marks = await ctx.db
        .query('marks')
        .withIndex('by_sessionId_and_userId', (q) => q.eq('sessionId', sessionId))
        .take(100);

    for (const mark of marks)
        await ctx.db.delete('marks', mark._id);

    for (const drawing of await drawingsOf(ctx, sessionId))
        await ctx.db.delete('drawings', drawing._id);

    await clearRolls(ctx, sessionId);
}

/**
 * The lines drawn on the map being played, for the host and the players, the drawer's own too:
 * once let go, only this shows it. Each says whether the asker may erase it.
 */
export const drawings = query({
    args: { sessionId: v.id('sessions') },
    handler: async (ctx, { sessionId }): Promise<Drawing[]> =>
    {
        const session = await memberOf(ctx, sessionId);
        const userId = await getAuthUserId(ctx);

        if (!session || !session.live)
            return [];

        const host = session.ownerId === userId;

        return (await drawingsOf(ctx, sessionId))
            .filter((doc) => doc.scenarioId === session.activeScenarioId)
            .map((doc) => ({ id: doc._id, points: doc.points, color: doc.color, width: doc.width, erasable: host || doc.userId === userId }));
    },
});

/**
 * Someone at the table starts a line with a key their screen made up, or sends its points so far.
 * The host and players who joined, on the map being played, while the session is live. Frozen or
 * not, like a ruler. The pen counts only for a new line: one keeps how it started.
 */
export const drawLine = mutation({
    args: {
        sessionId: v.id('sessions'),
        key: v.string(),
        points: v.array(v.object({ x: v.number(), y: v.number() })),
        pen: v.object({ color: v.optional(v.string()), width: v.number() }),
    },
    handler: async (ctx, { sessionId, key, points, pen }) =>
    {
        const userId = await requireUser(ctx);
        const session = await sessionOf(ctx, sessionId);
        const token = session.ownerId === userId ? null : await ownToken(ctx, sessionId, userId);
        const atTable = session.ownerId === userId || token !== null;
        const fine = key.length > 0 && key.length <= 64 && points.length > 0 && points.length <= maxDrawingPoints && points.every((point) => Number.isFinite(point.x) && Number.isFinite(point.y));

        // Refused out loud, so the drawer's screen drops the line it still shows, see drawTool.
        if (!fine || !atTable || session.live !== true || !session.activeScenarioId)
            throw new ConvexError('That line could not be drawn.');

        await limit(ctx, userId, 'drag');

        const doc = await ctx.db
            .query('drawings')
            .withIndex('by_sessionId_and_key', (q) => q.eq('sessionId', sessionId).eq('key', key))
            .unique();

        if (doc)
        {
            if (doc.userId !== userId)
                throw new ConvexError('That line could not be drawn.');

            await ctx.db.patch('drawings', doc._id, { points });

            return null;
        }

        // Past the limit the oldest go, so drawing never just stops working.
        const own = (await drawingsOf(ctx, sessionId)).filter((other) => other.userId === userId);

        for (const old of own.slice(0, Math.max(0, own.length - maxDrawings + 1)))
            await ctx.db.delete('drawings', old._id);

        const color = pen.color !== undefined && colourPattern.test(pen.color) ? pen.color : (token?.color ?? gmColorOf(session));
        const width = Number.isFinite(pen.width) ? Math.min(Math.max(pen.width, penWidths.min), penWidths.max) : penWidths.start;

        await ctx.db.insert('drawings', { sessionId, scenarioId: session.activeScenarioId, userId, key, color, width, points });

        return null;
    },
});

/** Erases lines: a player only their own, the host any. */
export const eraseDrawings = mutation({
    args: { sessionId: v.id('sessions'), drawingIds: v.array(v.id('drawings')) },
    handler: async (ctx, { sessionId, drawingIds }) =>
    {
        const userId = await requireUser(ctx);
        const session = await sessionOf(ctx, sessionId);

        for (const drawingId of drawingIds.slice(0, maxDrawings * (maxPlayers + 1)))
        {
            const doc = await ctx.db.get('drawings', drawingId);

            if (doc && doc.sessionId === sessionId && (doc.userId === userId || session.ownerId === userId))
                await ctx.db.delete('drawings', drawingId);
        }

        return null;
    },
});

/** Drops a ruler or area that has not changed for markLife, or looks again once it would have. */
export const dropMark = internalMutation({
    args: { markId: v.id('marks') },
    handler: async (ctx, { markId }) =>
    {
        const doc = await ctx.db.get('marks', markId);

        if (!doc)
            return null;

        const left = doc.at + markLife - Date.now();

        if (left > 0)
            await ctx.scheduler.runAfter(left, internal.play.dropMark, { markId });
        else
            await ctx.db.delete('marks', markId);

        return null;
    },
});
