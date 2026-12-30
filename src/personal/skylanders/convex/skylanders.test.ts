/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { generateKeyPairSync } from 'node:crypto';
import { beforeEach, describe, expect, test, vi } from 'vitest';

import { api } from './_generated/api';
import schema from './schema';

const modules = import.meta.glob('./**/*.ts');

const spyro = {
    name: 'Spyro',
    title: 'Spyro (character)',
    image: '',
    element: 'Magic',
    giant: false,
    game: "Spyro's Adventure",
    url: 'https://skylanders.fandom.com/wiki/Spyro_(character)',
    versions: ['series2', 'dark'],
    looks: {},
    catchphrase: 'All Fired Up!',
    voice: '',
    editions: [],
    detailsVersion: 3,
};
const id = 'spyro-character';

beforeEach(() =>
{
    const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });

    vi.stubEnv('JWT_PRIVATE_KEY', privateKey.export({ type: 'pkcs8', format: 'pem' }).toString());
    vi.stubEnv('CONVEX_SITE_URL', 'https://skylanders.test');
    vi.stubEnv('SKYLANDERS_PASSWORD', 'open sesame');
});

type Test = ReturnType<typeof convexTest<typeof schema.tables>>;

const enter = (t: Test, params: Record<string, unknown>) => t.action(api.auth.signIn, { provider: 'password', params });

/** Signs in like services/db.ts does, as whoever the token it gets says. */
async function signedIn(t: Test)
{
    const { tokens } = await enter(t, { password: 'open sesame' });
    const { sub } = JSON.parse(atob(tokens!.token.split('.')[1])) as { sub: string };

    return t.withIdentity({ subject: sub });
}

const start = () => convexTest(schema, modules) as unknown as Test;

describe('getting in', () =>
{
    test('every query and mutation refuses someone who is not signed in', async () =>
    {
        const t = start();
        const us = await signedIn(t);

        await us.mutation(api.skylanders.add, { item: spyro });

        const calls = {
            list: (as: Test) => as.query(api.skylanders.list),
            add: (as: Test) => as.mutation(api.skylanders.add, { item: spyro }),
            changeCount: (as: Test) => as.mutation(api.skylanders.changeCount, { id, delta: 1 }),
            updateDetails: (as: Test) => as.mutation(api.skylanders.updateDetails, { id, details: { name: 'Kaos' } }),
            remove: (as: Test) => as.mutation(api.skylanders.remove, { id }),
            wanted: (as: Test) => as.query(api.skylanders.wanted),
            want: (as: Test) => as.mutation(api.skylanders.want, { item: spyro, version: 'normal' }),
            unwant: (as: Test) => as.mutation(api.skylanders.unwant, { id, version: 'normal' }),
        };

        // A new function has to be added to the calls above.
        expect(Object.keys(await import('./skylanders')).sort()).toEqual(Object.keys(calls).sort());

        // A token that is still valid, of a session that was signed out.
        await us.action(api.auth.signOut);

        for (const call of Object.values(calls))
        {
            await expect(call(t)).rejects.toThrow('Not signed in');
            await expect(call(us as Test)).rejects.toThrow('Not signed in');
        }

        expect(await us.query(api.auth.signedIn)).toBe(false);
        expect(await (await signedIn(t)).query(api.skylanders.list)).toMatchObject([{ name: 'Spyro', count: 1 }]);
    });

    test('only the password gets in, and nobody can sign up', async () =>
    {
        const t = start();

        await expect(enter(t, { password: 'wrong' })).rejects.toThrow();
        await expect(enter(t, { password: 'wrong', flow: 'signUp' })).rejects.toThrow();
        expect(await enter(t, {})).toEqual({ tokens: null });
        expect(await enter(t, { password: null })).toEqual({ tokens: null });
        await expect(t.action(api.auth.signIn, { provider: 'anonymous' })).rejects.toThrow();
        expect(await t.run((ctx) => ctx.db.query('authSessions').collect())).toEqual([]);

        await signedIn(t);
        await signedIn(t);
        expect(await t.run((ctx) => ctx.db.query('users').collect())).toHaveLength(1);
    });

    test('nobody gets in while no password is set', async () =>
    {
        vi.stubEnv('SKYLANDERS_PASSWORD', undefined);
        await expect(enter(start(), { password: '' })).rejects.toThrow();
        await expect(enter(start(), { password: 'undefined' })).rejects.toThrow();
        vi.stubEnv('SKYLANDERS_PASSWORD', '');
        await expect(enter(start(), { password: '' })).rejects.toThrow();
    });

    test('ten wrong guesses close the door for a while, also for the right one', async () =>
    {
        const t = start();

        for (let guess = 0; guess < 10; guess++)
            await expect(enter(t, { password: `guess ${guess}` })).rejects.toThrow('InvalidSecret');

        await expect(enter(t, { password: 'open sesame' })).rejects.toThrow('TooManyFailedAttempts');

        vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 7 * 60 * 1000);
        await signedIn(t);
        vi.restoreAllMocks();
    });
});

