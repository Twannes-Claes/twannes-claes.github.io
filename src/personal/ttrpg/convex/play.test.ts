/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { describe, expect, test, vi } from 'vitest';

import type { Scenario } from '../types';

import { api } from './_generated/api';
import type { Id } from './_generated/dataModel';
import schema from './schema';

/*
 * The rules of a session being played, see play.ts, driven as the GM, two players and a stranger
 * against an in-memory backend. Run with `npm test`.
 */

const modules = import.meta.glob('./**/*.ts');

/** A cave split by a wall at x 500: players spawn on the left, the Ogre stands on the right. */
const cave: Scenario = {
    id: 'cave',
    name: 'Cave',
    width: 1000,
    height: 500,
    background: null,
    grid: { type: 'square', hexOrientation: 'pointy', size: 50, offsetX: 0, offsetY: 0, feetPerCell: 5, color: '#000000', opacity: 0.2, visible: true },
    props: [
        { id: 'rock', src: 'https://example.com/rock.webp', x: 50, y: 50, width: 50, height: 50, rotation: 0 },
        { id: 'chest', src: 'https://example.com/chest.webp', x: 50, y: 400, width: 50, height: 50, rotation: 0, hidden: true },
    ],
    walls: [{ id: 'wall', x1: 500, y1: 0, x2: 500, y2: 500, blocksSight: true, blocksMove: true }],
    notes: [{ id: 'trap', x: 300, y: 300, title: 'Trap', text: 'The floor gives way.' }],
    spawn: { x: 125, y: 125 },
};

const password = 'moon';

/**
 * A live session on the cave with Alice and Bob joined, anonymous like real players, and three
 * monsters: the Goblin in plain sight, the Ogre behind the wall, the Imp in sight but hidden.
 */
async function table()
{
    const t = convexTest(schema, modules);
    const seed = await t.run(async (ctx) =>
    {
        const gm = await ctx.db.insert('users', { name: 'GM' });
        const alice = await ctx.db.insert('users', { isAnonymous: true });
        const bob = await ctx.db.insert('users', { isAnonymous: true });
        const stranger = await ctx.db.insert('users', { isAnonymous: true });

        await ctx.db.insert('hosts', { userId: gm, approvedAt: 0 });

        const sessionId = await ctx.db.insert('sessions', { ownerId: gm, name: 'Night', order: [cave.id], updatedAt: 0 });

        await ctx.db.insert('scenarios', { sessionId, scenario: cave });

        const monster = (name: string, x: number, hidden?: boolean) =>
            ctx.db.insert('tokens', { sessionId, scenarioId: cave.id, kind: 'npc', name, color: '#aa0000', size: 'medium', speed: 30, x, y: 125, hp: 10, maxHp: 10, tempHp: 0, ac: 12, perception: 10, hidden });

        return { gm, alice, bob, stranger, sessionId, goblin: await monster('Goblin', 275), ogre: await monster('Ogre', 775), imp: await monster('Imp', 325, true) };
    });
    const as = (userId: Id<'users'>) => t.withIdentity({ subject: `${userId}|test` });
    const { sessionId } = seed;

    await as(seed.gm).mutation(api.play.start, { sessionId, password, scenarioId: cave.id, freshFog: true });

    const join = async (userId: Id<'users'>, name: string) =>
    {
        const tokenId = await as(userId).mutation(api.play.join, { sessionId, password, name, color: '#3366ff', maxHp: 20, ac: 14, perception: 12, size: 'medium' });

        if (!tokenId)
            throw new Error(`${name} could not join.`);

        return tokenId;
    };

    const aliceToken = await join(seed.alice, 'Alice');
    const bobToken = await join(seed.bob, 'Bob');
    const tokenAt = (tokenId: Id<'tokens'>) => t.run((ctx) => ctx.db.get('tokens', tokenId));

    return { t, ...seed, aliceToken, bobToken, gmAs: as(seed.gm), aliceAs: as(seed.alice), bobAs: as(seed.bob), strangerAs: as(seed.stranger), tokenAt };
}

/** A walk from a token's cell to the next one on the right, the way a phone draws it. */
async function stepRight(tokenAt: (id: Id<'tokens'>) => Promise<{ x: number; y: number } | null>, tokenId: Id<'tokens'>)
{
    const from = await tokenAt(tokenId);

    if (!from)
        throw new Error('The token is gone.');

    const to = { x: from.x + 50, y: from.y };

    return { tokenId, ...to, path: [{ x: from.x, y: from.y }, to] };
}

