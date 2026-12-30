import { ConvexClient } from 'convex/browser';

import type { Skylander, SkylanderDetails, Wanted } from '../types';

import type { VersionId, WantedVersion } from '../content/variants';
import { api } from '../convex/_generated/api';

import { convexUrl } from './config';

/*
 * Only ever loaded with a dynamic import from pages/Skylanders.tsx, so Convex stays out of the
 * portfolio bundle and never runs during the static prerender.
 */

const client = new ConvexClient(convexUrl);

/** The sign-in this browser keeps. It lasts a year, see convex/auth.ts, so it is never refreshed. */
const tokenKey = 'skylanders-token';

/** Hands the kept sign-in to the connection. Resolves to whether the server took it. */
function authenticate(): Promise<boolean>
{
    return new Promise((resolve) => client.setAuth(async () => localStorage.getItem(tokenKey), resolve));
}

if (localStorage.getItem(tokenKey))
    void authenticate();

export function watchSignedIn(callback: (signedIn: boolean) => void): () => void
{
    // Known without asking, so the lock screen does not wait for the connection.
    if (!localStorage.getItem(tokenKey))
        callback(false);

    return client.onUpdate(api.auth.signedIn, {}, callback);
}

export async function signIn(password: string): Promise<void>
{
    const { tokens } = await client.action(api.auth.signIn, { provider: 'password', params: { password } });

    if (!tokens)
        throw new Error('Wrong password');

    localStorage.setItem(tokenKey, tokens.token);
    await authenticate();
}

export async function signOut(): Promise<void>
{
    // First, so a reload is signed out even when the connection is gone.
    localStorage.removeItem(tokenKey);
    await client.action(api.auth.signOut, {});
    await authenticate();
}

export function watchCollection(
    callback: (items: Skylander[]) => void,
    onError: (error: Error) => void,
): () => void
{
    // The server keeps version ids as plain strings, see convex/schema.ts.
    return client.onUpdate(api.skylanders.list, {}, (items) => callback(items as Skylander[]), onError);
}

export function watchWanted(callback: (wanted: Wanted[]) => void, onError: (error: Error) => void): () => void
{
    return client.onUpdate(api.skylanders.wanted, {}, (wanted) => callback(wanted as Wanted[]), onError);
}

export async function want(item: SkylanderDetails, version: WantedVersion): Promise<void>
{
    await client.mutation(api.skylanders.want, { item, version });
}

export async function unwant(id: string, version: WantedVersion): Promise<void>
{
    await client.mutation(api.skylanders.unwant, { id, version });
}

/**
 * Adds a figure, or counts one more when it is already in the collection, as a plain copy or one
 * of a special version. That takes the version off the wanted list. Resolves to how many of it there are now.
 */
export function addSkylander(item: SkylanderDetails, variant?: VersionId): Promise<number>
{
    return client.mutation(api.skylanders.add, { item, variant });
}

/** Adds or takes away copies, plain ones or of one special version. */
export async function changeCount(id: string, delta: number, variant?: VersionId): Promise<void>
{
    await client.mutation(api.skylanders.changeCount, { id, delta, variant });
}

/** Fills in details a figure was saved without, such as a game an older lookup missed. */
export async function updateDetails(id: string, details: Partial<SkylanderDetails>): Promise<void>
{
    await client.mutation(api.skylanders.updateDetails, { id, details });
}

export async function removeSkylander(id: string): Promise<void>
{
    await client.mutation(api.skylanders.remove, { id });
}