describe('counting', () =>
{
    async function collection()
    {
        const us = await signedIn(start());

        return { us, figure: async () => (await us.query(api.skylanders.list))[0] };
    }

    test('adding the same figure at once counts every copy, under one id', async () =>
    {
        const { us, figure } = await collection();
        const counts = await Promise.all([
            us.mutation(api.skylanders.add, { item: spyro }),
            us.mutation(api.skylanders.add, { item: spyro, variant: 'dark' }),
            us.mutation(api.skylanders.add, { item: spyro, variant: 'edition-springtime' }),
        ]);

        expect(counts.sort()).toEqual([1, 2, 3]);
        expect(await figure()).toMatchObject({ ...spyro, id, count: 3, variants: { 'dark': 1, 'edition-springtime': 1 } });
    });

    test('quick clicks all count, and a version moves the total along', async () =>
    {
        const { us, figure } = await collection();

        await us.mutation(api.skylanders.add, { item: spyro });
        await Promise.all([1, 1, 1].map((delta) => us.mutation(api.skylanders.changeCount, { id, delta, variant: 'series2' })));
        await us.mutation(api.skylanders.changeCount, { id, delta: -1, variant: 'series2' });
        await us.mutation(api.skylanders.changeCount, { id, delta: 1 });

        expect(await figure()).toMatchObject({ count: 4, variants: { series2: 2 } });
    });

    test('never goes below one copy, or below the versions among them', async () =>
    {
        const { us, figure } = await collection();

        await us.mutation(api.skylanders.add, { item: spyro, variant: 'dark' });
        await us.mutation(api.skylanders.changeCount, { id, delta: -1, variant: 'dark' });
        expect(await figure()).toMatchObject({ count: 1, variants: { dark: 1 } });

        await us.mutation(api.skylanders.changeCount, { id, delta: 1, variant: 'dark' });
        await us.mutation(api.skylanders.changeCount, { id, delta: -1 });
        await us.mutation(api.skylanders.changeCount, { id, delta: -1, variant: 'series2' });
        expect(await figure()).toMatchObject({ count: 2, variants: { dark: 2 } });
    });

    test('new details leave the counts alone, and a removed figure is gone', async () =>
    {
        const { us, figure } = await collection();

        await us.mutation(api.skylanders.add, { item: spyro, variant: 'dark' });
        await us.mutation(api.skylanders.updateDetails, { id, details: { ...spyro, game: 'Giants', detailsVersion: 4 } });
        expect(await figure()).toMatchObject({ game: 'Giants', detailsVersion: 4, count: 1, variants: { dark: 1 } });

        await us.mutation(api.skylanders.remove, { id });
        expect(await figure()).toBeUndefined();
        await expect(us.mutation(api.skylanders.changeCount, { id, delta: 1 })).rejects.toThrow('No figure');
    });
});

test('a wanted version is not owned, and a copy of that version takes it off the list', async () =>
{
    const us = await signedIn(start());
    const wanted = async () => (await us.query(api.skylanders.wanted)).map((figure) => [figure.id, figure.wants]);
    const want = (version: string) => us.mutation(api.skylanders.want, { item: spyro, version });

    await want('normal');
    await want('dark');
    await want('dark');
    expect(await wanted()).toEqual([[id, ['normal', 'dark']]]);
    expect(await us.query(api.skylanders.list)).toEqual([]);

    await us.mutation(api.skylanders.add, { item: spyro });
    expect(await wanted()).toEqual([[id, ['dark']]]);

    await us.mutation(api.skylanders.changeCount, { id, delta: 1, variant: 'series2' });
    expect(await wanted()).toEqual([[id, ['dark']]]);

    await us.mutation(api.skylanders.changeCount, { id, delta: 1, variant: 'dark' });
    expect(await wanted()).toEqual([]);

    // Losing a copy, or the whole figure, does not make it less wanted.
    await want('dark');
    await us.mutation(api.skylanders.changeCount, { id, delta: -1, variant: 'dark' });
    await us.mutation(api.skylanders.remove, { id });
    expect(await wanted()).toEqual([[id, ['dark']]]);

    await us.mutation(api.skylanders.unwant, { id, version: 'dark' });
    await us.mutation(api.skylanders.unwant, { id, version: 'dark' });
    expect(await wanted()).toEqual([]);
});