describe('sight', () =>
{
    test('a player sees monsters in sight, never one behind a wall or hidden by the GM', async () =>
    {
        const { aliceAs, gmAs, sessionId } = await table();
        const names = (tokens: { name: string }[] | null) => (tokens ?? []).map((token) => token.name).sort();

        expect(names(await aliceAs.query(api.play.tokens, { sessionId }))).toEqual(['Alice', 'Bob', 'Goblin']);
        expect(names(await gmAs.query(api.play.tokens, { sessionId }))).toEqual(['Alice', 'Bob', 'Goblin', 'Imp', 'Ogre']);
        expect(names(await gmAs.query(api.play.tokens, { sessionId, asPlayer: true }))).toEqual(['Alice', 'Bob', 'Goblin']);
    });

    test('a player gets their own numbers, and of the rest only how hurt each looks', async () =>
    {
        const { aliceAs, gmAs, sessionId } = await table();
        const tokens = (await aliceAs.query(api.play.tokens, { sessionId })) ?? [];
        const byName = (name: string) => tokens.find((token) => token.name === name);

        expect(byName('Alice')?.hp).toBe(20);
        expect(byName('Bob')?.hp).toBeUndefined();
        expect(byName('Goblin')?.hp).toBeUndefined();
        expect(byName('Goblin')?.ac).toBeUndefined();
        expect((await gmAs.query(api.play.tokens, { sessionId }))?.find((token) => token.name === 'Goblin')?.hp).toBe(10);
    });

    test('a monster the GM drags past the wall comes into sight', async () =>
    {
        const { aliceAs, gmAs, ogre, sessionId } = await table();

        await gmAs.mutation(api.play.move, { tokenId: ogre, x: 425, y: 125 });

        expect((await aliceAs.query(api.play.tokens, { sessionId }))?.some((token) => token.name === 'Ogre')).toBe(true);
    });

    test('a player gets the map without the GM notes and hidden props', async () =>
    {
        const { aliceAs, gmAs, sessionId } = await table();
        const map = await aliceAs.query(api.play.scenario, { sessionId });

        expect(map?.notes).toBeUndefined();
        expect(map?.props.map((prop) => prop.id)).toEqual(['rock']);
        await expect(aliceAs.query(api.sessions.load, { sessionId })).rejects.toThrow(/Only hosts/);
        expect((await gmAs.query(api.sessions.load, { sessionId })).scenarios[0].notes).toHaveLength(1);
    });

    test('a stranger gets nothing of the table', async () =>
    {
        const { strangerAs, t, sessionId } = await table();

        expect(await strangerAs.query(api.play.tokens, { sessionId })).toBeNull();
        expect(await strangerAs.query(api.play.scenario, { sessionId })).toBeNull();
        expect(await strangerAs.query(api.play.fog, { sessionId })).toBeNull();
        expect(await strangerAs.query(api.chat.list, { sessionId })).toEqual([]);
        expect(await strangerAs.query(api.dice.list, { sessionId })).toEqual([]);
        expect(await t.query(api.play.tokens, { sessionId })).toBeNull();
        await expect(strangerAs.query(api.play.monsters, { sessionId })).rejects.toThrow(/Only hosts/);
    });

    test('only the GM hears the password, the whole fight and the hit log', async () =>
    {
        const { aliceAs, gmAs, sessionId, aliceToken } = await table();

        await gmAs.mutation(api.play.setInitiative, { sessionId, initiative: { begun: true, round: 1, order: [{ tokenId: aliceToken, roll: 12 }], turn: aliceToken } });

        const player = await aliceAs.query(api.play.status, { sessionId: sessionId as string });
        const gm = await gmAs.query(api.play.status, { sessionId: sessionId as string });

        expect(player?.password).toBeNull();
        expect(player?.initiative).toBeNull();
        expect(player?.fight?.turn).toBe(aliceToken);
        expect(gm?.password).toBe(password);
        expect(gm?.initiative?.order).toHaveLength(1);
        expect(await aliceAs.query(api.hitLog.list, { sessionId })).toEqual([]);
    });

    test('a hidden monster\'s turn is only an enemy\'s to players', async () =>
    {
        const { aliceAs, gmAs, sessionId, goblin, imp } = await table();
        const turnOf = async (turn: Id<'tokens'>) =>
        {
            await gmAs.mutation(api.play.setInitiative, { sessionId, initiative: { begun: true, round: 1, order: [{ tokenId: goblin, roll: 12 }, { tokenId: imp, roll: 8 }], turn } });

            return (await aliceAs.query(api.play.status, { sessionId: sessionId as string }))?.fight?.turn;
        };

        expect(await turnOf(goblin)).toBe(goblin);
        expect(await turnOf(imp)).toBe('enemy');
    });

    test('Up next tells a player their turn is coming', async () =>
    {
        const { aliceAs, bobAs, gmAs, sessionId, aliceToken, bobToken } = await table();

        await gmAs.mutation(api.play.setUpNext, { sessionId, upNext: true });
        await gmAs.mutation(api.play.setInitiative, { sessionId, initiative: { begun: true, round: 1, order: [{ tokenId: aliceToken, roll: 12 }, { tokenId: bobToken, roll: 8 }], turn: aliceToken } });

        expect((await bobAs.query(api.play.status, { sessionId: sessionId as string }))?.fight?.upNext).toBe(true);
        expect((await aliceAs.query(api.play.status, { sessionId: sessionId as string }))?.fight?.upNext).toBe(false);
    });

    test('fog of war: the table reads it, only the GM writes it', async () =>
    {
        const { aliceAs, gmAs, sessionId } = await table();
        const fog = { sessionId, scenarioId: cave.id, epoch: 0, columns: 4, rows: 2, seen: new Uint8Array([0b1010_0101]).buffer };

        await gmAs.mutation(api.play.saveFog, fog);
        await expect(aliceAs.mutation(api.play.saveFog, fog)).rejects.toThrow(/Only hosts/);
        await expect(aliceAs.mutation(api.play.resetFog, { sessionId })).rejects.toThrow(/Only hosts/);
        expect((await aliceAs.query(api.play.fog, { sessionId }))?.columns).toBe(4);
    });
});

