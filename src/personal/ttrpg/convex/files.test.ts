/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { describe, expect, test, vi } from 'vitest';

import type { Scenario } from '../types';

import { formatVersion, pack, unpack } from '../services/sessionFile';

import { api, internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import { sessionFileValidator, type SessionFile } from './files';
import schema from './schema';

/*
 * A session saved as a .tavrn file and put back, see files.ts. services/sessionFiles holds one file
 * of every version there has been, each with every field its version knew, and all of them must
 * open for good.
 */

const modules = import.meta.glob('./**/*.ts');
const keptFiles = import.meta.glob<string>('../services/sessionFiles/*.tavrn', { query: '?url&inline', import: 'default', eager: true });

const picture = (content: string, type = 'image/webp') => new Blob([content], { type });

/** Every field a map can have. */
const cave = (background: string, prop: string, music: string): Scenario => ({
    id: 'cave',
    name: 'Cave',
    width: 1000,
    height: 500,
    background,
    outside: '#101010',
    grid: { type: 'square', hexOrientation: 'pointy', size: 50, offsetX: 3, offsetY: 4, feetPerCell: 5, diagonals: 'alternate', color: '#000000', opacity: 0.2, visible: true },
    props: [{ id: 'rock', src: prop, x: 50, y: 60, width: 50, height: 40, rotation: 15, movable: true, hidden: true }],
    walls: [
        { id: 'wall', x1: 500, y1: 0, x2: 500, y2: 200, blocksSight: true, blocksMove: true, ring: 'pillar' },
        { id: 'door', x1: 500, y1: 200, x2: 500, y2: 250, blocksSight: true, blocksMove: true, door: { open: false, window: true, locked: true, hidden: true, dark: true } },
    ],
    fogOff: true,
    mists: [{ id: 'mist', points: [{ x: 0, y: 0 }, { x: 90, y: 0 }, { x: 0, y: 90 }], color: '#aabbcc', density: 0.5 }],
    weather: 'rain',
    weatherIntensity: 0.5,
    sky: 0.5,
    notes: [{ id: 'trap', x: 300, y: 300, title: 'Trap', text: 'The floor gives way.' }],
    music,
    musicVolume: 0.4,
    musicMuted: true,
    spawn: { x: 125, y: 125 },
    noSpawn: true,
});

const cutOut = { out: 0.2, width: 1, height: 0.5, below: 0.1, aside: 0.1 };

/** A prepared session with everything on it, its GM, a second GM, and someone who may not host. */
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
        const store = async (content: string) => await ctx.storage.store(picture(content));
        // The snowman takes bytes past what plain text does.
        const [map, prop, ogre, goblin] = [await store('map ☃'), await store('prop'), await store('ogre'), await store('goblin')];
        const sessionId = await ctx.db.insert('sessions', {
            ownerId: gm,
            name: 'Night',
            order: ['cave', 'empty'],
            updatedAt: 0,
            fogLook: { fade: 300, softness: 0.4, memory: 0.5, haze: 0.6, smoke: 0.7 },
            blood: { ground: true, wounds: false },
            secretSaves: true,
            sharedHealth: true,
            doorIcons: false,
            system: 'pf2e',
            upNext: true,
            gmColor: '#123456',
            privateWhispers: true,
        });
        const music = await ctx.db.insert('music', { ownerId: gm, name: 'Rain', videoId: 'dQw4w9WgXcQ' });
        const presetId = await ctx.db.insert('presets', { ownerId: gm, name: 'Ogre', markdown: '# Ogre', downs: true, color: '#aa0000', avatar: ogre, avatarId: ogre, cutOut });
        const monster = { sessionId, scenarioId: 'cave', kind: 'npc' as const, color: '#aa0000', size: 'large' as const, speed: 40, x: 775, y: 125 };

        await ctx.db.insert('mapPictures', { sessionId, storageId: map });
        await ctx.db.insert('pictures', { ownerId: gm, storageId: prop, name: 'Rock', width: 20, height: 10, bytes: 4, hash: 'rock' });
        await ctx.db.insert('scenarios', { sessionId, scenario: cave(map, prop, music) });
        await ctx.db.insert('scenarios', { sessionId, scenario: { ...cave(map, prop, music), id: 'empty', name: 'Empty', background: null, props: [], music: undefined, notes: undefined } });
        await ctx.db.insert('tokens', { ...monster, name: 'Ogre', presetId, avatar: ogre, cutOut, hidden: true, tray: true, hp: 7, maxHp: 10, tempHp: 2, ac: 12, perception: 11, initiative: 3, elevation: 10, aura: 15, downs: true, conditions: [{ id: 'frightened', value: 2 }] });
        // From before presets, with a picture of its own and no numbers.
        await ctx.db.insert('tokens', { ...monster, name: 'Goblin', avatar: goblin, avatarId: goblin, cutOut });
        await ctx.db.insert('usage', { bytes: 100 });

        return { gm, other: await host('Other GM'), alice: await ctx.db.insert('users', { isAnonymous: true }), sessionId };
    });
    const as = (userId: Id<'users'>) => t.withIdentity({ subject: `${userId}|test` });
    const [gmAs, otherAs, aliceAs] = [as(ids.gm), as(ids.other), as(ids.alice)];

    const download = async () =>
    {
        const { session, pictures } = await gmAs.query(api.files.read, { sessionId: ids.sessionId });
        const contents = await t.run((ctx) => Promise.all(pictures.map(async (id) => (await (await ctx.storage.get(id as Id<'_storage'>))?.text()) ?? '')));

        return { file: session, pictures: contents.map((content) => picture(content)) };
    };

    const send = (pictures: Blob[]) => t.run((ctx) => Promise.all(pictures.map((blob) => ctx.storage.store(blob))));
    /** What restoreSession in services/backend.ts does. */
    const restore = async (file: SessionFile, pictures: Blob[], who = gmAs) =>
    {
        await who.mutation(api.files.begin, { file, pictures: pictures.length, bytes: 0 });

        return await who.mutation(api.files.restore, { file, pictures: await send(pictures) });
    };

    /** Everything stored of a session but its ids, with what each one names in its place. */
    const whole = (sessionId: Id<'sessions'>) => t.run(async (ctx) =>
    {
        const text = async (id: string | null | undefined) => (id ? await (await ctx.storage.get(id as Id<'_storage'>))?.text() : id);
        const bare = (doc: object | null, ...keys: string[]) => Object.fromEntries(Object.entries(doc ?? {}).filter(([key]) => !['_id', '_creationTime', ...keys].includes(key)));
        const session = await ctx.db.get('sessions', sessionId);
        const maps = [];

        for (const id of session?.order ?? [])
        {
            const doc = await ctx.db.query('scenarios').withIndex('by_sessionId_and_scenario_id', (q) => q.eq('sessionId', sessionId).eq('scenario.id', id)).unique();
            const tokens = await ctx.db.query('tokens').withIndex('by_sessionId_and_scenarioId', (q) => q.eq('sessionId', sessionId).eq('scenarioId', id)).collect();
            const scenario = doc?.scenario;

            maps.push({
                ...bare(scenario ?? null, 'id'),
                background: await text(scenario?.background),
                props: await Promise.all((scenario?.props ?? []).map(async (prop) => ({ ...prop, src: await text(prop.src) }))),
                notes: scenario?.notes?.map((note) => bare(note, 'id')),
                music: scenario?.music && (await ctx.db.get('music', scenario.music as Id<'music'>))?.videoId,
                tokens: await Promise.all(tokens.map(async (token) =>
                {
                    const preset = token.presetId ? await ctx.db.get('presets', token.presetId) : null;

                    return { ...bare(token, 'sessionId', 'scenarioId'), avatar: await text(token.avatar), avatarId: await text(token.avatarId), presetId: preset && { ...bare(preset, 'ownerId'), avatar: await text(preset.avatar), avatarId: await text(preset.avatarId) } };
                })),
            });
        }

        return { session: bare(session, 'ownerId', 'order', 'updatedAt'), maps };
    });
    /** How much of everything there is, to see that a refused file left nothing. */
    const counts = () => t.run(async (ctx) =>
    {
        const tables = ['sessions', 'scenarios', 'tokens', 'pictures', 'mapPictures', 'presets', 'music'] as const;

        return await Promise.all(tables.map(async (table) => (await ctx.db.query(table).collect()).length));
    });
    const files = () => t.run(async (ctx) => (await ctx.db.system.query('_storage').collect()).length);

    return { t, ...ids, gmAs, otherAs, aliceAs, download, send, restore, whole, counts, files };
}

