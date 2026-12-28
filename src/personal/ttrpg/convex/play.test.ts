/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { describe, expect, test, vi } from 'vitest';

import type { Scenario } from '../types';

import { api, internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import { maxNotes, maxPlayers, maxSavedRolls, maxSoundBytes, maxSounds } from '../content/limits';
import { stashWorth } from '../content/loot';
import { nextTurn } from '../map/initiative';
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
 * A game with its table open on the cave with Alice and Bob joined, anonymous like real players, and three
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

        const sessionId = await ctx.db.insert('sessions', { ownerId: gm, name: 'Night', order: [cave.id], updatedAt: 0, played: true, password, activeScenarioId: cave.id });

        await ctx.db.insert('scenarios', { sessionId, scenario: cave });

        const monster = (name: string, x: number, hidden?: boolean) =>
            ctx.db.insert('tokens', { sessionId, scenarioId: cave.id, kind: 'npc', name, color: '#aa0000', size: 'medium', speed: 30, x, y: 125, hp: 10, maxHp: 10, tempHp: 0, ac: 12, perception: 10, hidden });

        return { gm, alice, bob, stranger, sessionId, goblin: await monster('Goblin', 275), ogre: await monster('Ogre', 775), imp: await monster('Imp', 325, true) };
    });
    const as = (userId: Id<'users'>) => t.withIdentity({ subject: `${userId}|test` });
    const { sessionId } = seed;

    await as(seed.gm).mutation(api.play.resume, { sessionId, scenarioId: cave.id });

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