describe('moves', () =>
{
    test('a player walks their own token along a drawn path', async () =>
    {
        const { aliceAs, aliceToken, tokenAt } = await table();
        const step = await stepRight(tokenAt, aliceToken);

        await aliceAs.mutation(api.play.move, step);

        expect(await tokenAt(aliceToken)).toMatchObject({ x: step.x, y: step.y });
    });

    test('a player cannot move another player, a monster, or teleport', async () =>
    {
        const { aliceAs, strangerAs, aliceToken, bobToken, goblin, tokenAt } = await table();
        const own = await stepRight(tokenAt, aliceToken);

        await expect(aliceAs.mutation(api.play.move, await stepRight(tokenAt, bobToken))).rejects.toThrow(/not your token/);
        await expect(aliceAs.mutation(api.play.move, await stepRight(tokenAt, goblin))).rejects.toThrow(/not your token/);
        await expect(strangerAs.mutation(api.play.move, own)).rejects.toThrow(/not your token/);
        await expect(aliceAs.mutation(api.play.move, { tokenId: aliceToken, x: own.x, y: own.y })).rejects.toThrow(/Draw the path/);
        await expect(aliceAs.mutation(api.play.move, { ...own, path: [{ x: 400, y: 400 }, { x: own.x, y: own.y }] })).rejects.toThrow(/does not start at your token/);
    });

    test('a wall stops a player, not the GM', async () =>
    {
        const { aliceAs, gmAs, aliceToken, tokenAt } = await table();
        const from = await tokenAt(aliceToken);
        const across = { tokenId: aliceToken, x: 625, y: 125, path: [{ x: from?.x ?? 0, y: from?.y ?? 0 }, { x: 625, y: 125 }] };

        await expect(aliceAs.mutation(api.play.move, across)).rejects.toThrow(/wall/);
        await gmAs.mutation(api.play.move, across);

        expect(await tokenAt(aliceToken)).toMatchObject({ x: 625, y: 125 });
    });

    test('a frozen table holds players', async () =>
    {
        const { aliceAs, gmAs, sessionId, aliceToken, tokenAt } = await table();

        await gmAs.mutation(api.play.freeze, { sessionId, frozen: true });

        await expect(aliceAs.mutation(api.play.move, await stepRight(tokenAt, aliceToken))).rejects.toThrow(/paused/);
        await expect(aliceAs.mutation(api.play.freeze, { sessionId, frozen: false })).rejects.toThrow(/Only hosts/);
    });
});