/** The fields of a validator that no value has, by their path. */
function missing(validator: { kind: string }, values: unknown[], path = ''): string[]
{
    const given = values.filter((value) => value !== undefined && value !== null);

    if (given.length === 0)
        return [path];

    if (validator.kind === 'object')
        return Object.entries((validator as unknown as { fields: Record<string, { kind: string }> }).fields).flatMap(([key, field]) => missing(field, given.map((value) => (value as Record<string, unknown>)[key]), `${path}.${key}`));

    if (validator.kind === 'array')
        return missing((validator as unknown as { element: { kind: string } }).element, given.flat(), `${path}[]`);

    return [];
}

const keptFile = async (address: string) => await unpack(await (await fetch(address)).blob());

describe('a session file', () =>
{
    test('puts a deleted session back as it was, for its own GM and for another', async () =>
    {
        const { gmAs, otherAs, sessionId, download, restore, whole, counts, files } = await prepared();
        const [before, had, stored] = [await whole(sessionId), await counts(), await files()];
        const sent = await download();
        const { session, pictures } = await unpack(await pack(sent.file, sent.pictures));

        await gmAs.mutation(api.sessions.remove, { sessionId });
        const again = await restore(session, pictures);

        expect(await whole(again)).toEqual(before);
        // The props, presets and music still in the library are used again, not doubled.
        expect(await counts()).toEqual(had);
        expect(await files()).toBe(stored);

        expect(await whole(await restore(session, pictures, otherAs))).toEqual(before);
    });

    test('is only for a GM, and only of their own prepared session', async () =>
    {
        const { t, gmAs, otherAs, aliceAs, sessionId, download } = await prepared();
        const { file } = await download();

        await expect(otherAs.query(api.files.read, { sessionId })).rejects.toThrow();
        await expect(aliceAs.mutation(api.files.begin, { file, pictures: 0, bytes: 0 })).rejects.toThrow();
        await expect(aliceAs.mutation(api.files.restore, { file, pictures: [] })).rejects.toThrow();
        await t.run((ctx) => ctx.db.patch('sessions', sessionId, { played: true }));
        await expect(gmAs.query(api.files.read, { sessionId })).rejects.toThrow('Only a prepared session');
    });

    test('says nothing about a person', async () =>
    {
        const { t, gm, alice, sessionId, download } = await prepared();

        await t.run(async (ctx) =>
        {
            await ctx.db.insert('tokens', { sessionId, scenarioId: 'cave', kind: 'player', userId: alice, name: 'Alice', color: '#3366ff', size: 'medium', speed: 30, x: 0, y: 0 });
            await ctx.db.patch('sessions', sessionId, { password: 'moon', kicked: [alice] });
        });

        const text = JSON.stringify((await download()).file);

        for (const secret of [gm, alice, 'Alice', 'moon', sessionId])
            expect(text).not.toContain(secret);

    });

    test('is refused whole when anything in it is off', async () =>
    {
        const { t, gmAs, download, send, counts, restore } = await prepared();
        const { file, pictures } = await download();
        const [map] = file.maps;
        const [monster] = map.monsters;
        const had = await counts();
        const withMap = (change: object) => ({ ...file, maps: [{ ...map, scenario: { ...map.scenario, ...change } }] });
        const withMonster = (change: object) => ({ ...file, maps: [{ ...map, monsters: [{ ...monster, ...change }] }] });
        const bad: SessionFile[] = [
            withMap({ width: Infinity }),
            withMap({ height: 0 }),
            withMap({ grid: { ...map.scenario.grid, size: 0 } }),
            withMap({ outside: 'url(https://example.com)' }),
            withMap({ background: 99 }),
            withMap({ music: 99 }),
            withMap({ props: [{ ...map.scenario.props[0], prop: -1 }] }),
            withMap({ mists: [{ id: 'mist', points: [{ x: NaN, y: 0 }], color: '#aabbcc', density: 1 }] }),
            withMonster({ preset: 99 }),
            withMonster({ picture: 0.5 }),
            withMonster({ color: 'red' }),
            { ...file, settings: { gmColor: 'red' } },
            { ...file, tracks: [{ name: 'Rain', videoId: 'https://example.com' }] },
            { ...file, presets: [{ ...file.presets[0], markdown: 'a'.repeat(30_000) }] },
            { ...file, maps: Array.from({ length: 101 }, () => map) },
            { ...file, maps: [{ ...map, monsters: Array.from({ length: 151 }, () => monster) }] },
            { ...file, owner: 'me' } as SessionFile,
        ];

        for (const wrong of bad)
            await expect(send(pictures).then((ids) => gmAs.mutation(api.files.restore, { file: wrong, pictures: ids }))).rejects.toThrow();

        // Not a picture, a token's picture too big for one, and one that is something else's.
        await expect(send(pictures.map(() => picture('<svg/>', 'image/svg+xml'))).then((ids) => gmAs.mutation(api.files.restore, { file, pictures: ids }))).rejects.toThrow('damaged or too big');
        await expect(send(pictures.map((_, index) => picture(`${index}`.repeat(600 * 1024)))).then((ids) => gmAs.mutation(api.files.restore, { file, pictures: ids }))).rejects.toThrow('damaged or too big');
        const { pictures: taken } = await gmAs.query(api.files.read, { sessionId: (await t.run((ctx) => ctx.db.query('sessions').first()))?._id as Id<'sessions'> });

        await expect(gmAs.mutation(api.files.restore, { file, pictures: taken as Id<'_storage'>[] })).rejects.toThrow();
        expect(await counts()).toEqual(had);

        await t.run(async (ctx) => await ctx.db.patch('usage', (await ctx.db.query('usage').first())?._id as Id<'usage'>, { bytes: 1024 ** 3 }));
        await expect(restore(file, pictures)).rejects.toThrow('Not enough storage');
        expect(await counts()).toEqual(had);
    });

    test('leaves no loose pictures behind, however many were sent', async () =>
    {
        const { t, files, send } = await prepared();
        const had = await files();

        await send(Array.from({ length: 150 }, (_, index) => picture(`${index}`)));
        vi.useFakeTimers({ now: Date.now() + 60 * 60 * 1000 });
        await t.mutation(internal.pictures.sweep, { since: 0 });
        await t.finishAllScheduledFunctions(vi.runAllTimers);
        vi.useRealTimers();

        expect(await files()).toBe(had);
    });

    test('that is broken, foreign or from a newer app says so', async () =>
    {
        const zipped = (contents: string) => new Response(new Blob([contents]).stream().pipeThrough(new CompressionStream('gzip'))).blob();
        const damaged = 'damaged, or not from Tavrn';

        await expect(unpack(new Blob(['hello']))).rejects.toThrow(damaged);
        await expect(unpack(new Blob([]))).rejects.toThrow(damaged);
        await expect(zipped('null').then(unpack)).rejects.toThrow(damaged);
        await expect(zipped('{"version":1}').then(unpack)).rejects.toThrow(damaged);
        await expect(zipped('{"app":"tavrn","version":"1"}').then(unpack)).rejects.toThrow(damaged);
        await expect(zipped('{"app":"tavrn","version":1,"session":{},"pictures":[{"data":"?"}]}').then(unpack)).rejects.toThrow(damaged);
        await expect(zipped(`{"app":"tavrn","version":${formatVersion + 1}}`).then(unpack)).rejects.toThrow('from a newer Tavrn');
        await expect(zipped(' '.repeat(257 * 1024 * 1024)).then(unpack)).rejects.toThrow('too big');

        const whole = await pack({} as SessionFile, [picture('map')]);

        await expect(unpack(whole.slice(0, whole.size - 12))).rejects.toThrow(damaged);
    });

    test('of every version there has been still opens', async () =>
    {
        for (let version = 1; version <= formatVersion; version++)
        {
            const { t, restore, whole } = await prepared();
            const { session, pictures } = await keptFile(keptFiles[`../services/sessionFiles/v${version}.tavrn`]);
            const { maps } = await whole(await restore(session, pictures));

            expect(maps[0]).toMatchObject({ name: 'Cave', background: 'map ☃', tokens: [{ name: 'Ogre', avatar: 'ogre' }, { name: 'Goblin', avatar: 'goblin' }] });
            await t.finishInProgressScheduledFunctions();
        }
    });

    test('changes only with a new version', async () =>
    {
        const newest = keptFiles[`../services/sessionFiles/v${formatVersion}.tavrn`];

        if (!newest)
        {
            const { file, pictures } = await (await prepared()).download();
            const bytes = new Uint8Array(await (await pack(file, pictures)).arrayBuffer());

            throw new Error(`Save this base64 as services/sessionFiles/v${formatVersion}.tavrn: ${btoa(String.fromCharCode(...bytes))} .`);
        }

        const { session } = await keptFile(newest);

        expect(missing(sessionFileValidator, [session]), 'What a .tavrn file holds changed. Follow the steps at the top of services/sessionFile.ts.').toEqual([]);
    });
});