describe('a GM who joined with a phone', () =>
{
    test('is a player there: no more to see or do than anyone, while the GM view keeps it all', async () =>
    {
        const { t, gmAs, aliceAs, bobAs, sessionId, aliceToken, bobToken, goblin, tokenAt } = await table();
        const gwen = await gmAs.mutation(api.play.join, { sessionId, password, name: 'Gwen', color: '#33ff66', maxHp: 20, ac: 14, perception: 12, size: 'medium' });

        if (!gwen)
            throw new Error('Gwen could not join.');

        const phone = { sessionId, joined: true };
        const seen = async (as: typeof gmAs, args: { joined?: boolean; asPlayer?: boolean }) => (await as.query(api.play.tokens, { sessionId, ...args })) ?? [];
        const names = (tokens: { name: string }[]) => tokens.map((token) => token.name).sort();

        // The map: what the others see, and the numbers of the own token only.
        const onPhone = await seen(gmAs, { joined: true });

        expect(names(onPhone)).toEqual(names(await seen(aliceAs, { joined: true })));
        expect(onPhone.filter((token) => token.ac !== undefined).map((token) => token.name)).toEqual(['Gwen']);
        expect(names(await seen(gmAs, {}))).toContain('Imp');

        // Invisible, the token shows on its own phone but not on the table screen, which is nobody's.
        await t.run((ctx) => ctx.db.patch('tokens', gwen, { conditions: [{ id: 'invisible' }] }));
        expect(names(await seen(gmAs, { joined: true }))).toContain('Gwen');
        expect(names(await seen(gmAs, { asPlayer: true }))).not.toContain('Gwen');
        expect((await gmAs.query(api.play.status, { sessionId, onTable: true }))?.mine).toBeNull();
        await t.run((ctx) => ctx.db.patch('tokens', gwen, { conditions: [] }));

        // Moving: only their own, along a path. The GM view still drags anyone anywhere.
        const from = await tokenAt(gwen);

        if (!from)
            throw new Error('Gwen is gone.');

        await expect(gmAs.mutation(api.play.move, { ...(await stepRight(tokenAt, aliceToken)), joined: true })).rejects.toThrow(/not your token/);
        await expect(gmAs.mutation(api.play.move, { tokenId: gwen, joined: true, x: from.x, y: from.y })).rejects.toThrow(/Draw the path/);
        await expect(gmAs.mutation(api.play.setAura, { tokenId: aliceToken, joined: true, feet: 10 })).rejects.toThrow(/not your token/);
        await gmAs.mutation(api.play.move, { tokenId: gwen, x: from.x, y: from.y });

        // Outside a fight nobody hurts anyone else, and a paused table holds them too.
        const hurt = { ...phone, tokenIds: [goblin], kind: 'attack' as const, amount: 3 };

        await gmAs.mutation(api.play.hit, hurt);
        expect((await tokenAt(goblin))?.hp).toBe(10);
        await gmAs.mutation(api.play.freeze, { sessionId, frozen: true });
        await expect(gmAs.mutation(api.play.hit, hurt)).rejects.toThrow(/froze/);
        await gmAs.mutation(api.play.freeze, { sessionId, frozen: false });

        // The chat: in their character's name, without the whispers of others or their own as the GM.
        await bobAs.mutation(api.chat.send, { sessionId, text: 'psst', to: aliceToken });
        await bobAs.mutation(api.chat.send, { sessionId, text: 'to the GM', toGm: true });
        await gmAs.mutation(api.chat.send, { sessionId, text: 'a secret', to: bobToken });
        await gmAs.mutation(api.chat.send, { ...phone, text: 'hello' });
        expect((await gmAs.query(api.chat.list, phone)).map(({ name, text, byGm, mine }) => ({ name, text, byGm, mine }))).toEqual([{ name: 'Gwen', text: 'hello', byGm: false, mine: true }]);
        expect(await gmAs.query(api.chat.list, { sessionId })).toHaveLength(4);
        await expect(gmAs.mutation(api.chat.send, { ...phone, text: 'x', handout: true })).rejects.toThrow(/Only the GM/);

        // The dice: a hidden roll stays with the GM view, and none on the phone is hidden.
        const ask = { sides: 20, count: 1, modifier: 0, hidden: true };

        await gmAs.mutation(api.dice.roll, { sessionId, ...ask });
        await gmAs.mutation(api.dice.roll, { ...phone, ...ask });
        expect((await aliceAs.query(api.dice.list, { sessionId })).map((roll) => roll.name)).toEqual(['Gwen']);
        expect((await gmAs.query(api.dice.list, phone)).map((roll) => [roll.name, roll.mine])).toEqual([['Gwen', true]]);
        expect((await gmAs.query(api.dice.list, { sessionId })).map((roll) => [roll.name, roll.mine])).toEqual([['Gwen', false], ['GM', true]]);

        // What they drag out shows in the GM view, as anyone else's does, but not back on the phone.
        await gmAs.mutation(api.passing.mark, { ...phone, mark: { kind: 'line', from: { x: from.x, y: from.y }, to: { x: from.x + 50, y: from.y } } });
        expect((await gmAs.query(api.passing.marks, { sessionId })).map((mark) => mark.color)).toEqual(['#33ff66']);
        expect(await gmAs.query(api.passing.marks, phone)).toEqual([]);
        await expect(gmAs.mutation(api.passing.sendPing, { ...phone, x: from.x, y: from.y, call: true })).rejects.toThrow(/Only the GM/);

        // Lines: they erase their own, never another's.
        const line = { points: [{ x: from.x, y: from.y }, { x: from.x + 50, y: from.y }], pen: { width: 4 } };

        await aliceAs.mutation(api.passing.drawLine, { sessionId, key: 'alice', ...line });
        await gmAs.mutation(api.passing.drawLine, { ...phone, key: 'gwen', ...line });

        const drawn = await gmAs.query(api.passing.drawings, phone);

        expect(drawn.map((drawing) => drawing.erasable)).toEqual([false, true]);
        await gmAs.mutation(api.passing.eraseDrawings, { ...phone, drawingIds: drawn.map((drawing) => drawing.id as Id<'drawings'>) });
        expect(await gmAs.query(api.passing.drawings, phone)).toHaveLength(1);
    });
});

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

    test("with the setting on, a player gets the other players' HP and AC, never a monster's", async () =>
    {
        const { aliceAs, bobAs, gmAs, sessionId } = await table();

        await bobAs.mutation(api.summons.add, { sessionId, name: 'Owl', size: 'tiny', maxHp: 1, ac: 11 });
        await gmAs.mutation(api.play.setSettings, { sessionId, change: { sharedHealth: true } });

        const tokens = (await aliceAs.query(api.play.tokens, { sessionId })) ?? [];
        const byName = (name: string) => tokens.find((token) => token.name === name);

        expect(byName('Bob')).toMatchObject({ hp: 20, maxHp: 20, ac: 14 });
        expect(byName('Bob')?.perception).toBeUndefined();
        expect(byName('Owl')?.state).toBe('unhurt');

        for (const name of ['Owl', 'Goblin'])
        {
            expect(byName(name)?.hp).toBeUndefined();
            expect(byName(name)?.ac).toBeUndefined();
        }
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

    test('only the GM knows what is locked, and a player walks through neither a locked door nor saves it open', async () =>
    {
        const { aliceAs, gmAs, sessionId, aliceToken } = await table();
        const [scenario] = (await gmAs.query(api.sessions.load, { sessionId })).scenarios;
        const withDoor = (door: { open: boolean; locked?: boolean; hidden?: boolean }) => ({
            sessionId,
            order: [scenario.id],
            changed: [{ ...scenario, walls: [{ ...scenario.walls[0], door, blocksSight: !door.open, blocksMove: !door.open }] }],
            held: [],
        });

        await gmAs.mutation(api.sessions.save, withDoor({ open: false, locked: true }));

        expect((await aliceAs.query(api.play.scenario, { sessionId }))?.walls[0].door).toEqual({ open: false });
        expect((await gmAs.query(api.play.scenario, { sessionId }))?.walls[0].door).toEqual({ open: false, locked: true });
        await expect(aliceAs.mutation(api.sessions.save, withDoor({ open: true }))).rejects.toThrow();
        await expect(aliceAs.mutation(api.play.move, { tokenId: aliceToken, x: 525, y: 125, path: [{ x: 125, y: 125 }, { x: 525, y: 125 }] })).rejects.toThrow();

        // Hidden, it is a plain wall to players and on the table screen, and only the editor knows.
        await gmAs.mutation(api.sessions.save, withDoor({ open: false, hidden: true }));

        expect((await aliceAs.query(api.play.scenario, { sessionId }))?.walls[0].door).toBeUndefined();
        expect((await gmAs.query(api.play.scenario, { sessionId }))?.walls[0].door).toBeUndefined();
        expect((await gmAs.query(api.sessions.load, { sessionId })).scenarios[0].walls[0].door).toEqual({ open: false, hidden: true });
    });

    test('a player opens and closes only a door they stand next to, and hears it is locked by trying', async () =>
    {
        const { aliceAs, strangerAs, gmAs, sessionId, aliceToken, bobToken, tokenAt } = await table();
        const { scenarios: [scenario], doorsKnown } = await gmAs.query(api.sessions.load, { sessionId });
        const alice = await tokenAt(aliceToken);

        if (!alice)
            throw new Error('Alice is gone.');

        const place = (door: { open: boolean; locked?: boolean; hidden?: boolean; window?: boolean } | undefined, x: number) =>
            gmAs.mutation(api.sessions.save, {
                sessionId,
                order: [scenario.id],
                changed: [{ ...scenario, walls: [{ ...scenario.walls[0], x1: x, x2: x, door, blocksSight: !door?.open, blocksMove: !door?.open }] }],
                held: [],
            });
        const turn = (open: boolean) => aliceAs.mutation(api.play.turnDoor, { sessionId, wallId: 'wall', open });
        const doorNow = async () => (await gmAs.query(api.sessions.load, { sessionId })).scenarios[0].walls[0];

        await place({ open: false }, alice.x + 75);
        await expect(turn(true)).rejects.toThrow(/Walk up/);

        // The GM's own phone is held to it too, their table screen is not.
        await gmAs.mutation(api.play.join, { sessionId, password, name: 'Gwen', color: '#33ff66', maxHp: 20, ac: 14, perception: 12, size: 'medium' });
        await expect(gmAs.mutation(api.play.turnDoor, { sessionId, wallId: 'wall', open: true, joined: true })).rejects.toThrow(/Walk up/);
        await gmAs.mutation(api.play.turnDoor, { sessionId, wallId: 'wall', open: false });

        const beside = alice.x + 25;

        await place({ open: false }, beside);
        await expect(strangerAs.mutation(api.play.turnDoor, { sessionId, wallId: 'wall', open: true })).rejects.toThrow(/not at this table/);
        await turn(true);
        expect(await doorNow()).toMatchObject({ door: { open: true }, blocksSight: false, blocksMove: false });
        await turn(false);
        expect(await doorNow()).toMatchObject({ door: { open: false }, blocksSight: true, blocksMove: true });

        // The editor hears both, and one that loads now has them already. Players do not.
        const heard = (await gmAs.query(api.play.status, { sessionId }))?.doors ?? [];

        expect(doorsKnown).toBe(0);
        expect(heard.map((door) => [door.number, door.open])).toEqual([[1, true], [2, false]]);
        expect((await gmAs.query(api.sessions.load, { sessionId })).doorsKnown).toBe(2);
        expect((await aliceAs.query(api.play.status, { sessionId }))?.doors).toEqual([]);

        await place({ open: false, locked: true }, beside);
        await expect(turn(true)).rejects.toThrow(/locked/);

        // A save on its way as a door is turned does not put it back, one that knew of it does.
        const late = (doorsKnown: number) =>
            gmAs.mutation(api.sessions.save, { sessionId, order: [scenario.id], changed: [{ ...scenario, walls: [{ ...scenario.walls[0], x1: beside, x2: beside, door: { open: false } }] }], held: [], doorsKnown });

        await place({ open: false }, beside);
        await turn(true);
        await late(2);
        expect(await doorNow()).toMatchObject({ door: { open: true }, blocksSight: false, blocksMove: false });
        await late(3);
        expect(await doorNow()).toMatchObject({ door: { open: false }, blocksMove: true });

        // Trying a hidden one tells no more than trying a plain wall.
        for (const door of [{ open: false, hidden: true }, undefined])
        {
            await place(door, beside);
            await expect(turn(true)).rejects.toThrow(/gone/);
        }

        await place({ open: false, window: true, locked: true }, beside);
        await expect(turn(true)).rejects.toThrow(/window is locked/);
        await place({ open: false, window: true }, beside);
        await turn(true);
        expect(await doorNow()).toMatchObject({ door: { open: true, window: true } });
        await turn(false);

        // In a fight only on the player's own turn.
        const fight = (turnOf: Id<'tokens'>) =>
            gmAs.mutation(api.play.setInitiative, { sessionId, initiative: { begun: true, round: 1, order: [{ tokenId: aliceToken, roll: 12 }, { tokenId: bobToken, roll: 5 }], turn: turnOf } });

        await fight(bobToken);
        await expect(turn(true)).rejects.toThrow(/Wait for your turn/);
        await fight(aliceToken);
        await turn(true);
        await gmAs.mutation(api.play.setInitiative, { sessionId, initiative: null });

        await place({ open: false }, beside);
        await gmAs.mutation(api.play.freeze, { sessionId, frozen: true });
        await expect(turn(true)).rejects.toThrow(/paused/);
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

    test('the table settings: only the ones given change, checked, and only by the GM', async () =>
    {
        const { aliceAs, gmAs, sessionId } = await table();
        const settings = async () => (await gmAs.query(api.play.status, { sessionId: sessionId as string }))?.settings;

        await gmAs.mutation(api.play.setSettings, { sessionId, change: { secretSaves: true } });
        await gmAs.mutation(api.play.setSettings, { sessionId, change: { fogLook: { fade: 9000, softness: -1, memory: 0.5, haze: 0.5, smoke: 2 } } });
        await gmAs.mutation(api.play.setSettings, { sessionId, change: { system: 'pf2e' } });

        expect(await settings()).toMatchObject({ secretSaves: true, system: 'pf2e', upNext: false, fogLook: { fade: 3000, softness: 0, memory: 0.5, haze: 0.5, smoke: 1 } });
        await expect(gmAs.mutation(api.play.setSettings, { sessionId, change: { gmColor: 'url(x)' } })).rejects.toThrow(/not a colour/);
        await expect(aliceAs.mutation(api.play.setSettings, { sessionId, change: { upNext: true } })).rejects.toThrow(/Only hosts/);
    });

    test('Up next tells a player their turn is coming', async () =>
    {
        const { aliceAs, bobAs, gmAs, sessionId, aliceToken, bobToken } = await table();

        await gmAs.mutation(api.play.setSettings, { sessionId, change: { upNext: true } });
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

describe('invisible', () =>
{
    const invisible = [{ id: 'invisible' }];


    const namesFor = async (as: Table['aliceAs'], sessionId: Id<'sessions'>, asPlayer?: boolean) =>
        ((await as.query(api.play.tokens, { sessionId, asPlayer })) ?? []).map((token) => token.name).sort();

    test('a player goes off the other phones and the Player view, not their own or the GM\'s', async () =>
    {
        const { aliceAs, bobAs, gmAs, sessionId, aliceToken } = await table();

        await aliceAs.mutation(api.play.setConditions, { tokenId: aliceToken, conditions: invisible });
        expect(await namesFor(bobAs, sessionId)).toEqual(['Bob', 'Goblin']);
        expect(await namesFor(gmAs, sessionId, true)).toEqual(['Bob', 'Goblin']);
        expect(await namesFor(aliceAs, sessionId)).toContain('Alice');
        expect(await namesFor(gmAs, sessionId)).toContain('Alice');
        // Still someone to whisper to.
        expect((await bobAs.query(api.chat.people, { sessionId })).map((person) => person.name)).toEqual(['Alice']);

        await aliceAs.mutation(api.play.setConditions, { tokenId: aliceToken, conditions: [] });
        expect(await namesFor(bobAs, sessionId)).toContain('Alice');
    });

    test('a summon stays with its own player only', async () =>
    {
        const { aliceAs, bobAs, sessionId } = await table();
        const tokenId = await aliceAs.mutation(api.summons.add, { sessionId, name: 'Owl', size: 'tiny', maxHp: 1, ac: 11 });

        await aliceAs.mutation(api.play.setConditions, { tokenId, conditions: invisible });
        expect(await namesFor(aliceAs, sessionId)).toContain('Owl');
        expect(await namesFor(bobAs, sessionId)).not.toContain('Owl');
    });

    test('a monster comes back when it ends, unless the GM hides it', async () =>
    {
        const { aliceAs, gmAs, sessionId, goblin, imp } = await table();

        for (const tokenId of [goblin, imp])
            await gmAs.mutation(api.play.setConditions, { tokenId, conditions: invisible });

        expect(await namesFor(aliceAs, sessionId)).toEqual(['Alice', 'Bob']);
        expect(await namesFor(gmAs, sessionId)).toEqual(['Alice', 'Bob', 'Goblin', 'Imp', 'Ogre']);

        for (const tokenId of [goblin, imp])
            await gmAs.mutation(api.play.setConditions, { tokenId, conditions: [] });

        expect(await namesFor(aliceAs, sessionId)).toEqual(['Alice', 'Bob', 'Goblin']);
    });

    test('its turn, path, ruler and hits reach only its own player and the GM', async () =>
    {
        const { aliceAs, bobAs, gmAs, sessionId, aliceToken, bobToken, tokenAt } = await table();
        const at = await tokenAt(aliceToken);
        const here = { x: at?.x ?? 0, y: at?.y ?? 0 };

        await aliceAs.mutation(api.play.setConditions, { tokenId: aliceToken, conditions: invisible });
        await aliceAs.mutation(api.passing.draw, { tokenId: aliceToken, points: [here, { x: here.x + 50, y: here.y }], feet: 5 });
        await aliceAs.mutation(api.passing.mark, { sessionId, mark: { kind: 'ruler', from: here, to: { x: here.x, y: here.y + 200 } } });
        expect(await bobAs.query(api.passing.drafts, { sessionId })).toEqual([]);
        expect(await gmAs.query(api.passing.drafts, { sessionId, asPlayer: true })).toEqual([]);
        expect(await gmAs.query(api.passing.drafts, { sessionId })).toHaveLength(1);
        expect(await bobAs.query(api.passing.marks, { sessionId })).toEqual([]);
        expect(await gmAs.query(api.passing.marks, { sessionId })).toHaveLength(1);

        const fight = (turn: Id<'tokens'>) => ({ begun: true, round: 1, order: [{ tokenId: aliceToken, roll: 12 }, { tokenId: bobToken, roll: 8 }], turn });
        const turnFor = async (as: Table['aliceAs']) => (await as.query(api.play.status, { sessionId: sessionId as string }))?.fight?.turn;

        await gmAs.mutation(api.play.setInitiative, { sessionId, initiative: fight(aliceToken) });
        expect(await turnFor(aliceAs)).toBe(aliceToken);
        expect(await turnFor(bobAs)).toBe('enemy');

        await gmAs.mutation(api.play.hit, { sessionId, tokenIds: [aliceToken], kind: 'attack', amount: 3 });
        expect((await aliceAs.query(api.play.lastHit, { sessionId }))?.targets).toHaveLength(1);
        expect(await bobAs.query(api.play.lastHit, { sessionId })).toBeNull();

        // Bob cannot hit who his phone does not have.
        await gmAs.mutation(api.play.setInitiative, { sessionId, initiative: fight(bobToken) });
        await bobAs.mutation(api.play.hit, { sessionId, tokenIds: [aliceToken], kind: 'attack', amount: 3 });
        expect((await tokenAt(aliceToken))?.hp).toBe(17);
    });
});

describe('effects', () =>
{
    test('a ping, a hit and a spell go once played, unless a newer one took their place', async () =>
    {
        const { t, aliceAs, gmAs, sessionId, aliceToken } = await table();
        const spell = { kind: 'area' as const, from: { x: 275, y: 125 }, to: { x: 275, y: 225 }, element: 'radiant' as const };
        const seen = async () => ({
            pings: await aliceAs.query(api.passing.ping, { sessionId }),
            hits: await aliceAs.query(api.play.lastHit, { sessionId }),
            casts: await aliceAs.query(api.passing.spell, { sessionId }),
        });

        await gmAs.mutation(api.passing.sendPing, { sessionId, x: 125, y: 125 });
        await gmAs.mutation(api.play.hit, { sessionId, tokenIds: [aliceToken], kind: 'heal', amount: 1, spell });

        const planned = await t.run((ctx) => ctx.db.system.query('_scheduled_functions').collect());

        expect(planned.map(({ args }) => args[0].table).sort()).toEqual(['casts', 'hits', 'pings']);

        for (const table of ['pings', 'hits', 'casts'] as const)
        {
            const at = (await seen())[table]?.at ?? 0;

            await t.mutation(internal.passing.dropEffect, { table, sessionId, at: at - 1 });
            expect((await seen())[table]).not.toBeNull();
            await t.mutation(internal.passing.dropEffect, { table, sessionId, at });
            expect((await seen())[table]).toBeNull();
        }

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

    test('a summon comes and goes only when its player may move', async () =>
    {
        const { aliceAs, gmAs, sessionId } = await table();
        const wolf = await aliceAs.mutation(api.summons.add, { sessionId, name: 'Wolf', size: 'medium', maxHp: 10, ac: 12 });

        await gmAs.mutation(api.play.setInitiative, { sessionId, initiative: { begun: false, round: 1, order: [], turn: null } });
        await expect(aliceAs.mutation(api.summons.setOn, { tokenId: wolf, on: false })).rejects.toThrow(/Wait for your turn/);
        await expect(aliceAs.mutation(api.summons.add, { sessionId, name: 'Hawk', size: 'small', maxHp: 4, ac: 13 })).rejects.toThrow(/Wait for your turn/);

        await gmAs.mutation(api.play.setInitiative, { sessionId, initiative: null });
        await gmAs.mutation(api.play.freeze, { sessionId, frozen: true });
        await expect(aliceAs.mutation(api.summons.setOn, { tokenId: wolf, on: false })).rejects.toThrow(/paused/);
        await expect(aliceAs.mutation(api.summons.resummon, { tokenId: wolf })).rejects.toThrow(/paused/);

        await gmAs.mutation(api.play.freeze, { sessionId, frozen: false });
        await aliceAs.mutation(api.summons.setOn, { tokenId: wolf, on: false });
    });
});

describe('turns', () =>
{
    test('a companion takes its player\'s roll or its own, and a player plays both on either turn', async () =>
    {
        const { aliceAs, bobAs, gmAs, sessionId, aliceToken, bobToken, goblin, tokenAt } = await table();
        const add = (name: string) => aliceAs.mutation(api.summons.add, { sessionId, name, size: 'medium', maxHp: 10, ac: 12 });
        const owl = await add('Owl');
        const wolf = await add('Wolf');
        const status = (as: typeof gmAs) => as.query(api.play.status, { sessionId: sessionId as string });
        const fight = async () => (await status(gmAs))!.initiative!;

        await gmAs.mutation(api.play.setInitiative, { sessionId, initiative: { begun: false, round: 1, order: [], turn: null } });
        // Another player's token is left out.
        await aliceAs.mutation(api.play.rollInitiative, { sessionId, roll: 18, companions: [{ tokenId: wolf, roll: 9 }, { tokenId: bobToken, roll: 30 }] });
        await bobAs.mutation(api.play.rollInitiative, { sessionId, roll: 12 });
        expect((await fight()).order).toEqual([{ tokenId: aliceToken, roll: 18 }, { tokenId: owl, roll: 18 }, { tokenId: bobToken, roll: 12 }, { tokenId: wolf, roll: 9 }]);

        await gmAs.mutation(api.play.setInitiative, { sessionId, initiative: { ...(await fight()), begun: true, turn: wolf } });
        expect((await status(aliceAs))?.fight).toMatchObject({ turn: wolf, yours: true });
        expect((await status(bobAs))?.fight).toMatchObject({ turn: wolf, yours: false });
        await aliceAs.mutation(api.play.move, await stepRight(tokenAt, aliceToken));

        await aliceAs.mutation(api.play.hit, { sessionId, tokenIds: [goblin], kind: 'attack', amount: 1, attackerId: wolf });
        expect((await gmAs.query(api.hitLog.list, { sessionId }))[0].by).toBe('Wolf');
        await expect(aliceAs.mutation(api.play.hit, { sessionId, tokenIds: [goblin], kind: 'attack', amount: 1, attackerId: bobToken })).rejects.toThrow(/not your token/);

        // Sent off on its own turn, its player still ends it, and it leaves the order.
        await aliceAs.mutation(api.summons.setOn, { tokenId: wolf, on: false });
        expect((await status(aliceAs))?.fight).toMatchObject({ turn: null, yours: true });
        await bobAs.mutation(api.play.endTurn, { sessionId });
        expect((await fight()).turn).toBe(wolf);
        await aliceAs.mutation(api.play.endTurn, { sessionId });
        expect((await fight()).order.map((entry) => entry.tokenId)).toEqual([aliceToken, owl, bobToken]);

        // Called back during the fight, it takes its player's roll.
        await aliceAs.mutation(api.summons.setOn, { tokenId: wolf, on: true });
        expect((await fight()).order).toContainEqual({ tokenId: wolf, roll: 18 });

        // After Continue the companions come back into the order with their player.
        await gmAs.mutation(api.play.end, { sessionId, discard: false });
        await gmAs.mutation(api.play.resume, { sessionId, scenarioId: cave.id });
        await aliceAs.mutation(api.play.check, { sessionId, password });
        expect((await fight()).order.filter((entry) => entry.away).map((entry) => entry.tokenId)).toEqual([bobToken]);
    });

    test('once their roll is in, a player calls a companion before the turns begin, but does not move yet', async () =>
    {
        const { aliceAs, gmAs, sessionId, aliceToken, tokenAt } = await table();
        const wolf = await aliceAs.mutation(api.summons.add, { sessionId, name: 'Wolf', size: 'medium', maxHp: 10, ac: 12 });

        await aliceAs.mutation(api.summons.setOn, { tokenId: wolf, on: false });
        await gmAs.mutation(api.play.setInitiative, { sessionId, initiative: { begun: false, round: 0, order: [], turn: null } });
        await expect(aliceAs.mutation(api.summons.setOn, { tokenId: wolf, on: true })).rejects.toThrow(/Wait for your turn/);

        await aliceAs.mutation(api.play.rollInitiative, { sessionId, roll: 18 });
        await aliceAs.mutation(api.summons.setOn, { tokenId: wolf, on: true });

        const owl = await aliceAs.mutation(api.summons.add, { sessionId, name: 'Owl', size: 'tiny', maxHp: 1, ac: 11 });

        expect((await gmAs.query(api.play.status, { sessionId: sessionId as string }))?.initiative?.order).toEqual([aliceToken, wolf, owl].map((tokenId) => ({ tokenId, roll: 18 })));
        await expect(aliceAs.mutation(api.play.move, await stepRight(tokenAt, wolf))).rejects.toThrow(/Wait for your turn/);
    });

    test('a companion made on joining waits off the map, also while the rolls come in', async () =>
    {
        const { aliceAs, gmAs, sessionId, tokenAt } = await table();

        await gmAs.mutation(api.play.setInitiative, { sessionId, initiative: { begun: false, round: 0, order: [], turn: null } });

        const wolf = await aliceAs.mutation(api.summons.add, { sessionId, name: 'Wolf', size: 'medium', maxHp: 10, ac: 12, off: true });

        expect((await tokenAt(wolf))?.tray).toBe(true);
        await aliceAs.mutation(api.play.rollInitiative, { sessionId, roll: 18 });
        await aliceAs.mutation(api.summons.setOn, { tokenId: wolf, on: true });
        expect((await gmAs.query(api.play.status, { sessionId: sessionId as string }))?.initiative?.order).toContainEqual({ tokenId: wolf, roll: 18 });
    });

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

        expect(await aliceAs.mutation(api.play.endTurn, { sessionId })).toBe(true);
        expect((await gmAs.query(api.play.status, { sessionId: sessionId as string }))?.initiative?.turn).toBe(bobToken);
        await bobAs.mutation(api.play.move, await stepRight(tokenAt, bobToken));

        // Alone in the order, the turn comes straight back.
        await gmAs.mutation(api.play.setInitiative, { sessionId, initiative: { begun: true, round: 1, order: [{ tokenId: bobToken, roll: 7 }], turn: bobToken } });
        expect(await bobAs.mutation(api.play.endTurn, { sessionId })).toBe(false);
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

    test('outside a fight a player heals a teammate, with the element on every screen', async () =>
    {
        const { aliceAs, bobAs, gmAs, sessionId, bobToken, tokenAt } = await table();
        const spell = { kind: 'area' as const, from: { x: 275, y: 125 }, to: { x: 275, y: 225 }, element: 'radiant' as const };

        await gmAs.mutation(api.play.hit, { sessionId, tokenIds: [bobToken], kind: 'attack', amount: 5 });
        await aliceAs.mutation(api.play.hit, { sessionId, tokenIds: [bobToken], kind: 'heal', amount: 3, spell });

        expect((await tokenAt(bobToken))?.hp).toBe(18);
        expect(await bobAs.query(api.passing.spell, { sessionId })).not.toBeNull();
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

    test('who saved takes half, in one line of the log and one undo', async () =>
    {
        const { gmAs, sessionId, aliceToken, bobToken, tokenAt } = await table();
        const both = { sessionId, tokenIds: [aliceToken, bobToken], halved: [bobToken] };
        const hps = async () => [(await tokenAt(aliceToken))?.hp, (await tokenAt(bobToken))?.hp];

        await gmAs.mutation(api.play.setInitiative, { sessionId, initiative: fight(aliceToken) });
        await gmAs.mutation(api.play.hit, { ...both, kind: 'attack', amount: 9 });
        expect(await hps()).toEqual([11, 16]);

        const log = await gmAs.query(api.hitLog.list, { sessionId });

        expect(log).toHaveLength(1);
        expect(log[0].targets.map((target) => target.half === true)).toEqual([false, true]);
        await gmAs.mutation(api.hitLog.undo, { sessionId, hitId: log[0].id as Id<'hitLog'> });
        expect(await hps()).toEqual([20, 20]);

        await gmAs.mutation(api.play.hit, { ...both, kind: 'attack', amount: 9 });
        await gmAs.mutation(api.play.hit, { ...both, kind: 'heal', amount: 3 });
        expect(await hps()).toEqual([14, 19]);
    });

    test('half damage is no way round who a player may hurt', async () =>
    {
        const { aliceAs, sessionId, aliceToken, goblin, bobToken, imp, tokenAt } = await table();

        // Imp and Bob only in halved, which picks nobody by itself.
        await aliceAs.mutation(api.play.hit, { sessionId, tokenIds: [goblin, aliceToken], kind: 'attack', amount: 8, halved: [goblin, bobToken, imp, aliceToken] });

        expect((await tokenAt(goblin))?.hp).toBe(10);
        expect((await tokenAt(bobToken))?.hp).toBe(20);
        expect((await tokenAt(imp))?.hp).toBe(10);
        expect((await tokenAt(aliceToken))?.hp).toBe(16);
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
        await expect(aliceAs.mutation(api.play.hit, { sessionId, tokenIds: [bobToken], kind: 'attack', amount: 5, attackerId: ogre })).rejects.toThrow(/not your token/);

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

describe('rulers and spells', () =>
{
    const from = (x: number) => ({ kind: 'ruler' as const, from: { x, y: 125 }, to: { x: 125, y: 300 } });

    test('a GM ruler from or to a monster players cannot see stays on GM screens', async () =>
    {
        const { aliceAs, gmAs, sessionId } = await table();

        // From the hidden Imp.
        await gmAs.mutation(api.passing.mark, { sessionId, mark: from(325) });
        expect(await aliceAs.query(api.passing.marks, { sessionId })).toEqual([]);
        expect(await gmAs.query(api.passing.marks, { sessionId, asPlayer: true })).toEqual([]);

        // To the Ogre behind the wall.
        await gmAs.mutation(api.passing.mark, { sessionId, mark: { kind: 'ruler', from: { x: 125, y: 300 }, to: { x: 775, y: 125 } } });
        expect(await aliceAs.query(api.passing.marks, { sessionId })).toEqual([]);

        // From the Goblin in plain sight, off the grid, which the players' screens hear too.
        await gmAs.mutation(api.passing.mark, { sessionId, mark: { ...from(275), free: true } });
        expect(await aliceAs.query(api.passing.marks, { sessionId })).toMatchObject([{ free: true }]);
    });

    test('a GM spell cast from a hidden monster plays only on GM screens', async () =>
    {
        const { aliceAs, gmAs, sessionId } = await table();
        const spell = { sessionId, kind: 'cone' as const, from: { x: 325, y: 125 }, to: { x: 125, y: 125 }, element: 'fire' as const };

        await gmAs.mutation(api.passing.cast, spell);
        expect(await aliceAs.query(api.passing.spell, { sessionId })).toBeNull();
        expect(await gmAs.query(api.passing.spell, { sessionId, asPlayer: true })).toBeNull();
        expect(await gmAs.query(api.passing.spell, { sessionId })).not.toBeNull();

        await gmAs.mutation(api.passing.cast, { ...spell, from: { x: 275, y: 125 } });
        expect(await aliceAs.query(api.passing.spell, { sessionId })).not.toBeNull();
    });

    test('a spell with a hit that kills a hidden monster stays on GM screens', async () =>
    {
        const { aliceAs, gmAs, sessionId, imp, goblin } = await table();
        const spell = { kind: 'area' as const, from: { x: 325, y: 125 }, to: { x: 325, y: 225 }, element: 'fire' as const };
        const blast = { sessionId, kind: 'attack' as const, amount: 99, spell };

        await gmAs.mutation(api.play.hit, { ...blast, tokenIds: [imp] });
        expect(await aliceAs.query(api.passing.spell, { sessionId })).toBeNull();
        expect(await gmAs.query(api.passing.spell, { sessionId })).not.toBeNull();

        await gmAs.mutation(api.play.hit, { ...blast, tokenIds: [goblin], spell: { ...spell, from: { x: 275, y: 125 } } });
        expect(await aliceAs.query(api.passing.spell, { sessionId })).not.toBeNull();
    });

    test('a refused hit plays no spell', async () =>
    {
        const { aliceAs, gmAs, sessionId, goblin } = await table();
        const spell = { kind: 'area' as const, from: { x: 275, y: 125 }, to: { x: 275, y: 225 }, element: 'fire' as const };

        await gmAs.mutation(api.play.freeze, { sessionId, frozen: true });
        await expect(aliceAs.mutation(api.play.hit, { sessionId, tokenIds: [goblin], kind: 'attack', amount: 5, spell })).rejects.toThrow();
        expect(await gmAs.query(api.passing.spell, { sessionId })).toBeNull();
    });

    test('a player\'s ruler is shared as before', async () =>
    {
        const { aliceAs, bobAs, sessionId } = await table();

        await aliceAs.mutation(api.passing.mark, { sessionId, mark: from(325) });
        expect(await bobAs.query(api.passing.marks, { sessionId })).toHaveLength(1);
    });
});

describe('the session document', () =>
{
    test('turns, rolls, checks and notes read leave it untouched, so other queries do not rerun', async () =>
    {
        const { aliceAs, bobAs, gmAs, t, sessionId, aliceToken, bobToken } = await table();
        const session = () => t.run((ctx) => ctx.db.get('sessions', sessionId));
        const status = () => gmAs.query(api.play.status, { sessionId: sessionId as string });
        const before = await session();

        await gmAs.mutation(api.play.setInitiative, { sessionId, initiative: { begun: false, round: 1, order: [], turn: null } });
        await aliceAs.mutation(api.play.rollInitiative, { sessionId, roll: 18 });
        await bobAs.mutation(api.play.rollInitiative, { sessionId, roll: 7 });

        const rolled = (await status())?.initiative;

        await gmAs.mutation(api.play.setInitiative, { sessionId, initiative: { ...rolled!, begun: true, turn: aliceToken } });
        await aliceAs.mutation(api.play.endTurn, { sessionId });
        await gmAs.mutation(api.play.setCheck, { sessionId, check: { text: 'Stealth', asked: [aliceToken] } });
        await aliceAs.mutation(api.play.rollCheck, { sessionId, roll: 14 });
        await gmAs.mutation(api.play.readNote, { sessionId, noteId: 'trap' });

        expect(await session()).toEqual(before);

        const after = await status();

        expect(after?.initiative?.turn).toBe(bobToken);
        expect(after?.check?.rolls).toEqual([{ tokenId: aliceToken, roll: 14 }]);
        expect(after?.notesRead).toEqual(['trap']);
        expect((await aliceAs.query(api.play.status, { sessionId: sessionId as string }))?.playerCheck).toEqual({ text: 'Stealth', rolled: true });

        // The fight and the notes read wait for the next time, a group check does not.
        await gmAs.mutation(api.play.end, { sessionId, discard: false });

        const closed = await status();

        expect(closed?.initiative?.turn).toBe(bobToken);
        expect(closed?.check).toBeNull();
        expect(closed?.notesRead).toEqual(['trap']);
    });
});

describe('auras', () =>
{
    test('the GM sets any, a player only their own and their summons\'', async () =>
    {
        const { aliceAs, gmAs, strangerAs, sessionId, aliceToken, bobToken, goblin, tokenAt } = await table();
        const owl = await aliceAs.mutation(api.summons.add, { sessionId, name: 'Owl', size: 'tiny', maxHp: 1, ac: 11 });

        for (const tokenId of [aliceToken, owl])
        {
            await aliceAs.mutation(api.play.setAura, { tokenId, feet: 10 });
            expect((await tokenAt(tokenId))?.aura).toBe(10);
        }

        for (const tokenId of [bobToken, goblin])
        {
            await expect(aliceAs.mutation(api.play.setAura, { tokenId, feet: 10 })).rejects.toThrow(/not your token/);
            await gmAs.mutation(api.play.setAura, { tokenId, feet: 15 });
            expect((await tokenAt(tokenId))?.aura).toBe(15);
        }

        await expect(strangerAs.mutation(api.play.setAura, { tokenId: aliceToken, feet: 0 })).rejects.toThrow(/not your token/);
    });

    test('its size is kept whole and in range, and 0 takes it off', async () =>
    {
        const { aliceAs, aliceToken, tokenAt } = await table();

        for (const [feet, kept] of [[12.4, 12], [9999, 500], [0, undefined], [10, 10], [-5, undefined], [NaN, undefined]] as const)
        {
            await aliceAs.mutation(api.play.setAura, { tokenId: aliceToken, feet });
            expect((await tokenAt(aliceToken))?.aura).toBe(kept);
        }
    });

    test('everyone who gets the token gets its aura, and nobody else', async () =>
    {
        const { aliceAs, bobAs, gmAs, sessionId, aliceToken, goblin, ogre, imp } = await table();
        const aurasFor = async (as: typeof aliceAs, asPlayer?: boolean) =>
            ((await as.query(api.play.tokens, { sessionId, asPlayer })) ?? []).filter((token) => token.aura).map((token) => token.name).sort();

        for (const tokenId of [aliceToken, goblin, ogre, imp])
            await gmAs.mutation(api.play.setAura, { tokenId, feet: 10 });

        expect(await aurasFor(gmAs)).toEqual(['Alice', 'Goblin', 'Imp', 'Ogre']);
        expect(await aurasFor(gmAs, true)).toEqual(['Alice', 'Goblin']);
        expect(await aurasFor(bobAs)).toEqual(['Alice', 'Goblin']);

        await aliceAs.mutation(api.play.setConditions, { tokenId: aliceToken, conditions: [{ id: 'invisible' }] });
        expect(await aurasFor(bobAs)).toEqual(['Goblin']);
        expect(await aurasFor(aliceAs)).toEqual(['Alice', 'Goblin']);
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

    test('a player sets their own size, not another player\'s', async () =>
    {
        const { aliceAs, aliceToken, bobToken, tokenAt } = await table();

        await aliceAs.mutation(api.play.setSize, { tokenId: aliceToken, size: 'large' });
        expect((await tokenAt(aliceToken))?.size).toBe('large');
        await expect(aliceAs.mutation(api.play.setSize, { tokenId: bobToken, size: 'large' })).rejects.toThrow(/not your token/);
    });

    test('a player cannot hide, stage, size or remove monsters, nor kick', async () =>
    {
        const { aliceAs, bobToken, imp } = await table();

        await expect(aliceAs.mutation(api.play.hide, { tokenId: imp, hidden: false })).rejects.toThrow(/Only hosts/);
        await expect(aliceAs.mutation(api.play.stage, { tokenId: imp, at: { x: 100, y: 100 }, hidden: false })).rejects.toThrow(/Only hosts/);
        await expect(aliceAs.mutation(api.play.setSize, { tokenId: imp, size: 'huge' })).rejects.toThrow(/not your token/);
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

    test('a kicked player is gone and cannot join again until the table opens again', async () =>
    {
        const { bobAs, gmAs, sessionId, bobToken } = await table();
        const again = { sessionId, password, name: 'Bob', color: '#3366ff', maxHp: 20, ac: 14, perception: 12, size: 'medium' as const };

        await gmAs.mutation(api.play.kick, { tokenId: bobToken });

        expect(await bobAs.query(api.play.tokens, { sessionId })).toBeNull();
        await expect(bobAs.mutation(api.play.join, again)).rejects.toThrow(/removed you/);

        await gmAs.mutation(api.play.end, { sessionId, discard: false });
        await gmAs.mutation(api.play.resume, { sessionId, scenarioId: cave.id });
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
        expect((await gmAs.query(api.dice.list, { sessionId })).map((roll) => roll.mine)).toEqual([false, true]);
    });

    test('only the owner reads feedback', async () =>
    {
        const { aliceAs, gmAs, gm } = await table();

        await aliceAs.mutation(api.feedback.send, { kind: 'bug', text: 'The map is upside down.', context: { page: '/tavrn', width: 375, height: 812, style: 'modern', theme: 'dark' } });

        await expect(aliceAs.query(api.feedback.list, {})).rejects.toThrow(/Only the owner/);
        await expect(gmAs.query(api.feedback.list, {})).rejects.toThrow(/Only the owner/);

        vi.stubEnv('OWNER_ID', gm);
        expect(await gmAs.query(api.feedback.list, {})).toHaveLength(1);
        vi.unstubAllEnvs();
    });
});

describe('every other door', () =>
{
    test('a player cannot reach the GM\'s sessions, music, monsters, uploads or the owner\'s lists', async () =>
    {
        const { aliceAs, sessionId } = await table();
        const refused = [
            () => aliceAs.query(api.sessions.list, {}),
            () => aliceAs.mutation(api.sessions.create, { name: 'Mine now' }),
            () => aliceAs.mutation(api.sessions.rename, { sessionId, name: 'Mine now' }),
            () => aliceAs.mutation(api.sessions.remove, { sessionId }),
            () => aliceAs.query(api.music.list, {}),
            () => aliceAs.mutation(api.music.save, { name: 'Song', link: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }),
            () => aliceAs.query(api.sounds.list, {}),
            () => aliceAs.query(api.presets.list, {}),
            () => aliceAs.mutation(api.presets.save, { name: 'Wolf', markdown: '', downs: true, color: '#aa0000' }),
            () => aliceAs.mutation(api.pictures.uploadUrl, {}),
            () => aliceAs.query(api.hosts.overview, {}),
            () => aliceAs.query(api.feedback.list, {}),
        ];

        for (const call of refused)
            await expect(call()).rejects.toThrow();

        expect(await aliceAs.query(api.play.status, { sessionId: sessionId as string })).not.toBeNull();
    });

    test('a host who is not the owner cannot approve hosts or read feedback', async () =>
    {
        const { gmAs } = await table();

        await expect(gmAs.query(api.hosts.overview, {})).rejects.toThrow();
        await expect(gmAs.query(api.feedback.list, {})).rejects.toThrow();
    });

    test('nobody signed in gets nothing and changes nothing', async () =>
    {
        const { t, sessionId, goblin } = await table();

        expect(await t.query(api.play.status, { sessionId: sessionId as string })).toBeNull();
        await expect(t.mutation(api.play.hide, { tokenId: goblin, hidden: true })).rejects.toThrow();
        await expect(t.mutation(api.chat.send, { sessionId, text: 'hi' })).rejects.toThrow();
        await expect(t.mutation(api.hosts.ask, {})).rejects.toThrow();
    });

    test('saved characters need Discord and stay their owner\'s', async () =>
    {
        const { t, aliceAs } = await table();
        const character = { name: 'Vex', color: '#3366ff', size: 'medium' as const, maxHp: 20, ac: 14, perception: 12 };
        const [carol, dave] = await t.run(async (ctx) => [await ctx.db.insert('users', { name: 'Carol' }), await ctx.db.insert('users', { name: 'Dave' })]);
        const carolAs = t.withIdentity({ subject: `${carol}|test` });
        const daveAs = t.withIdentity({ subject: `${dave}|test` });

        await expect(aliceAs.mutation(api.characters.save, character)).rejects.toThrow(/Discord/);

        const characterId = await carolAs.mutation(api.characters.save, character);

        await expect(daveAs.mutation(api.characters.remove, { characterId })).rejects.toThrow();
        await expect(daveAs.mutation(api.characters.save, { ...character, characterId, name: 'Stolen' })).rejects.toThrow();
        await expect(daveAs.mutation(api.characters.saveCompanion, { characterId, name: 'Wolf', size: 'medium', maxHp: 10, ac: 12 })).rejects.toThrow();
        expect(await daveAs.query(api.characters.mine, {})).toHaveLength(0);
        expect(await carolAs.query(api.characters.mine, {})).toHaveLength(1);
    });
});

describe('rates', () =>
{
    test('a new anonymous sign-in does not start the feedback count over', async () =>
    {
        const { t, gmAs, aliceAs } = await table();
        const note = { kind: 'bug' as const, text: 'Spam', context: { page: '/tavrn', width: 400, height: 800, style: 'modern' as const, theme: 'dark' as const } };
        const fresh = async () => t.withIdentity({ subject: `${await t.run((ctx) => ctx.db.insert('users', { isAnonymous: true }))}|test` });

        for (let sent = 0; sent < 20; sent++)
            await (await fresh()).mutation(api.feedback.send, note);

        await expect((await fresh()).mutation(api.feedback.send, note)).rejects.toThrow(/Too many/);

        // Someone signed in with Discord, or a player at a table, has their own count.
        await gmAs.mutation(api.feedback.send, note);
        await aliceAs.mutation(api.feedback.send, note);
    });
});

describe('sign-ins', () =>
{
    test('the cleanup keeps live refresh tokens and drops spent ones and ended sign-ins', async () =>
    {
        const { t, alice } = await table();
        const now = Date.now();
        const day = 24 * 60 * 60 * 1000;
        const ids = await t.run(async (ctx) =>
        {
            const live = await ctx.db.insert('authSessions', { userId: alice, expirationTime: now + day });
            const ended = await ctx.db.insert('authSessions', { userId: alice, expirationTime: now - 1 });
            const token = (sessionId: typeof live, firstUsedTime?: number) => ctx.db.insert('authRefreshTokens', { sessionId, expirationTime: now + day, firstUsedTime });

            return { live, ended, active: await token(live), justUsed: await token(live, now - 1000), spent: await token(live, now - 2 * day), orphan: await token(ended) };
        });

        await t.mutation(internal.auth.cleanUp, { cursor: null });

        const left = await t.run(async (ctx) => ({
            tokens: (await ctx.db.query('authRefreshTokens').collect()).map((token) => token._id).sort(),
            ended: await ctx.db.get('authSessions', ids.ended),
        }));

        expect(left.tokens).toEqual([ids.active, ids.justUsed].sort());
        expect(left.ended).toBeNull();
    });
});

describe('chat pictures', () =>
{
    const post = (as: { fetch: (path: string, init?: RequestInit) => Promise<Response> }, sessionId: string, bytes: number, type = 'image/webp') =>
        as.fetch(`/chat-picture?session=${sessionId}`, { method: 'POST', headers: { 'Content-Type': type, 'Content-Length': String(bytes) }, body: new Uint8Array(bytes) });
    const stored = (t: Awaited<ReturnType<typeof table>>['t']) => t.run(async (ctx) => (await ctx.db.system.query('_storage').collect()).length);

    test('are checked before anything is stored', async () =>
    {
        const { t, aliceAs, strangerAs, sessionId } = await table();

        expect((await t.fetch(`/chat-picture?session=${sessionId}`, { method: 'POST' })).status).toBe(401);
        expect((await post(strangerAs, sessionId, 100)).status).toBe(403);
        expect((await post(aliceAs, 'nonsense', 100)).status).toBe(403);
        expect((await post(aliceAs, sessionId, 100, 'image/svg+xml')).status).toBe(415);
        expect((await post(aliceAs, sessionId, 9 * 1024 * 1024)).status).toBe(413);
        expect(await stored(t)).toBe(0);
    });

    test('a player\'s picture goes into the chat', async () =>
    {
        const { t, aliceAs, bobAs, sessionId } = await table();
        const response = await post(aliceAs, sessionId, 100);
        const { storageId } = (await response.json()) as { storageId: Id<'_storage'> };

        expect(await stored(t)).toBe(1);
        expect(await aliceAs.mutation(api.chat.send, { sessionId, text: '', storageId })).toBe(true);
        expect((await bobAs.query(api.chat.list, { sessionId })).some((message) => message.picture)).toBe(true);
    });
});

describe('quick sounds', () =>
{
    /** Two GMs, and a way to store a file as an upload address would: any type, any size. */
    async function sounding()
    {
        const { t, gmAs, aliceAs } = await table();
        const other = await t.run(async (ctx) =>
        {
            const userId = await ctx.db.insert('users', { name: 'Other' });

            await ctx.db.insert('hosts', { userId, approvedAt: 0 });

            return userId;
        });
        const store = (type = 'audio/mpeg', bytes = 100) => t.run((ctx) => ctx.storage.store(new Blob([new Uint8Array(bytes)], { type })));
        const files = () => t.run(async (ctx) => (await ctx.db.system.query('_storage').collect()).length);

        return { t, gmAs, aliceAs, otherAs: t.withIdentity({ subject: `${other}|test` }), store, files };
    }

    test('are kept for their GM alone, and go with their file', async () =>
    {
        const { t, gmAs, aliceAs, otherAs, store, files } = await sounding();
        const storageId = await store();
        const soundId = await gmAs.mutation(api.sounds.add, { storageId, name: 'door' });

        if (!soundId)
            throw new Error('The sound was refused.');

        expect(await gmAs.query(api.sounds.list, {})).toEqual([{ id: soundId, name: 'Door', src: storageId }]);
        expect(await otherAs.query(api.sounds.list, {})).toEqual([]);
        await expect(aliceAs.mutation(api.sounds.remove, { soundId })).rejects.toThrow();

        // Neither another GM nor the sweep of left uploads takes it, nor can it be claimed twice.
        await otherAs.mutation(api.sounds.remove, { soundId });
        expect(await otherAs.mutation(api.sounds.add, { storageId, name: 'Mine now' })).toBeNull();
        vi.useFakeTimers({ now: Date.now() + 60 * 60 * 1000, toFake: ['Date'] });
        await t.mutation(internal.pictures.sweep, { since: 0 });
        vi.useRealTimers();
        expect(await files()).toBe(1);

        await gmAs.mutation(api.sounds.remove, { soundId });
        expect(await gmAs.query(api.sounds.list, {})).toEqual([]);
        expect(await files()).toBe(0);
    });

    test('refuse players, other files, big files and one too many', async () =>
    {
        const { gmAs, aliceAs, store, files } = await sounding();

        expect(await gmAs.mutation(api.sounds.add, { storageId: await store('text/html'), name: 'Page' })).toBeNull();
        expect(await gmAs.mutation(api.sounds.add, { storageId: await store('audio/mpeg', maxSoundBytes + 1), name: 'Long' })).toBeNull();
        expect(await files()).toBe(0);

        await expect(aliceAs.mutation(api.sounds.add, { storageId: await store(), name: 'Mine' })).rejects.toThrow();

        for (let at = 0; at < maxSounds; at++)
            await gmAs.mutation(api.sounds.add, { storageId: await store(), name: `Sound ${at}` });

        await expect(gmAs.mutation(api.sounds.add, { storageId: await store(), name: 'Extra' })).rejects.toThrow(/Delete one first/);
        expect(await gmAs.query(api.sounds.list, {})).toHaveLength(maxSounds);
    });
});

describe('deleting a session', () =>
{
    test('takes its chat, pictures, rulers and table state with it', async () =>
    {
        const { t, aliceAs, gmAs, sessionId } = await table();
        const response = await aliceAs.fetch(`/chat-picture?session=${sessionId}`, { method: 'POST', headers: { 'Content-Type': 'image/webp', 'Content-Length': '100' }, body: new Uint8Array(100) });
        const { storageId } = (await response.json()) as { storageId: Id<'_storage'> };

        await aliceAs.mutation(api.chat.send, { sessionId, text: '', storageId });
        await aliceAs.mutation(api.passing.mark, { sessionId, mark: { kind: 'ruler', from: { x: 125, y: 125 }, to: { x: 225, y: 125 } } });
        await gmAs.mutation(api.play.readNote, { sessionId, noteId: 'trap' });
        await gmAs.mutation(api.sessions.remove, { sessionId });

        const left = await t.run(async (ctx) => [
            ...(await ctx.db.query('messages').collect()),
            ...(await ctx.db.query('marks').collect()),
            ...(await ctx.db.query('tableState').collect()),
            ...(await ctx.db.query('tokens').collect()),
            ...(await ctx.db.system.query('_storage').collect()),
        ]);

        expect(left).toEqual([]);
    });
});

describe('a map\'s own music', () =>
{
    /** The saved music of the cave, and a save of it with another track. */
    async function musical()
    {
        const seeded = await table();
        const { t, gm, gmAs, sessionId } = seeded;
        const [song, theirs, other] = await t.run(async (ctx) =>
        {
            const host = await ctx.db.insert('users', { name: 'Other GM' });

            await ctx.db.insert('hosts', { userId: host, approvedAt: 0 });

            return [
                await ctx.db.insert('music', { ownerId: gm, name: 'Cave', videoId: 'dQw4w9WgXcQ' }),
                await ctx.db.insert('music', { ownerId: host, name: 'Theirs', videoId: 'dQw4w9WgXcQ' }),
                host,
            ];
        });
        const saveAs = (who: typeof gmAs, music?: string) => who.mutation(api.sessions.save, { sessionId, order: [cave.id], changed: [{ ...cave, music, musicVolume: 30, musicMuted: true }], held: [] });
        const musicOf = async () => (await gmAs.query(api.sessions.load, { sessionId })).scenarios[0].music;

        return { ...seeded, song, theirs, otherAs: t.withIdentity({ subject: `${other}|test` }), saveAs, musicOf };
    }

    test('the GM sets one of their own tracks, and players never receive it', async () =>
    {
        const { aliceAs, gmAs, sessionId, song, saveAs, musicOf } = await musical();

        await saveAs(gmAs, song);

        expect(await musicOf()).toBe(song);

        const map = await aliceAs.query(api.play.scenario, { sessionId });

        expect(JSON.stringify(map)).not.toContain(song);
        expect(map?.musicVolume).toBeUndefined();
        expect(map?.musicMuted).toBeUndefined();

        await saveAs(gmAs);

        expect(await musicOf()).toBeUndefined();
    });

    test('a player or another GM cannot set it', async () =>
    {
        const { aliceAs, otherAs, song, theirs, saveAs, musicOf } = await musical();

        await expect(saveAs(aliceAs, song)).rejects.toThrow();
        await expect(saveAs(otherAs, theirs)).rejects.toThrow();
        expect(await musicOf()).toBeUndefined();
    });

    test('another GM\'s track, or one removed since, saves the map without music', async () =>
    {
        const { gmAs, song, theirs, saveAs, musicOf } = await musical();

        await saveAs(gmAs, theirs);

        expect(await musicOf()).toBeUndefined();

        await gmAs.mutation(api.music.remove, { trackId: song });
        await saveAs(gmAs, song);

        expect(await musicOf()).toBeUndefined();
    });
});

describe('another map', () =>
{
    test('players hear the name of the map being played, and of no other', async () =>
    {
        const { aliceAs, gmAs, sessionId } = await table();
        const heard = async () => JSON.stringify([await aliceAs.query(api.play.scenario, { sessionId }), await aliceAs.query(api.play.status, { sessionId })]);

        await gmAs.mutation(api.sessions.save, { sessionId, order: [cave.id, 'crypt'], changed: [{ ...cave, id: 'crypt', name: 'Crypt of the Traitor' }], held: [] });

        expect(await heard()).not.toContain('Traitor');

        await gmAs.mutation(api.play.open, { sessionId, scenarioId: 'crypt' });

        expect(await heard()).toContain('Traitor');
        expect(await heard()).not.toContain('Cave');
    });

    test('players start at the spawn point, and come back to where they stood', async () =>
    {
        const { aliceAs, aliceToken, gmAs, sessionId, tokenAt } = await table();
        const crypt = { ...cave, id: 'crypt', spawn: { x: 225, y: 325 } };
        const open = (scenarioId: string) => gmAs.mutation(api.play.open, { sessionId, scenarioId });
        const spot = async () =>
        {
            const token = await tokenAt(aliceToken);

            return token && { x: token.x, y: token.y };
        };

        await gmAs.mutation(api.sessions.save, { sessionId, order: [cave.id, crypt.id], changed: [crypt], held: [] });
        await gmAs.mutation(api.play.move, { tokenId: aliceToken, x: 75, y: 425 });
        await open(crypt.id);

        expect(await spot()).toEqual(crypt.spawn);

        // A grid lined up mid map on the map they left, so its offset is below 0, carries their spot along.
        await gmAs.mutation(api.sessions.save, { sessionId, order: [cave.id, crypt.id], changed: [{ ...cave, grid: { ...cave.grid, size: 60, offsetX: -40, offsetY: -80 } }], held: [] });
        await gmAs.mutation(api.play.setStats, { tokenId: aliceToken, hp: 7, maxHp: 20, tempHp: 0, ac: 14, perception: 12 });
        await open(cave.id);

        expect(await spot()).toEqual({ x: 50, y: 430 });
        // Only the spot comes back, the rest is as it is now.
        expect((await tokenAt(aliceToken))?.hp).toBe(7);
        expect(JSON.stringify(await aliceAs.query(api.play.tokens, { sessionId }))).not.toContain('stood');

        await open(crypt.id);

        expect(await spot()).toEqual(crypt.spawn);
    });

    test('a map without a spawn point gives phones no token but their own, and keeps everyone as they were', async () =>
    {
        const { aliceAs, aliceToken, gmAs, sessionId, tokenAt } = await table();
        const world = { ...cave, id: 'world', noSpawn: true };
        const open = (scenarioId: string) => gmAs.mutation(api.play.open, { sessionId, scenarioId });
        const names = async (as: typeof gmAs, asPlayer?: boolean) => (await as.query(api.play.tokens, { sessionId, asPlayer }))?.map((token) => token.name).sort();
        const save = (changed: Scenario) => gmAs.mutation(api.sessions.save, { sessionId, order: [cave.id, world.id], changed: [changed], held: [] });

        await save(world);
        await gmAs.mutation(api.play.move, { tokenId: aliceToken, x: 75, y: 425 });
        await gmAs.mutation(api.play.setStats, { tokenId: aliceToken, hp: 7, maxHp: 20, tempHp: 0, ac: 14, perception: 12 });
        await gmAs.mutation(api.play.setInitiative, { sessionId, initiative: { begun: true, round: 1, order: [{ tokenId: aliceToken, roll: 12 }], turn: aliceToken } });
        await open(world.id);

        expect(await names(aliceAs)).toEqual(['Alice']);
        expect(await names(gmAs, true)).toEqual([]);
        expect(await names(gmAs)).toEqual(['Alice', 'Bob']);
        // A map switch ends the fight, so no phone waits for a turn here.
        expect((await aliceAs.query(api.play.status, { sessionId: sessionId as string }))?.fight).toBeNull();

        // Given a spawn point while it is open, everyone shows on it, and off again.
        await save({ ...world, noSpawn: undefined });
        expect(await names(aliceAs)).toEqual(['Alice', 'Bob']);
        await save(world);
        expect(await names(aliceAs)).toEqual(['Alice']);

        await open(cave.id);

        expect(await names(aliceAs)).toContain('Bob');
        expect(await tokenAt(aliceToken)).toMatchObject({ x: 75, y: 425, hp: 7 });
    });
});

describe('a map\'s weather', () =>
{
    test('the GM sets it and takes it off, every player gets it, and only a known one saves', async () =>
    {
        const { aliceAs, gmAs, sessionId } = await table();
        const saveAs = (who: typeof gmAs, weather?: Scenario['weather']) => who.mutation(api.sessions.save, { sessionId, order: [cave.id], changed: [{ ...cave, weather }], held: [] });
        const weatherOf = async () => (await aliceAs.query(api.play.scenario, { sessionId }))?.weather;

        await saveAs(gmAs, 'snow');

        expect(await weatherOf()).toBe('snow');

        await expect(saveAs(gmAs, 'frogs' as Scenario['weather'])).rejects.toThrow();
        await expect(saveAs(aliceAs, 'rain')).rejects.toThrow();

        expect(await weatherOf()).toBe('snow');

        await saveAs(gmAs);

        expect(await weatherOf()).toBeUndefined();
    });

    test('its sky is saved with the map, weather or none, kept in range', async () =>
    {
        const { aliceAs, gmAs, sessionId } = await table();
        const saved = async (sky?: number) =>
        {
            await gmAs.mutation(api.sessions.save, { sessionId, order: [cave.id], changed: [{ ...cave, sky }], held: [] });

            return (await aliceAs.query(api.play.scenario, { sessionId }))?.sky;
        };

        expect(await saved(-0.4)).toBe(-0.4);
        expect(await saved(9000)).toBe(1);
        expect(await saved(NaN)).toBe(0);
        expect(await saved()).toBeUndefined();
    });

    test('its intensity is saved with the map, kept in range', async () =>
    {
        const { aliceAs, gmAs, sessionId } = await table();
        const saved = async (weatherIntensity?: number) =>
        {
            await gmAs.mutation(api.sessions.save, { sessionId, order: [cave.id], changed: [{ ...cave, weather: 'rain', weatherIntensity }], held: [] });

            return (await aliceAs.query(api.play.scenario, { sessionId }))?.weatherIntensity;
        };

        expect(await saved(0.8)).toBe(0.8);
        expect(await saved(9000)).toBe(1);
        expect(await saved(-1)).toBe(0.05);
        expect(await saved(NaN)).toBe(0.5);
        expect(await saved()).toBeUndefined();
    });
});

describe('calling everyone', () =>
{
    test('the GM\'s call goes through right after a ping, a player\'s is refused', async () =>
    {
        const { gmAs, aliceAs, strangerAs, sessionId } = await table();
        const heard = () => aliceAs.query(api.passing.ping, { sessionId });

        await gmAs.mutation(api.passing.sendPing, { sessionId, x: 100, y: 100 });
        await gmAs.mutation(api.passing.sendPing, { sessionId, x: 200, y: 100 });
        expect(await heard()).toMatchObject({ x: 100, y: 100 });
        expect((await heard())?.call).toBeUndefined();

        await gmAs.mutation(api.passing.sendPing, { sessionId, x: 300, y: 100, call: true });
        expect(await heard()).toMatchObject({ x: 300, y: 100, call: true });

        await expect(aliceAs.mutation(api.passing.sendPing, { sessionId, x: 50, y: 50, call: true })).rejects.toThrow(/Only the GM/);
        await expect(strangerAs.mutation(api.passing.sendPing, { sessionId, x: 50, y: 50, call: true })).rejects.toThrow(/Join the session/);
        expect(await heard()).toMatchObject({ x: 300, y: 100 });
    });
});

describe('rest', () =>
{
    test('a player rests only themselves, the GM rests every player, and a stranger cannot', async () =>
    {
        const { t, gmAs, aliceAs, strangerAs, sessionId, aliceToken, bobToken, goblin, tokenAt } = await table();

        await t.run((ctx) => ctx.db.patch('tokens', aliceToken, { hp: 3, tempHp: 4, conditions: [{ id: 'prone' }] }));
        await t.run((ctx) => ctx.db.patch('tokens', bobToken, { hp: 5 }));
        await t.run((ctx) => ctx.db.patch('tokens', goblin, { hp: 2 }));

        await expect(strangerAs.mutation(api.play.rest, { sessionId })).rejects.toThrow(/Join the session/);

        await aliceAs.mutation(api.play.rest, { sessionId });

        expect(await tokenAt(aliceToken)).toMatchObject({ hp: 20, tempHp: 0, conditions: [] });
        expect((await tokenAt(bobToken))?.hp).toBe(5);

        await gmAs.mutation(api.play.rest, { sessionId });

        expect((await tokenAt(bobToken))?.hp).toBe(20);
        expect((await tokenAt(goblin))?.hp).toBe(2);
    });

    test('the GM rests one player, and a player nobody else', async () =>
    {
        const { t, gmAs, aliceAs, sessionId, aliceToken, bobToken, goblin, tokenAt } = await table();

        await t.run((ctx) => ctx.db.patch('tokens', aliceToken, { hp: 3 }));
        await t.run((ctx) => ctx.db.patch('tokens', bobToken, { hp: 5, tempHp: 4, conditions: [{ id: 'prone' }] }));
        await t.run((ctx) => ctx.db.patch('tokens', goblin, { hp: 2 }));

        await expect(aliceAs.mutation(api.play.rest, { sessionId, tokenId: bobToken })).rejects.toThrow(/Only the GM/);

        expect((await tokenAt(bobToken))?.hp).toBe(5);

        await gmAs.mutation(api.play.rest, { sessionId, tokenId: bobToken });
        await gmAs.mutation(api.play.rest, { sessionId, tokenId: goblin });

        expect(await tokenAt(bobToken)).toMatchObject({ hp: 20, tempHp: 0, conditions: [] });
        expect((await tokenAt(aliceToken))?.hp).toBe(3);
        expect((await tokenAt(goblin))?.hp).toBe(2);
    });
});

type Table = Awaited<ReturnType<typeof table>>;

/** Carol, signed in with Discord, at the table as her saved character Vex. */
async function carolJoins({ t, sessionId }: Table)
{
    const carol = await t.run((ctx) => ctx.db.insert('users', { name: 'Carol' }));
    const carolAs = t.withIdentity({ subject: `${carol}|test` });
    const vex = { name: 'Vex', color: '#3366ff', size: 'medium' as const, maxHp: 20, ac: 14, perception: 12 };
    const characterId = await carolAs.mutation(api.characters.save, vex);
    const join = () => carolAs.mutation(api.play.join, { sessionId, password, ...vex, characterId });

    return { carolAs, characterId, join, carolToken: await join() };
}

describe('a character at the table', () =>
{
    const vex = { name: 'Vex', color: '#3366ff', size: 'medium' as const, maxHp: 20, ac: 14, perception: 12 };
    const red = { name: 'Vexa', color: '#cc2233', size: 'large' as const };

    /** Carol's Vex at the table, hurt and with a condition, and a wolf beside them. */
    async function hurtVex(at: Table)
    {
        const carol = await carolJoins(at);
        const { carolAs, carolToken } = carol;

        if (!carolToken)
            throw new Error('Carol could not join.');

        const wolf = await carolAs.mutation(api.summons.add, { sessionId: at.sessionId, name: 'Wolf', size: 'medium', maxHp: 11, ac: 13 });

        await carolAs.mutation(api.play.setStats, { tokenId: carolToken, hp: 7, maxHp: 20, tempHp: 3, ac: 14, perception: 12 });
        await carolAs.mutation(api.play.setConditions, { tokenId: carolToken, conditions: [{ id: 'prone' }] });
        await carolAs.mutation(api.loot.change, { sessionId: at.sessionId, change: { kind: 'add', text: 'Sword', to: carolToken } });

        return { ...carol, carolToken, wolf };
    }

    const post = (as: { fetch: (path: string, init?: RequestInit) => Promise<Response> }, to: string) =>
        as.fetch(`/avatar?${to}`, { method: 'POST', headers: { 'Content-Type': 'image/webp', 'Content-Length': '100' }, body: new Uint8Array(100) });
    const files = (t: Table['t']) => t.run(async (ctx) => (await ctx.db.system.query('_storage').collect()).map((file) => file._id as string));

    test('a change in the main menu reaches the token, its companions\' ring and its things, not its numbers', async () =>
    {
        const at = await table();
        const { carolAs, characterId, carolToken, wolf } = await hurtVex(at);
        const before = await at.tokenAt(carolToken);

        await carolAs.mutation(api.characters.save, { ...vex, characterId, name: red.name, color: red.color, maxHp: 30 });

        expect(await at.tokenAt(carolToken)).toEqual({ ...before, name: red.name, color: red.color });
        expect(before).toMatchObject({ hp: 7, tempHp: 3, maxHp: 20, conditions: [{ id: 'prone' }] });
        expect(await at.tokenAt(wolf)).toMatchObject({ name: 'Wolf', color: red.color, hp: 11 });
        expect((await at.gmAs.query(api.loot.list, { sessionId: at.sessionId }))?.things[0].owner?.name).toBe(red.name);

        await carolAs.mutation(api.characters.save, { ...vex, ...red, characterId });
        expect(await at.tokenAt(carolToken)).toMatchObject({ size: 'large', hp: 7, tempHp: 3 });
    });

    test('a change at the table reaches the saved character, not its numbers', async () =>
    {
        const at = await table();
        const { carolAs, carolToken, wolf } = await hurtVex(at);

        await carolAs.mutation(api.play.setLook, { sessionId: at.sessionId, ...red });

        expect(await at.tokenAt(carolToken)).toMatchObject({ ...red, hp: 7, tempHp: 3, conditions: [{ id: 'prone' }] });
        expect(await at.tokenAt(wolf)).toMatchObject({ color: red.color });
        expect(await carolAs.query(api.characters.mine, {})).toMatchObject([{ ...vex, ...red }]);
    });

    test('a size the GM gives is for this table only', async () =>
    {
        const at = await table();
        const { carolAs, carolToken } = await hurtVex(at);

        await at.gmAs.mutation(api.play.setSize, { tokenId: carolToken, size: 'huge' });

        expect(await at.tokenAt(carolToken)).toMatchObject({ size: 'huge' });
        expect(await carolAs.query(api.characters.mine, {})).toMatchObject([{ size: 'medium' }]);
    });

    test('a guest changes their own token and nobody else\'s', async () =>
    {
        const { aliceAs, strangerAs, gmAs, sessionId, aliceToken, bobToken, tokenAt } = await table();
        const bob = await tokenAt(bobToken);

        await aliceAs.mutation(api.loot.change, { sessionId, change: { kind: 'add', text: 'Shield', to: aliceToken } });
        await aliceAs.mutation(api.play.setLook, { sessionId, ...red });

        expect(await tokenAt(aliceToken)).toMatchObject({ ...red, hp: 20 });
        expect(await tokenAt(bobToken)).toEqual(bob);
        expect((await gmAs.query(api.loot.list, { sessionId }))?.things[0].owner).toEqual({ tokenId: aliceToken, name: red.name });
        await expect(strangerAs.mutation(api.play.setLook, { sessionId, ...red })).rejects.toThrow(/Join the table/);
        await expect(aliceAs.mutation(api.play.setLook, { sessionId, ...red, name: ' ' })).rejects.toThrow(/name/);
        await expect(aliceAs.mutation(api.play.setLook, { sessionId, ...red, color: 'red' })).rejects.toThrow(/colour/);
    });

    test('someone else cannot change a character or its picture, at the table or away', async () =>
    {
        const at = await table();
        const { characterId, carolToken, wolf } = await hurtVex(at);
        const dave = await at.t.run((ctx) => ctx.db.insert('users', { name: 'Dave' }));
        const daveAs = at.t.withIdentity({ subject: `${dave}|test` });
        const before = await at.tokenAt(carolToken);

        await expect(daveAs.mutation(api.characters.save, { ...vex, ...red, characterId })).rejects.toThrow();
        expect((await post(daveAs, `character=${characterId}`)).status).toBe(403);
        expect((await post(at.aliceAs, `session=${at.sessionId}&token=${wolf}`)).status).toBe(403);
        expect(await at.tokenAt(carolToken)).toEqual(before);
        expect(await files(at.t)).toEqual([]);
    });

    test('a new picture shows on both, from either side, and only the old file goes', async () =>
    {
        const at = await table();
        const { carolAs, characterId, carolToken, wolf } = await hurtVex(at);
        const companionId = (await at.tokenAt(wolf))?.companionId;
        const shown = async () =>
        {
            const [character] = (await carolAs.query(api.characters.mine, {})) ?? [];
            const tokens = [await at.tokenAt(carolToken), await at.tokenAt(wolf)];

            expect(tokens.map((token) => token?.avatar)).toEqual([character.avatar, character.companions[0].avatar]);

            return tokens.flatMap((token) => token?.avatar ?? []).sort();
        };

        const seen = new Set<string>();

        for (const to of [`session=${at.sessionId}`, `character=${characterId}`, `session=${at.sessionId}&token=${wolf}`, `companion=${companionId}`])
        {
            expect((await post(carolAs, to)).status).toBe(204);

            const now = await shown();

            expect((await files(at.t)).sort()).toEqual(now);
            now.forEach((file) => seen.add(file));
        }

        expect(seen.size).toBe(4);
    });

    test('how far a picture sticks out follows it both ways, without a new file, until one is picked', async () =>
    {
        const at = await table();
        const { carolAs, characterId, carolToken, wolf, join } = await hurtVex(at);
        const companionId = (await at.tokenAt(wolf))?.companionId;
        const cutOut = { out: 0, width: 0.5, height: 1, below: 0, aside: 0 };
        const sent = encodeURIComponent(JSON.stringify(cutOut));
        const saved = async () => (await carolAs.query(api.characters.mine, {}))?.[0];
        const wolfStats = { name: 'Wolf', size: 'medium' as const, maxHp: 11, ac: 13 };

        expect((await post(carolAs, `character=${characterId}&cutOut=${sent}`)).status).toBe(204);
        expect((await post(carolAs, `session=${at.sessionId}&token=${wolf}&cutOut=${sent}`)).status).toBe(204);
        expect(await at.tokenAt(carolToken)).toMatchObject({ cutOut });
        expect((await saved())?.companions[0]).toMatchObject({ cutOut });

        const kept = await files(at.t);

        // From the main menu to the table, then back, past what the slider goes to.
        await carolAs.mutation(api.characters.save, { ...vex, characterId, cutOut: { ...cutOut, out: 1.2 } });
        expect((await at.tokenAt(carolToken))?.cutOut?.out).toBe(1.2);
        await carolAs.mutation(api.play.setLook, { sessionId: at.sessionId, name: 'Vex', color: vex.color, size: 'medium', cutOut: { ...cutOut, out: 50 } });
        expect((await saved())?.cutOut?.out).toBe(1.5);

        await carolAs.mutation(api.characters.saveCompanion, { ...wolfStats, characterId, companionId, cutOut: { ...cutOut, out: 1.1 } });
        expect((await at.tokenAt(wolf))?.cutOut?.out).toBe(1.1);
        await carolAs.mutation(api.summons.edit, { ...wolfStats, tokenId: wolf, cutOut: { ...cutOut, out: 1.3 } });
        expect((await saved())?.companions[0].cutOut?.out).toBe(1.3);

        // A save that does not name it leaves it be, as does joining again.
        await carolAs.mutation(api.characters.save, { ...vex, characterId });
        await join();
        expect((await at.tokenAt(carolToken))?.cutOut?.out).toBe(1.5);
        expect(await files(at.t)).toEqual(kept);

        // A new picture without a see-through background has none.
        expect((await post(carolAs, `session=${at.sessionId}`)).status).toBe(204);
        expect((await at.tokenAt(carolToken))?.cutOut).toBeUndefined();
        expect((await saved())?.cutOut).toBeUndefined();
    });

    test('a companion deleted in the main menu, or with its character, stays at the table without its picture', async () =>
    {
        for (const whole of [false, true])
        {
            const at = await table();
            const { carolAs, characterId, wolf } = await hurtVex(at);
            const companionId = (await at.tokenAt(wolf))?.companionId;

            if (!companionId)
                throw new Error('The wolf was not kept.');

            await post(carolAs, `companion=${companionId}`);
            expect((await at.tokenAt(wolf))?.avatar).toBeDefined();

            if (whole)
                await carolAs.mutation(api.characters.remove, { characterId });
            else
                await carolAs.mutation(api.characters.removeCompanion, { companionId });

            const token = await at.tokenAt(wolf);

            expect(token).toMatchObject({ name: 'Wolf', hp: 11 });
            expect(token?.avatar).toBeUndefined();
            expect(await files(at.t)).toEqual([]);
        }
    });

    test('a companion changed in the main menu changes at the table, at the HP it had', async () =>
    {
        const at = await table();
        const { carolAs, characterId, wolf } = await hurtVex(at);

        await at.gmAs.mutation(api.play.setStats, { tokenId: wolf, hp: 4, maxHp: 11, tempHp: 0, ac: 13, perception: 10 });

        const companionId = (await at.tokenAt(wolf))?.companionId;

        await carolAs.mutation(api.characters.saveCompanion, { characterId, companionId, name: 'Dire wolf', size: 'large', maxHp: 37, ac: 14 });
        expect(await at.tokenAt(wolf)).toMatchObject({ name: 'Dire wolf', size: 'large', color: vex.color, hp: 4, maxHp: 11 });
    });
});

describe('player notes', () =>
{
    const secret = 'The mayor is a vampire';

    test('only the character\'s own player reads and writes them', async () =>
    {
        const at = await table();
        const { t, gmAs, aliceAs, strangerAs, sessionId } = at;
        const { carolAs, characterId } = await carolJoins(at);
        const dave = await t.run((ctx) => ctx.db.insert('users', { name: 'Dave' }));
        const others = [gmAs, aliceAs, strangerAs, t.withIdentity({ subject: `${dave}|test` }), t];

        await carolAs.mutation(api.notes.save, { characterId, text: secret, from: 0 });
        expect((await carolAs.query(api.notes.mine, { characterId }))?.text).toBe(secret);

        for (const other of others)
        {
            expect(await other.query(api.notes.mine, { characterId })).toBeNull();
            await expect(other.mutation(api.notes.save, { characterId, text: 'Mine now', from: 1 })).rejects.toThrow();
        }

        expect((await carolAs.query(api.notes.mine, { characterId }))?.text).toBe(secret);

        // Nothing else the GM or the table gets holds them, or says which character has some.
        const heard = JSON.stringify([
            await gmAs.query(api.play.status, { sessionId: sessionId as string }),
            await gmAs.query(api.play.tokens, { sessionId }),
            await aliceAs.query(api.play.tokens, { sessionId }),
            await gmAs.query(api.chat.list, { sessionId }),
            await gmAs.query(api.loot.list, { sessionId }),
            await carolAs.query(api.characters.mine, {}),
        ]);

        expect(heard).not.toContain(secret);
        expect((await carolAs.query(api.play.status, { sessionId: sessionId as string }))?.characterId).toBe(characterId);
        expect((await aliceAs.query(api.play.status, { sessionId: sessionId as string }))?.characterId).toBeNull();
        expect((await gmAs.query(api.play.status, { sessionId: sessionId as string }))?.characterId).toBeNull();
    });

    test('outlive the session, and go with the character', async () =>
    {
        const at = await table();
        const { carolAs, characterId } = await carolJoins(at);

        await carolAs.mutation(api.notes.save, { characterId, text: secret, from: 0 });
        await at.gmAs.mutation(api.sessions.remove, { sessionId: at.sessionId });
        expect((await carolAs.query(api.notes.mine, { characterId }))?.text).toBe(secret);
        await carolAs.mutation(api.characters.remove, { characterId });
        expect(await at.t.run((ctx) => ctx.db.query('notes').collect())).toEqual([]);
    });

    test('keep what two devices wrote, and have a limit', async () =>
    {
        const at = await table();
        const { carolAs, characterId } = await carolJoins(at);

        expect(await carolAs.mutation(api.notes.save, { characterId, text: 'From the laptop', from: 0 })).toBe(1);
        expect(await carolAs.mutation(api.notes.save, { characterId, text: 'From the phone', from: 0 })).toBeNull();
        expect((await carolAs.query(api.notes.mine, { characterId }))?.text).toBe('From the laptop\n\nFrom the phone');
        // The same writing sent twice, as after a save whose answer never came.
        expect(await carolAs.mutation(api.notes.save, { characterId, text: 'From the laptop\n\nFrom the phone, more', from: 0 })).toBe(3);
        await expect(carolAs.mutation(api.notes.save, { characterId, text: 'x'.repeat(maxNotes + 1), from: 3 })).rejects.toThrow(/under/);
    });
});

describe('saved rolls', () =>
{
    const sword = { name: 'longsword', sides: 20, count: 1, modifier: 5 };

    test('only the player who saved them reads, changes and deletes them', async () =>
    {
        const { aliceAs, bobAs, gmAs, strangerAs, sessionId } = await table();
        const saved = (as: typeof aliceAs) => as.query(api.dice.saved, { sessionId });

        await aliceAs.mutation(api.dice.save, { sessionId, ...sword });

        const [{ id: row }] = await saved(aliceAs);
        const id = row as Id<'savedRolls'>;

        for (const other of [bobAs, gmAs, strangerAs])
        {
            expect(await saved(other)).toEqual([]);
            await expect(other.mutation(api.dice.save, { sessionId, id, ...sword })).rejects.toThrow();
            await other.mutation(api.dice.forget, { sessionId, id });
        }

        await aliceAs.mutation(api.dice.save, { sessionId, id, name: 'Greatsword', sides: 6, count: 2, modifier: 3 });
        expect(await saved(aliceAs)).toEqual([{ id, name: 'Greatsword', sides: 6, count: 2, modifier: 3 }]);

        await aliceAs.mutation(api.dice.forget, { sessionId, id });
        expect(await saved(aliceAs)).toEqual([]);
    });

    test('have limits', async () =>
    {
        const { aliceAs, sessionId } = await table();
        const save = (row: Partial<typeof sword>) => aliceAs.mutation(api.dice.save, { sessionId, ...sword, ...row });

        await expect(save({ sides: 7 })).rejects.toThrow(/Pick the dice/);
        await save({ name: ' ' });
        await save({ name: 'x'.repeat(100), modifier: 1e9 });
        expect(await aliceAs.query(api.dice.saved, { sessionId })).toMatchObject([{ name: `X${'x'.repeat(29)}`, modifier: 99 }, { name: '' }]);

        for (let row = 2; row < maxSavedRolls; row++)
            await save({});

        await expect(save({})).rejects.toThrow(/at most/);
    });

    test('stay with a saved character, and go with a token without one', async () =>
    {
        const at = await table();
        const { carolAs, characterId, join } = await carolJoins(at);
        const { aliceAs, gmAs, sessionId, t } = at;
        const kept = () => t.run((ctx) => ctx.db.query('savedRolls').collect());

        await carolAs.mutation(api.dice.save, { sessionId, ...sword });
        await aliceAs.mutation(api.dice.save, { sessionId, ...sword });
        await aliceAs.mutation(api.play.leave, { sessionId });
        await carolAs.mutation(api.play.leave, { sessionId });
        expect((await kept()).map((row) => row.owner)).toEqual([characterId]);

        await join();
        expect(await carolAs.query(api.dice.saved, { sessionId })).toHaveLength(1);

        await at.bobAs.mutation(api.dice.save, { sessionId, ...sword });
        await gmAs.mutation(api.sessions.remove, { sessionId });
        expect((await kept()).map((row) => row.owner)).toEqual([characterId]);

        await carolAs.mutation(api.characters.remove, { characterId });
        expect(await kept()).toEqual([]);
    });
});

describe('loot', () =>
{
    const things = async ({ gmAs, sessionId }: Table) => (await gmAs.query(api.loot.list, { sessionId }))?.things ?? [];
    const owners = async (at: Table) => (await things(at)).map((thing) => [thing.text, thing.owner?.name ?? 'Party']);
    const idOf = async (at: Table, text: string) => (await things(at)).find((thing) => thing.text === text)?.id ?? '';

    test('anyone at the table adds, takes and puts back, and the chat says so', async () =>
    {
        const at = await table();
        const { aliceAs, bobAs, gmAs, strangerAs, sessionId, aliceToken, bobToken } = at;

        await aliceAs.mutation(api.loot.change, { sessionId, change: { kind: 'add', text: 'rope' } });
        await bobAs.mutation(api.loot.change, { sessionId, change: { kind: 'add', text: 'Gem', to: bobToken } });
        await expect(aliceAs.mutation(api.loot.change, { sessionId, change: { kind: 'add', text: 'Curse', to: bobToken } })).rejects.toThrow(/Only the GM/);

        const rope = await idOf(at, 'Rope');

        await aliceAs.mutation(api.loot.change, { sessionId, change: { kind: 'take', id: rope } });
        expect(await owners(at)).toEqual([['Rope', 'Alice'], ['Gem', 'Bob']]);
        expect((await bobAs.query(api.loot.list, { sessionId }))?.things[0].owner?.tokenId).toBe(aliceToken);
        await aliceAs.mutation(api.loot.change, { sessionId, change: { kind: 'back', id: rope } });
        await aliceAs.mutation(api.loot.change, { sessionId, change: { kind: 'gold', by: 30 } });
        await expect(bobAs.mutation(api.loot.change, { sessionId, change: { kind: 'gold', by: -31 } })).rejects.toThrow(/30 GP/);

        expect((await gmAs.query(api.chat.list, { sessionId })).map((message) => `${message.name} ${message.text}`)).toEqual(['Alice added Rope', 'Bob picked up Gem', 'Alice took Rope', 'Alice put Rope back', 'Alice added 30 GP, 30 GP in all']);

        expect(await strangerAs.query(api.loot.list, { sessionId })).toBeNull();
        await expect(strangerAs.mutation(api.loot.change, { sessionId, change: { kind: 'gold', by: 1 } })).rejects.toThrow(/Join/);
    });

    test('a player cannot touch another\'s things or change a line, the GM can do it all', async () =>
    {
        const at = await table();
        const { aliceAs, bobAs, gmAs, sessionId, aliceToken, bobToken } = at;

        await bobAs.mutation(api.loot.change, { sessionId, change: { kind: 'add', text: 'Gem', to: bobToken } });

        const id = await idOf(at, 'Gem');

        for (const change of [{ kind: 'take', id }, { kind: 'back', id }, { kind: 'remove', id }, { kind: 'edit', id, text: 'Glass' }, { kind: 'edit', id, text: 'Gem', to: aliceToken }] as const)
            await expect(aliceAs.mutation(api.loot.change, { sessionId, change })).rejects.toThrow();

        // Not even their own, only take and put back.
        await expect(bobAs.mutation(api.loot.change, { sessionId, change: { kind: 'remove', id } })).rejects.toThrow(/Only the GM/);
        expect(await owners(at)).toEqual([['Gem', 'Bob']]);

        await gmAs.mutation(api.loot.change, { sessionId, change: { kind: 'edit', id, text: 'Ruby', to: aliceToken } });
        expect(await owners(at)).toEqual([['Ruby', 'Alice']]);
        await gmAs.mutation(api.loot.change, { sessionId, change: { kind: 'edit', id, text: 'Ruby' } });
        expect(await owners(at)).toEqual([['Ruby', 'Party']]);
        await gmAs.mutation(api.loot.change, { sessionId, change: { kind: 'remove', id } });
        expect(await owners(at)).toEqual([]);
    });

    test('a thing can have a value, only the GM changes it', async () =>
    {
        const at = await table();
        const { aliceAs, gmAs, sessionId } = at;

        await aliceAs.mutation(api.loot.change, { sessionId, change: { kind: 'add', text: 'Ruby', value: 50 } });
        await aliceAs.mutation(api.loot.change, { sessionId, change: { kind: 'add', text: 'Letter' } });
        expect((await things(at)).map((thing) => thing.value)).toEqual([50, undefined]);
        await expect(aliceAs.mutation(api.loot.change, { sessionId, change: { kind: 'add', text: 'Debt', value: -5 } })).rejects.toThrow(/in GP/);

        // The stash counts as party gold, but only coins can be spent.
        await aliceAs.mutation(api.loot.change, { sessionId, change: { kind: 'gold', by: 10 } });
        expect(stashWorth(await things(at))).toBe(50);
        await expect(aliceAs.mutation(api.loot.change, { sessionId, change: { kind: 'gold', by: -11 } })).rejects.toThrow(/10 GP in coins/);

        // It keeps its value when taken, and loses it when the GM clears it.
        await aliceAs.mutation(api.loot.change, { sessionId, change: { kind: 'take', id: await idOf(at, 'Ruby') } });
        expect((await things(at))[0].value).toBe(50);
        expect(stashWorth(await things(at))).toBe(0);
        await gmAs.mutation(api.loot.change, { sessionId, change: { kind: 'edit', id: await idOf(at, 'Letter'), text: 'Letter', value: 5 } });
        await gmAs.mutation(api.loot.change, { sessionId, change: { kind: 'edit', id: await idOf(at, 'Letter'), text: 'Letter' } });
        expect((await things(at))[1].value).toBeUndefined();
        expect((await gmAs.query(api.chat.list, { sessionId })).map((message) => message.text)).toEqual(['added Ruby (50 GP)', 'added Letter', 'added 10 GP, 60 GP in all', 'took Ruby', 'changed Letter to Letter (5 GP)', 'changed Letter (5 GP) to Letter']);
    });

    test('silver and copper are the two decimals, and add up exactly', async () =>
    {
        const { aliceAs, gmAs, sessionId } = await table();
        const pay = (by: number) => aliceAs.mutation(api.loot.change, { sessionId, change: { kind: 'gold', by } });

        await pay(0.1);
        await pay(0.2);
        await pay(12.04);
        await pay(-0.34);
        expect((await gmAs.query(api.loot.list, { sessionId }))?.gold).toBe(12);
        expect((await gmAs.query(api.chat.list, { sessionId })).at(-1)?.text).toBe('spent 0.34 GP, 12 GP left');
        await expect(pay(0.005)).rejects.toThrow(/two decimals/);
    });

    test('a saved character finds its things again, an anonymous one\'s go to the party', async () =>
    {
        const at = await table();
        const { t, aliceAs, gmAs, sessionId, aliceToken } = at;
        const { carolAs, join, carolToken } = await carolJoins(at);

        if (!carolToken)
            throw new Error('Carol could not join.');

        await carolAs.mutation(api.loot.change, { sessionId, change: { kind: 'add', text: 'Sword', to: carolToken } });
        await aliceAs.mutation(api.loot.change, { sessionId, change: { kind: 'add', text: 'Shield', to: aliceToken } });
        await aliceAs.mutation(api.loot.change, { sessionId, change: { kind: 'gold', by: 50 } });
        await carolAs.mutation(api.play.leave, { sessionId });
        await aliceAs.mutation(api.play.leave, { sessionId });

        expect(await owners(at)).toEqual([['Sword', 'Vex'], ['Shield', 'Party']]);
        expect((await gmAs.query(api.loot.list, { sessionId }))?.gold).toBe(50);

        // The GM rewords it while Vex is away, and it stays with Vex.
        await gmAs.mutation(api.loot.change, { sessionId, change: { kind: 'edit', id: await idOf(at, 'Sword'), text: 'Long sword', to: carolToken } });

        const again = await join();

        expect((await things(at))[0].owner).toEqual({ tokenId: again, name: 'Vex' });
        await carolAs.mutation(api.loot.change, { sessionId, change: { kind: 'back', id: await idOf(at, 'Long sword') } });

        await gmAs.mutation(api.sessions.remove, { sessionId });
        expect(await t.run((ctx) => ctx.db.query('loot').collect())).toEqual([]);
    });
});

/** A prepared session on the cave with a hurt Goblin and a map picture, and another GM with one of their own. */
async function prepared()
{
    const t = convexTest(schema, modules);
    const ids = await t.run(async (ctx) =>
    {
        const host = async (name: string) =>
        {
            const userId = await ctx.db.insert('users', { name });

            await ctx.db.insert('hosts', { userId, approvedAt: 0 });

            return userId;
        };

        const gm = await host('GM');
        const other = await host('Other GM');

        return { gm, other, alice: await ctx.db.insert('users', { isAnonymous: true }), storageId: await ctx.storage.store(new Blob([new Uint8Array(100)], { type: 'image/webp' })) };
    });
    const as = (userId: Id<'users'>) => t.withIdentity({ subject: `${userId}|test` });
    const [gmAs, otherAs, aliceAs] = [as(ids.gm), as(ids.other), as(ids.alice)];
    const sessionId = await gmAs.mutation(api.sessions.create, { name: 'Night' });
    const otherId = await otherAs.mutation(api.sessions.create, { name: 'Theirs' });
    const map: Scenario = { ...cave, background: ids.storageId, weather: 'rain' };

    await gmAs.mutation(api.pictures.addMap, { sessionId, storageId: ids.storageId });
    await gmAs.mutation(api.sessions.save, { sessionId, order: [cave.id], changed: [map], held: [] });
    await otherAs.mutation(api.sessions.save, { sessionId: otherId, order: [cave.id], changed: [cave], held: [] });
    await t.run((ctx) => ctx.db.insert('tokens', { sessionId, scenarioId: cave.id, kind: 'npc', name: 'Goblin', color: '#aa0000', size: 'medium', speed: 30, x: 275, y: 125, hp: 7, maxHp: 10, tempHp: 0, ac: 12, perception: 10 }));

    const start = () => gmAs.mutation(api.play.start, { sessionId, password, scenarioId: cave.id, date: '18 Dec 2026' });
    const join = (id: Id<'sessions'>) => aliceAs.mutation(api.play.join, { sessionId: id, password, name: 'Alice', color: '#3366ff', maxHp: 20, ac: 14, perception: 12, size: 'medium' });
    const close = (id: Id<'sessions'>, discard = false) => gmAs.mutation(api.play.end, { sessionId: id, discard });
    const tokensIn = (id: Id<'sessions'>) => t.run((ctx) => ctx.db.query('tokens').withIndex('by_sessionId_and_scenarioId', (q) => q.eq('sessionId', id)).collect());
    /** Everything the session holds, to see that nothing in it changed. */
    const whole = (id: Id<'sessions'>) => t.run(async (ctx) => ({
        session: await ctx.db.get('sessions', id),
        maps: await ctx.db.query('scenarios').withIndex('by_sessionId_and_scenario_id', (q) => q.eq('sessionId', id)).collect(),
        tokens: await ctx.db.query('tokens').withIndex('by_sessionId_and_scenarioId', (q) => q.eq('sessionId', id)).collect(),
    }));
    const files = () => t.run(async (ctx) => (await ctx.db.system.query('_storage').collect()).length);
    const stored = async () => (await gmAs.query(api.pictures.usage, {})).otherBytes;

    return { t, ...ids, gmAs, otherAs, aliceAs, sessionId, otherId, start, join, close, tokensIn, whole, files, stored };
}

describe('played sessions', () =>
{
    test('playing one leaves the prepared session as it was', async () =>
    {
        const { gmAs, sessionId, start, join, whole } = await prepared();
        const before = await whole(sessionId);
        const gameId = await start();

        await join(gameId);

        const game = await whole(gameId);
        const [goblin] = game.tokens.filter((token) => token.kind === 'npc');

        expect(game.session?.name).toBe('Night, 18 Dec 2026');
        expect(game.maps[0].scenario).toMatchObject({ name: 'Cave', weather: 'rain', background: before.maps[0].scenario.background });
        expect(game.maps[0].scenario.id).not.toBe(cave.id);
        expect(game.maps[0].scenario.notes?.[0]).toMatchObject({ title: 'Trap' });
        expect(goblin).toMatchObject({ hp: 7, scenarioId: game.maps[0].scenario.id });

        await gmAs.mutation(api.play.hit, { sessionId: gameId, tokenIds: [goblin._id], kind: 'attack', amount: 5 });
        await gmAs.mutation(api.play.move, { tokenId: goblin._id, x: 325, y: 125 });
        await gmAs.mutation(api.sessions.save, { sessionId: gameId, order: game.session!.order, changed: [{ ...game.maps[0].scenario, walls: [] }], held: [] });

        expect(await whole(sessionId)).toEqual(before);
        expect((await gmAs.query(api.sessions.list, {})).map(({ name, played }) => ({ name, played })).sort((a, b) => a.name.localeCompare(b.name))).toEqual([{ name: 'Night', played: false }, { name: 'Night, 18 Dec 2026', played: true }]);
    });

    test('closing and continuing keeps the players and everything they did', async () =>
    {
        const { t, gmAs, aliceAs, start, join, close, tokensIn } = await prepared();
        const gameId = await start();
        const aliceToken = await join(gameId);
        const status = () => aliceAs.query(api.play.status, { sessionId: gameId as string });

        if (!aliceToken)
            throw new Error('Alice could not join.');

        await t.run((ctx) => ctx.db.patch('tokens', aliceToken, { hp: 3, conditions: [{ id: 'prone' }] }));
        await aliceAs.mutation(api.play.move, { ...(await stepRight((id) => t.run((ctx) => ctx.db.get('tokens', id)), aliceToken)) });
        await aliceAs.mutation(api.loot.change, { sessionId: gameId, change: { kind: 'add', text: 'Sword', to: aliceToken } });
        await aliceAs.mutation(api.chat.send, { sessionId: gameId, text: 'Hello' });

        const kept = (tokens: Awaited<ReturnType<typeof tokensIn>>) => tokens.map(({ name, hp, x, y, conditions }) => ({ name, hp, x, y, conditions }));
        const before = kept(await tokensIn(gameId));

        expect(await close(gameId)).toBe('closed');
        expect(await status()).toMatchObject({ live: false, mine: null });
        expect(await aliceAs.query(api.play.tokens, { sessionId: gameId })).toBeNull();
        expect(await aliceAs.query(api.chat.list, { sessionId: gameId })).toEqual([]);
        await expect(join(gameId)).rejects.toThrow();

        await gmAs.mutation(api.play.resume, { sessionId: gameId, scenarioId: 'gone' });

        expect(await status()).toMatchObject({ live: true, mine: null });
        expect(await aliceAs.mutation(api.play.check, { sessionId: gameId, password })).toEqual([]);
        expect(await status()).toMatchObject({ live: true, mine: aliceToken });
        expect(kept(await tokensIn(gameId))).toEqual(before);
        expect((await aliceAs.query(api.loot.list, { sessionId: gameId }))?.things).toHaveLength(1);
        expect((await aliceAs.query(api.chat.list, { sessionId: gameId })).length).toBeGreaterThan(0);
        expect((await gmAs.query(api.play.status, { sessionId: gameId as string }))?.password).toBe(password);
    });

    test('a fresh start has no players, whoever played before', async () =>
    {
        const { start, join, close, tokensIn } = await prepared();
        const first = await start();

        await join(first);
        await close(first);

        const second = await start();

        expect(second).not.toBe(first);
        expect((await tokensIn(second)).map((token) => token.name)).toEqual(['Goblin']);
        expect((await tokensIn(first)).map((token) => token.name).sort()).toEqual(['Alice', 'Goblin']);
    });

    test('the demo map starts, closes, continues and lends its map like any session', async () =>
    {
        const { gmAs, join, close, tokensIn, whole, stored } = await prepared();

        await gmAs.mutation(api.sessions.example, {});

        const demo = (await gmAs.query(api.sessions.list, {})).find((session) => session.name.startsWith('Demo'));

        if (!demo)
            throw new Error('The demo map was not added.');

        const before = await whole(demo.id);
        const [scenarioId] = before.session!.order;
        const gameId = await gmAs.mutation(api.play.start, { sessionId: demo.id, password, scenarioId, date: '18 Dec 2026' });

        await join(gameId);
        expect(await close(gameId)).toBe('closed');
        await gmAs.mutation(api.play.resume, { sessionId: gameId, scenarioId });
        await gmAs.mutation(api.sessions.addMaps, { sessionId: gameId, picks: [{ sessionId: demo.id, scenarioIds: [scenarioId] }] });

        // An Ogre on the map and on the copy added, with its stat block, and Alice still there.
        const tokens = await tokensIn(gameId);

        expect(tokens.map((token) => token.name).sort()).toEqual(['Alice', 'Ogre', 'Ogre']);
        expect(tokens.filter((token) => token.name === 'Ogre').every((token) => token.presetId === before.tokens[0].presetId)).toBe(true);
        expect((await whole(gameId)).maps).toHaveLength(2);
        expect(await whole(demo.id)).toEqual(before);
        // Its picture lives with the site, so only the other session's is stored.
        expect(await stored()).toBe(100);
    });

    test('one nobody joined goes when the table closes, after asking if the GM changed it', async () =>
    {
        const { t, gmAs, start, join, close, tokensIn } = await prepared();
        const gone = (id: Id<'sessions'>) => t.run(async (ctx) => (await ctx.db.get('sessions', id)) === null);
        const untouched = await start();

        expect(await close(untouched)).toBe('deleted');
        expect(await gone(untouched)).toBe(true);
        // The editor still open on it hears nothing is left, rather than an error.
        expect(await gmAs.query(api.play.monsters, { sessionId: untouched })).toEqual([]);
        expect(await gmAs.query(api.play.tokens, { sessionId: untouched })).toBeNull();

        const changed = await start();

        await gmAs.mutation(api.play.hide, { tokenId: (await tokensIn(changed))[0]._id, hidden: true });
        expect(await close(changed)).toBe('changed');
        expect(await gone(changed)).toBe(false);
        expect(await close(changed, true)).toBe('deleted');
        expect(await gone(changed)).toBe(true);

        // Asking to throw one away never takes a game somebody did join.
        const played = await start();

        await join(played);
        expect(await close(played, true)).toBe('closed');
        expect(await gone(played)).toBe(false);
    });

    test('only its own GM starts, continues or closes one, and a prepared one is never continued', async () =>
    {
        const { otherAs, aliceAs, gmAs, sessionId, start } = await prepared();
        const gameId = await start();

        for (const as of [otherAs, aliceAs])
        {
            await expect(as.mutation(api.play.start, { sessionId, password, scenarioId: cave.id, date: '' })).rejects.toThrow();
            await expect(as.mutation(api.play.resume, { sessionId: gameId, scenarioId: cave.id })).rejects.toThrow();
            await expect(as.mutation(api.play.end, { sessionId: gameId, discard: true })).rejects.toThrow();
        }

        await expect(gmAs.mutation(api.play.resume, { sessionId, scenarioId: cave.id })).rejects.toThrow(/Start this session first/);
        await expect(gmAs.mutation(api.play.start, { sessionId: gameId, password, scenarioId: cave.id, date: '' })).rejects.toThrow(/already started/);
    });
});

describe('joining again after Continue', () =>
{
    /** The table closed and continued, with a new password when one is given. */
    async function continued(before?: (at: Awaited<ReturnType<typeof table>>) => Promise<unknown>, secret?: string)
    {
        const at = await table();
        const { gmAs, sessionId } = at;

        await before?.(at);
        await gmAs.mutation(api.play.end, { sessionId, discard: false });
        await gmAs.mutation(api.play.resume, { sessionId, scenarioId: cave.id, password: secret });

        return at;
    }

    const names = (tokens: { name: string }[] | null) => (tokens ?? []).map((token) => token.name).sort();

    test('a phone left open reaches nothing until the password is given again', async () =>
    {
        const { t, alice, aliceAs, gmAs, goblin, aliceToken, sessionId, tokenAt } = await continued(async ({ aliceAs, sessionId }) =>
        {
            await aliceAs.mutation(api.chat.send, { sessionId, text: 'Hello' });
            await aliceAs.mutation(api.summons.add, { sessionId, name: 'Owl', size: 'tiny', maxHp: 1, ac: 11 });
        });
        const at = { sessionId };
        const point = { x: 125, y: 125 };
        const owl = (await t.run((ctx) => ctx.db.query('tokens').collect())).find((token) => token.name === 'Owl')!._id;

        expect(await aliceAs.query(api.play.status, { sessionId: sessionId as string })).toMatchObject({ live: true, mine: null, characterId: null, playerCheck: null });

        for (const query of [api.play.tokens, api.play.scenario, api.play.fog, api.passing.ping, api.passing.spell, api.play.lastHit, api.loot.list])
            expect(await aliceAs.query(query, at)).toBeNull();

        for (const query of [api.play.decals, api.passing.drafts, api.passing.marks, api.passing.drawings, api.chat.list, api.chat.people, api.dice.list, api.summons.mine])
            expect(await aliceAs.query(query, at)).toEqual([]);

        const before = await tokenAt(aliceToken);
        const refused = [
            async () => aliceAs.mutation(api.play.move, await stepRight(tokenAt, aliceToken)),
            async () => aliceAs.mutation(api.play.move, await stepRight(tokenAt, owl)),
            () => aliceAs.mutation(api.play.setStats, { tokenId: aliceToken, hp: 1, maxHp: 1, tempHp: 0, ac: 1, perception: 1 }),
            () => aliceAs.mutation(api.play.setConditions, { tokenId: aliceToken, conditions: [] }),
            () => aliceAs.mutation(api.play.setAura, { tokenId: aliceToken, feet: 10 }),
            () => aliceAs.mutation(api.play.setSize, { tokenId: aliceToken, size: 'large' }),
            () => aliceAs.mutation(api.play.setLook, { ...at, name: 'Eve', color: '#000000', size: 'medium' }),
            () => aliceAs.mutation(api.play.hit, { ...at, tokenIds: [goblin], kind: 'heal', amount: 5 }),
            () => aliceAs.mutation(api.passing.cast, { ...at, kind: 'area', from: point, to: point, element: 'fire' }),
            () => aliceAs.mutation(api.passing.sendPing, { ...at, ...point }),
            () => aliceAs.mutation(api.play.rest, at),
            () => aliceAs.mutation(api.passing.drawLine, { ...at, key: 'line', points: [point], pen: { width: 4 } }),
            () => aliceAs.mutation(api.play.rollInitiative, { ...at, roll: 10 }),
            () => aliceAs.mutation(api.play.rollCheck, { ...at, roll: 10 }),
            () => aliceAs.mutation(api.dice.roll, { ...at, sides: 20, count: 1, modifier: 0 }),
            () => aliceAs.mutation(api.chat.send, { ...at, text: 'Hello' }),
            () => aliceAs.mutation(api.loot.change, { ...at, change: { kind: 'add', text: 'Sword' } }),
            () => aliceAs.mutation(api.summons.add, { ...at, name: 'Cat', size: 'tiny', maxHp: 1, ac: 11 }),
            () => aliceAs.mutation(api.summons.setOn, { tokenId: owl, on: true }),
            () => aliceAs.mutation(api.summons.resummon, { tokenId: owl }),
            () => aliceAs.mutation(api.summons.edit, { tokenId: owl, name: 'Cat', size: 'tiny', maxHp: 1, ac: 11 }),
            () => aliceAs.mutation(api.summons.remove, { tokenId: owl }),
        ];

        for (const attempt of refused)
            await expect(attempt()).rejects.toThrow();

        // These say nothing, and do nothing.
        await aliceAs.mutation(api.passing.mark, { ...at, mark: { kind: 'line', from: point, to: point } });
        await aliceAs.mutation(api.play.endTurn, at);
        await aliceAs.mutation(api.play.leave, at);

        expect(await gmAs.query(api.passing.marks, at)).toEqual([]);
        expect(await t.mutation(internal.chat.allowPicture, { ...at, userId: alice })).toBe('not joined');
        expect(await tokenAt(aliceToken)).toEqual(before);
    });

    test('who is away is off every screen, sees nothing and takes nothing from the GM', async () =>
    {
        const { bobAs, gmAs, aliceToken, bobToken, goblin, sessionId, tokenAt } = await continued(async ({ t, aliceAs, aliceToken, sessionId }) =>
        {
            await aliceAs.mutation(api.summons.add, { sessionId, name: 'Owl', size: 'tiny', maxHp: 1, ac: 11 });
            await t.run((ctx) => ctx.db.patch('tokens', aliceToken, { hp: 5 }));
        });

        expect(names(await gmAs.query(api.play.tokens, { sessionId }))).toEqual(['Goblin', 'Imp', 'Ogre']);
        expect(await tokenAt(goblin)).toMatchObject({ inSight: false });

        await bobAs.mutation(api.play.check, { sessionId, password });

        expect(names(await bobAs.query(api.play.tokens, { sessionId }))).toEqual(['Bob', 'Goblin']);
        expect(await bobAs.query(api.chat.people, { sessionId })).toEqual([]);
        await expect(bobAs.mutation(api.chat.send, { sessionId, text: 'Psst', to: aliceToken })).rejects.toThrow(/has left/);
        await expect(gmAs.mutation(api.loot.change, { sessionId, change: { kind: 'add', text: 'Sword', to: aliceToken } })).rejects.toThrow(/has left/);
        await expect(gmAs.mutation(api.play.move, { tokenId: aliceToken, x: 425, y: 125 })).rejects.toThrow(/gone/);

        await gmAs.mutation(api.play.rest, { sessionId });
        await gmAs.mutation(api.play.hit, { sessionId, tokenIds: [aliceToken, bobToken], kind: 'attack', amount: 3 });

        expect(await tokenAt(aliceToken)).toMatchObject({ hp: 5 });
        expect(await tokenAt(bobToken)).toMatchObject({ hp: 17 });
    });

    test('the password brings back their own token and companions as they were, however they join', async () =>
    {
        const { t, aliceAs, bobAs, aliceToken, bobToken, sessionId } = await continued(async ({ t, gmAs, aliceAs, aliceToken, sessionId }) =>
        {
            await aliceAs.mutation(api.summons.add, { sessionId, name: 'Owl', size: 'tiny', maxHp: 1, ac: 11 });
            const cat = await aliceAs.mutation(api.summons.add, { sessionId, name: 'Cat', size: 'tiny', maxHp: 1, ac: 11 });

            await aliceAs.mutation(api.summons.setOn, { tokenId: cat, on: false });
            await gmAs.mutation(api.play.move, { tokenId: aliceToken, x: 225, y: 325 });
            await t.run((ctx) => ctx.db.patch('tokens', aliceToken, { hp: 3, conditions: [{ id: 'prone' }] }));
        });
        const rows = async () => (await t.run((ctx) => ctx.db.query('tokens').collect())).filter((token) => token.kind === 'player').map(({ away, stood, ...rest }) => ({ ...rest, away: away === true, stood: stood?.length && undefined }));
        const before = await rows();
        // An open join form sends a whole character, which must not make a second or heal the first.
        const form = { sessionId, password, name: 'Eve', color: '#000000', maxHp: 99, ac: 10, perception: 10, size: 'large' as const };

        expect(before.every((token) => token.away)).toBe(true);
        expect(await aliceAs.mutation(api.play.join, form)).toBe(aliceToken);
        expect(await bobAs.mutation(api.play.check, { sessionId, password })).toEqual([]);
        expect(await rows()).toEqual(before.map((token) => ({ ...token, away: false })));
        expect(names(await aliceAs.query(api.play.tokens, { sessionId }))).toEqual(['Alice', 'Bob', 'Goblin', 'Owl']);
        expect(names(await aliceAs.query(api.summons.mine, { sessionId }))).toEqual(['Cat', 'Owl']);

        // A reload the same evening asks nothing again.
        expect(await bobAs.query(api.play.status, { sessionId: sessionId as string })).toMatchObject({ mine: bobToken });
    });

    test('a second Continue sends nobody off', async () =>
    {
        const { gmAs, aliceAs, aliceToken, sessionId } = await table();

        await gmAs.mutation(api.play.resume, { sessionId, scenarioId: cave.id, password: 'sun' });

        expect(await aliceAs.query(api.play.status, { sessionId: sessionId as string })).toMatchObject({ mine: aliceToken });
        expect(await gmAs.query(api.play.status, { sessionId: sessionId as string })).toMatchObject({ password });
    });

    test('a new password shuts out the old one, also on a form already open, and wrong ones count', async () =>
    {
        const { gmAs, aliceAs, strangerAs, aliceToken, sessionId } = await continued(undefined, ' sun ');
        const form = { sessionId, name: 'Eve', color: '#000000', maxHp: 9, ac: 10, perception: 10, size: 'medium' as const };

        expect(await gmAs.query(api.play.status, { sessionId: sessionId as string })).toMatchObject({ password: 'sun' });
        expect(await strangerAs.mutation(api.play.join, { ...form, password })).toBeNull();
        expect(await strangerAs.mutation(api.play.rejoin, { sessionId, password, tokenId: aliceToken })).toBeNull();
        expect(await aliceAs.mutation(api.play.join, { ...form, password })).toBeNull();

        for (let miss = 3; miss < 10; miss++)
            expect(await aliceAs.mutation(api.play.check, { sessionId, password })).toBeNull();

        await expect(aliceAs.mutation(api.play.check, { sessionId, password: 'sun' })).rejects.toThrow(/Too many wrong passwords/);
        expect(await aliceAs.query(api.play.tokens, { sessionId })).toBeNull();
    });

    test('an empty new password leaves the table closed', async () =>
    {
        const { gmAs, sessionId } = await table();

        await gmAs.mutation(api.play.end, { sessionId, discard: false });
        await expect(gmAs.mutation(api.play.resume, { sessionId, scenarioId: cave.id, password: ' ' })).rejects.toThrow(/Pick a password/);
        expect(await gmAs.query(api.play.status, { sessionId: sessionId as string })).toMatchObject({ live: false, password });
    });

    test('a phone that forgot its player takes the character back, and nobody holds two', async () =>
    {
        const { t, strangerAs, aliceAs, bobAs, aliceToken, bobToken, sessionId } = await continued();

        // Bob is away himself, so he gets his own and never Alice's beside it.
        await expect(bobAs.mutation(api.play.rejoin, { sessionId, password, tokenId: aliceToken })).rejects.toThrow(/at the table already/);

        expect((await strangerAs.mutation(api.play.check, { sessionId, password }))?.map((player) => player.id).sort()).toEqual([aliceToken, bobToken].sort());
        expect(await strangerAs.mutation(api.play.rejoin, { sessionId, password, tokenId: aliceToken })).toBe(aliceToken);
        expect(await strangerAs.query(api.play.status, { sessionId: sessionId as string })).toMatchObject({ mine: aliceToken });
        expect(await aliceAs.query(api.play.tokens, { sessionId })).toBeNull();
        expect((await t.run((ctx) => ctx.db.query('tokens').collect())).filter((token) => token.kind === 'player')).toHaveLength(2);
    });

    test('a player signed in with Discord gets their own back, and nobody else can take it', async () =>
    {
        const at = await table();
        const { t, gmAs, strangerAs, sessionId } = at;
        const carol = await t.run((ctx) => ctx.db.insert('users', { name: 'Carol' }));
        const carolAs = t.withIdentity({ subject: `${carol}|test` });
        const token = await carolAs.mutation(api.play.join, { sessionId, password, name: 'Vex', color: '#3366ff', maxHp: 20, ac: 14, perception: 12, size: 'medium' });

        if (!token)
            throw new Error('Carol could not join.');

        await carolAs.mutation(api.summons.add, { sessionId, name: 'Owl', size: 'tiny', maxHp: 1, ac: 11 });
        await gmAs.mutation(api.play.end, { sessionId, discard: false });
        await gmAs.mutation(api.play.resume, { sessionId, scenarioId: cave.id });

        expect((await strangerAs.mutation(api.play.check, { sessionId, password }))?.map((player) => player.name).sort()).toEqual(['Alice', 'Bob']);
        await expect(strangerAs.mutation(api.play.rejoin, { sessionId, password, tokenId: token })).rejects.toThrow(/Discord/);

        await carolAs.mutation(api.play.check, { sessionId, password });

        expect(await carolAs.query(api.play.status, { sessionId: sessionId as string })).toMatchObject({ mine: token });
        expect(names(await carolAs.query(api.summons.mine, { sessionId }))).toEqual(['Owl']);
        expect(await carolAs.query(api.characters.mine, {})).toHaveLength(1);
    });

    test('a fight goes on without them and keeps their turn and place', async () =>
    {
        const { gmAs, aliceAs, bobAs, aliceToken, bobToken, goblin, sessionId } = await continued(({ gmAs, aliceToken, bobToken, goblin, sessionId }) =>
            gmAs.mutation(api.play.setInitiative, { sessionId, initiative: { begun: true, round: 1, order: [{ tokenId: bobToken, roll: 9 }, { tokenId: aliceToken, roll: 15 }, { tokenId: goblin, roll: 3 }], turn: aliceToken } }));
        const fight = async () => (await gmAs.query(api.play.status, { sessionId: sessionId as string }))!.initiative!;
        const pass = async () =>
        {
            const here = new Set((await gmAs.query(api.play.tokens, { sessionId }))!.map((token) => token.id));

            await gmAs.mutation(api.play.setInitiative, { sessionId, initiative: nextTurn(await fight(), (id) => here.has(id)) });
        };

        await bobAs.mutation(api.play.check, { sessionId, password });

        // Alice's turn is still on, so nobody hears a name that is not there, and the GM passes it on.
        expect((await bobAs.query(api.play.status, { sessionId: sessionId as string }))?.fight?.turn).toBeNull();
        await pass();
        expect((await fight()).turn).toBe(goblin);
        await pass();
        expect(await fight()).toMatchObject({ round: 2, turn: bobToken });

        // Bob's own End turn goes past her too.
        await bobAs.mutation(api.play.endTurn, { sessionId });
        expect((await fight()).turn).toBe(goblin);

        await aliceAs.mutation(api.play.check, { sessionId, password });
        expect((await fight()).order).toEqual([{ tokenId: bobToken, roll: 9 }, { tokenId: aliceToken, roll: 15 }, { tokenId: goblin, roll: 3 }]);

        await pass();
        await bobAs.mutation(api.play.endTurn, { sessionId });
        expect((await fight()).turn).toBe(aliceToken);
    });

    test('back after the table went to another map or their spot was taken, they stand in free room', async () =>
    {
        const { gmAs, aliceAs, bobAs, aliceToken, bobToken, goblin, sessionId, tokenAt } = await continued();
        const spot = (await tokenAt(aliceToken))!;

        await gmAs.mutation(api.play.move, { tokenId: goblin, x: spot.x, y: spot.y });
        await aliceAs.mutation(api.play.check, { sessionId, password });

        const back = (await tokenAt(aliceToken))!;

        expect(Math.hypot(back.x - spot.x, back.y - spot.y)).toBeGreaterThan(0);
        expect(Math.hypot(back.x - spot.x, back.y - spot.y)).toBeLessThan(75);

        await gmAs.mutation(api.sessions.save, { sessionId, order: [cave.id, 'attic'], changed: [{ ...cave, id: 'attic', name: 'Attic', spawn: { x: 275, y: 275 } }], held: [] });
        await gmAs.mutation(api.play.open, { sessionId, scenarioId: 'attic' });

        expect(await tokenAt(bobToken)).toMatchObject({ scenarioId: cave.id });
        await bobAs.mutation(api.play.check, { sessionId, password });
        expect(await tokenAt(bobToken)).toMatchObject({ scenarioId: 'attic' });
        expect(names(await bobAs.query(api.play.tokens, { sessionId }))).toEqual(['Alice', 'Bob']);
    });

    test('another group fits beside players who are away, never past a full table', async () =>
    {
        const { t, aliceAs, sessionId } = await continued();
        const join = async (name: string) =>
        {
            const userId = await t.run((ctx) => ctx.db.insert('users', { isAnonymous: true }));

            return t.withIdentity({ subject: `${userId}|test` }).mutation(api.play.join, { sessionId, password, name, color: '#3366ff', maxHp: 20, ac: 14, perception: 12, size: 'medium' });
        };

        for (let seat = 0; seat < maxPlayers; seat++)
            expect(await join(`Player ${seat}`)).not.toBeNull();

        await expect(join('One more')).rejects.toThrow(/full/);
        await expect(aliceAs.mutation(api.play.check, { sessionId, password })).rejects.toThrow(/full/);
    });
});

describe('shared map pictures', () =>
{
    test('stay until the last session using them goes, and count once', async () =>
    {
        const { gmAs, sessionId, start, join, files, stored } = await prepared();
        const extra = await gmAs.mutation(api.sessions.create, { name: 'Extra' });

        expect(await stored()).toBe(100);

        const gameId = await start();

        await join(gameId);
        await gmAs.mutation(api.sessions.addMaps, { sessionId: extra, picks: [{ sessionId, scenarioIds: [cave.id] }] });
        expect(await stored()).toBe(100);

        await gmAs.mutation(api.sessions.remove, { sessionId });
        expect([await files(), await stored()]).toEqual([1, 100]);

        // A map deleted in the editor lets go of it the same way, and the game still shows it.
        vi.useFakeTimers({ now: Date.now() + 60 * 60 * 1000, toFake: ['Date'] });
        await gmAs.mutation(api.sessions.save, { sessionId: extra, order: [], changed: [], held: [] });
        vi.useRealTimers();
        await gmAs.mutation(api.sessions.release, { sessionId: extra });
        expect([await files(), await stored()]).toEqual([1, 100]);

        await gmAs.mutation(api.sessions.remove, { sessionId: gameId });
        expect([await files(), await stored()]).toEqual([0, 0]);
    });
});

describe('Add maps', () =>
{
    test('copies a played map into a live game without its players or what they left', async () =>
    {
        const { t, gmAs, aliceAs, start, join, close, tokensIn, whole } = await prepared();
        const from = await start();
        const aliceToken = await join(from);
        const [goblin] = (await tokensIn(from)).filter((token) => token.kind === 'npc');
        const [scenarioId] = (await whole(from)).session!.order;

        await t.run(async (ctx) =>
        {
            await ctx.db.patch('tokens', goblin._id, { hp: 1, conditions: [{ id: 'prone' }] });
            await ctx.db.insert('decals', { sessionId: from, scenarioId, x: 1, y: 1, size: 'medium', seen: true });
        });
        await aliceAs.mutation(api.loot.change, { sessionId: from, change: { kind: 'add', text: 'Sword', to: aliceToken! } });
        await close(from);

        const before = await whole(from);
        const to = await start();
        const [added] = await gmAs.mutation(api.sessions.addMaps, { sessionId: to, picks: [{ sessionId: from, scenarioIds: [scenarioId] }] });
        const tokens = await tokensIn(to);
        const copied = tokens.filter((token) => token.scenarioId === added.id);

        expect((await whole(to)).session?.order).toHaveLength(2);
        expect(added.id).not.toBe(scenarioId);
        expect(added).toMatchObject({ name: 'Cave', weather: 'rain' });
        expect(added.notes).toHaveLength(1);
        expect(tokens.every((token) => token.kind === 'npc')).toBe(true);
        expect(copied).toHaveLength(1);
        expect(copied[0]).toMatchObject({ name: 'Goblin', hp: 10 });
        expect(copied[0].conditions ?? []).toEqual([]);
        expect((await gmAs.query(api.loot.list, { sessionId: to }))?.things).toEqual([]);
        expect(await t.run(async (ctx) => (await ctx.db.query('decals').collect()).filter((decal) => decal.sessionId === to))).toEqual([]);
        expect(await whole(from)).toEqual(before);
    });

    test('another GM copies neither from nor into a session that is not theirs', async () =>
    {
        const { gmAs, otherAs, aliceAs, sessionId, otherId, whole } = await prepared();
        const before = [await whole(sessionId), await whole(otherId)];
        const pick = (from: Id<'sessions'>) => [{ sessionId: from, scenarioIds: [cave.id] }];

        await expect(otherAs.mutation(api.sessions.addMaps, { sessionId: otherId, picks: pick(sessionId) })).rejects.toThrow(/does not exist/);
        await expect(otherAs.mutation(api.sessions.addMaps, { sessionId, picks: pick(otherId) })).rejects.toThrow(/does not exist/);
        await expect(aliceAs.mutation(api.sessions.addMaps, { sessionId, picks: pick(sessionId) })).rejects.toThrow(/Only hosts/);
        await expect(otherAs.query(api.sessions.maps, { sessionId })).rejects.toThrow(/does not exist/);
        // Half the picks their own is none of it copied.
        await expect(gmAs.mutation(api.sessions.addMaps, { sessionId, picks: [...pick(sessionId), ...pick(otherId)] })).rejects.toThrow(/does not exist/);

        expect([await whole(sessionId), await whole(otherId)]).toEqual(before);
    });
});

describe('the test sign-in', () =>
{
    test.each([undefined, 'https://some-name-123.convex.site', 'https://127.0.0.1:3211.example.com', 'http://127.0.0.1:3211.example.com'])('is refused on a backend at %s', async (address) =>
    {
        vi.stubEnv('CONVEX_SITE_URL', address);

        await expect(convexTest(schema, modules).mutation(internal.auth.testUser, {})).rejects.toThrow('Only the local test backend');

        vi.unstubAllEnvs();
    });

    test('is one and the same user on the local one', async () =>
    {
        vi.stubEnv('CONVEX_SITE_URL', 'http://127.0.0.1:3211');
        const t = convexTest(schema, modules);

        expect(await t.mutation(internal.auth.testUser, {})).toBe(await t.mutation(internal.auth.testUser, {}));

        vi.unstubAllEnvs();
    });
});