describe('turns', () =>
{
    test('rolls first, then only whose turn it is moves, and only they end it', async () =>
    {
        const { aliceAs, bobAs, gmAs, sessionId, aliceToken, bobToken, tokenAt } = await table();

        await gmAs.mutation(api.play.setInitiative, { sessionId, initiative: { begun: false, round: 1, order: [], turn: null } });
        await expect(aliceAs.mutation(api.play.move, await stepRight(tokenAt, aliceToken))).rejects.toThrow(/Wait for your turn/);

        await aliceAs.mutation(api.play.rollInitiative, { sessionId, roll: 18 });
        await bobAs.mutation(api.play.rollInitiative, { sessionId, roll: 7 });

        const rolled = await gmAs.query(api.play.status, { sessionId: sessionId as string });

        expect(rolled?.initiative?.order.map((entry) => entry.tokenId)).toEqual([aliceToken, bobToken]);
        await gmAs.mutation(api.play.setInitiative, { sessionId, initiative: { ...rolled!.initiative!, begun: true, turn: aliceToken } });

        await expect(bobAs.mutation(api.play.move, await stepRight(tokenAt, bobToken))).rejects.toThrow(/Wait for your turn/);
        await aliceAs.mutation(api.play.move, await stepRight(tokenAt, aliceToken));

        // Bob ending Alice's turn is quietly nothing.
        await bobAs.mutation(api.play.endTurn, { sessionId });
        expect((await gmAs.query(api.play.status, { sessionId: sessionId as string }))?.initiative?.turn).toBe(aliceToken);

        await aliceAs.mutation(api.play.endTurn, { sessionId });
        expect((await gmAs.query(api.play.status, { sessionId: sessionId as string }))?.initiative?.turn).toBe(bobToken);
        await bobAs.mutation(api.play.move, await stepRight(tokenAt, bobToken));
    });

    test('players cannot run the fight themselves', async () =>
    {
        const { aliceAs, sessionId, aliceToken } = await table();

        await expect(aliceAs.mutation(api.play.setInitiative, { sessionId, initiative: { begun: true, round: 1, order: [{ tokenId: aliceToken, roll: 30 }], turn: aliceToken } })).rejects.toThrow(/Only hosts/);
        await expect(aliceAs.mutation(api.play.rollInitiative, { sessionId, roll: 18 })).rejects.toThrow(/no fight/);
    });
});

describe('hits', () =>
{
    const fight = (aliceToken: Id<'tokens'>) => ({ begun: true, round: 1, order: [{ tokenId: aliceToken, roll: 15 }], turn: aliceToken });

    test('outside a fight a player only hurts themselves', async () =>
    {
        const { aliceAs, sessionId, aliceToken, goblin, bobToken, tokenAt } = await table();

        await aliceAs.mutation(api.play.hit, { sessionId, tokenIds: [goblin, bobToken, aliceToken], kind: 'attack', amount: 3 });

        expect((await tokenAt(goblin))?.hp).toBe(10);
        expect((await tokenAt(bobToken))?.hp).toBe(20);
        expect((await tokenAt(aliceToken))?.hp).toBe(17);
    });

    test('in a fight a player hits what they see, never what is hidden or behind the wall', async () =>
    {
        const { aliceAs, gmAs, sessionId, aliceToken, goblin, ogre, imp, tokenAt } = await table();

        await gmAs.mutation(api.play.setInitiative, { sessionId, initiative: fight(aliceToken) });
        await aliceAs.mutation(api.play.hit, { sessionId, tokenIds: [goblin, ogre, imp], kind: 'attack', amount: 4 });

        expect((await tokenAt(goblin))?.hp).toBe(6);
        expect((await tokenAt(ogre))?.hp).toBe(10);
        expect((await tokenAt(imp))?.hp).toBe(10);
    });

    test('a player waits for their turn to hit, and not while frozen', async () =>
    {
        const { aliceAs, bobAs, gmAs, sessionId, aliceToken, bobToken, goblin } = await table();
        const swing = { sessionId, tokenIds: [goblin], kind: 'attack' as const, amount: 4 };

        await gmAs.mutation(api.play.setInitiative, { sessionId, initiative: { ...fight(aliceToken), order: [{ tokenId: aliceToken, roll: 15 }, { tokenId: bobToken, roll: 9 }] } });
        await expect(bobAs.mutation(api.play.hit, swing)).rejects.toThrow(/Wait for your turn/);

        await gmAs.mutation(api.play.freeze, { sessionId, frozen: true });
        await expect(aliceAs.mutation(api.play.hit, swing)).rejects.toThrow(/froze/);
    });

    test('a monster brought to 0 dies and leaves blood, and undo brings it back', async () =>
    {
        const { aliceAs, gmAs, sessionId, aliceToken, goblin, tokenAt, t } = await table();

        await gmAs.mutation(api.play.setInitiative, { sessionId, initiative: fight(aliceToken) });
        await gmAs.mutation(api.play.hit, { sessionId, tokenIds: [goblin], kind: 'attack', amount: 25 });

        expect(await tokenAt(goblin)).toBeNull();
        expect(await aliceAs.query(api.play.decals, { sessionId })).toHaveLength(1);

        const [logged] = await gmAs.query(api.hitLog.list, { sessionId });
        const hitId = logged.id as Id<'hitLog'>;

        await expect(aliceAs.mutation(api.hitLog.undo, { sessionId, hitId })).rejects.toThrow(/Only hosts/);
        await gmAs.mutation(api.hitLog.undo, { sessionId, hitId });

        const back = await t.run((ctx) => ctx.db.query('tokens').collect());

        expect(back.find((token) => token.name === 'Goblin')?.hp).toBe(10);
    });

    test('the GM attacks as a monster on the map, a player never does', async () =>
    {
        const { aliceAs, gmAs, sessionId, aliceToken, bobToken, ogre, tokenAt } = await table();

        await gmAs.mutation(api.play.setInitiative, { sessionId, initiative: fight(aliceToken) });
        await gmAs.mutation(api.play.hit, { sessionId, tokenIds: [bobToken], kind: 'attack', amount: 5, attackerId: ogre });

        expect((await tokenAt(bobToken))?.hp).toBe(15);
        expect((await gmAs.query(api.hitLog.list, { sessionId }))[0].by).toBe('Ogre');
        await expect(aliceAs.mutation(api.play.hit, { sessionId, tokenIds: [bobToken], kind: 'attack', amount: 5, attackerId: ogre })).rejects.toThrow(/Only the GM/);

        await gmAs.mutation(api.play.stage, { tokenId: ogre, at: null, hidden: true });
        await expect(gmAs.mutation(api.play.hit, { sessionId, tokenIds: [bobToken], kind: 'attack', amount: 5, attackerId: ogre })).rejects.toThrow(/not on the map/);
    });

    test('a hit on a hidden monster shows players nothing', async () =>
    {
        const { aliceAs, gmAs, sessionId, aliceToken, imp } = await table();

        await gmAs.mutation(api.play.setInitiative, { sessionId, initiative: fight(aliceToken) });
        await gmAs.mutation(api.play.hit, { sessionId, tokenIds: [imp], kind: 'attack', amount: 2 });

        expect(await aliceAs.query(api.play.lastHit, { sessionId })).toBeNull();
        expect(await gmAs.query(api.play.lastHit, { sessionId })).not.toBeNull();
    });
});

describe('the GM only', () =>
{
    test('a player changes only their own numbers and conditions', async () =>
    {
        const { aliceAs, strangerAs, aliceToken, bobToken, goblin } = await table();
        const stats = { hp: 99, maxHp: 99, tempHp: 0, ac: 30, perception: 30 };

        await aliceAs.mutation(api.play.setStats, { tokenId: aliceToken, ...stats });
        await expect(aliceAs.mutation(api.play.setStats, { tokenId: bobToken, ...stats })).rejects.toThrow(/not your token/);
        await expect(aliceAs.mutation(api.play.setStats, { tokenId: goblin, ...stats })).rejects.toThrow(/not your token/);
        await expect(strangerAs.mutation(api.play.setConditions, { tokenId: aliceToken, conditions: [] })).rejects.toThrow(/not your token/);
    });

    test('a player cannot hide, stage, size or remove monsters, nor kick', async () =>
    {
        const { aliceAs, bobToken, imp } = await table();

        await expect(aliceAs.mutation(api.play.hide, { tokenId: imp, hidden: false })).rejects.toThrow(/Only hosts/);
        await expect(aliceAs.mutation(api.play.stage, { tokenId: imp, at: { x: 100, y: 100 }, hidden: false })).rejects.toThrow(/Only hosts/);
        await expect(aliceAs.mutation(api.play.setSize, { tokenId: imp, size: 'huge' })).rejects.toThrow(/Only hosts/);
        await expect(aliceAs.mutation(api.play.removeMonster, { tokenId: imp })).rejects.toThrow(/Only hosts/);
        await expect(aliceAs.mutation(api.play.kick, { tokenId: bobToken })).rejects.toThrow(/Only hosts/);
    });

    test('another host cannot touch the session', async () =>
    {
        const { t, sessionId, imp } = await table();
        const other = await t.run(async (ctx) =>
        {
            const userId = await ctx.db.insert('users', { name: 'Other GM' });

            await ctx.db.insert('hosts', { userId, approvedAt: 0 });

            return userId;
        });
        const otherAs = t.withIdentity({ subject: `${other}|test` });

        await expect(otherAs.mutation(api.play.hide, { tokenId: imp, hidden: false })).rejects.toThrow(/does not exist/);
        await expect(otherAs.query(api.sessions.load, { sessionId })).rejects.toThrow(/does not exist/);
        expect(await otherAs.query(api.play.tokens, { sessionId })).toBeNull();
    });

    test('a kicked player is gone and cannot join again until the next start', async () =>
    {
        const { bobAs, gmAs, sessionId, bobToken } = await table();
        const again = { sessionId, password, name: 'Bob', color: '#3366ff', maxHp: 20, ac: 14, perception: 12, size: 'medium' as const };

        await gmAs.mutation(api.play.kick, { tokenId: bobToken });

        expect(await bobAs.query(api.play.tokens, { sessionId })).toBeNull();
        await expect(bobAs.mutation(api.play.join, again)).rejects.toThrow(/removed you/);

        await gmAs.mutation(api.play.start, { sessionId, password, scenarioId: cave.id, freshFog: false });
        expect(await bobAs.mutation(api.play.join, again)).not.toBeNull();
    });
});

describe('joining', () =>
{
    test('a wrong password is refused, and guessing stops after ten', async () =>
    {
        const { strangerAs, sessionId } = await table();

        for (let miss = 0; miss < 10; miss++)
            expect(await strangerAs.mutation(api.play.check, { sessionId, password: `guess ${miss}` })).toBeNull();

        await expect(strangerAs.mutation(api.play.check, { sessionId, password })).rejects.toThrow(/Too many wrong passwords/);
    });

    test('a joined player is at the table once, and leaves with their token', async () =>
    {
        const { aliceAs, sessionId, aliceToken, tokenAt } = await table();

        await aliceAs.mutation(api.play.leave, { sessionId });

        expect(await tokenAt(aliceToken)).toBeNull();
        expect(await aliceAs.query(api.play.tokens, { sessionId })).toBeNull();
    });
});

describe('chat and dice', () =>
{
    test('whispers reach only who they are for, and only the GM sends handouts', async () =>
    {
        const { aliceAs, bobAs, gmAs, sessionId } = await table();

        await aliceAs.mutation(api.chat.send, { sessionId, text: 'Psst, GM', toGm: true });

        expect(await bobAs.query(api.chat.list, { sessionId })).toEqual([]);
        expect(await gmAs.query(api.chat.list, { sessionId })).toHaveLength(1);
        expect(await gmAs.query(api.chat.list, { sessionId, asPlayer: true })).toEqual([]);
        await expect(aliceAs.mutation(api.chat.send, { sessionId, text: 'A map!', handout: true })).rejects.toThrow(/Only the GM/);
    });

    test('a hidden roll is the GM only, and a player cannot roll hidden', async () =>
    {
        const { aliceAs, gmAs, sessionId } = await table();
        const d20 = { sessionId, sides: 20, count: 1, modifier: 0, hidden: true };

        await gmAs.mutation(api.dice.roll, d20);
        await aliceAs.mutation(api.dice.roll, d20);

        expect((await aliceAs.query(api.dice.list, { sessionId })).map((roll) => roll.name)).toEqual(['Alice']);
        expect(await gmAs.query(api.dice.list, { sessionId })).toHaveLength(2);
    });

    test('only the owner reads feedback', async () =>
    {
        const { aliceAs, gmAs, gm } = await table();

        await aliceAs.mutation(api.feedback.send, { kind: 'bug', text: 'The map is upside down.', context: { page: '/ttrpg', width: 375, height: 812, style: 'modern', theme: 'dark' } });

        await expect(aliceAs.query(api.feedback.list, {})).rejects.toThrow(/Only the owner/);
        await expect(gmAs.query(api.feedback.list, {})).rejects.toThrow(/Only the owner/);

        vi.stubEnv('OWNER_ID', gm);
        expect(await gmAs.query(api.feedback.list, {})).toHaveLength(1);
        vi.unstubAllEnvs();
    });
});
