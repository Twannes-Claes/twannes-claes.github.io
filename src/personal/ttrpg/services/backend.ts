import type { AuthTokenFetcher } from 'convex/browser';
import { ConvexReactClient } from 'convex/react';
import { ConvexError } from 'convex/values';

import type { CutOut, Store } from '../types';

import { api } from '../convex/_generated/api';
import type { Id } from '../convex/_generated/dataModel';

import { convexUrl, pictureSrc, siteUrl } from './config';
import { baseName, fingerprint, toWebp } from './images';
import { pack, unpack } from './sessionFile';

/*
 * The connection to Convex. Only ever reached through a dynamic import(), see pages/, so Convex
 * stays out of the portfolio bundle, the prerender and the demo.
 */

/** Gives up on a connection that does not open, which Convex itself waits a minute for, so it tries a new one. */
class ImpatientSocket extends WebSocket
{
    constructor(url: string | URL, protocols?: string | string[])
    {
        super(url, protocols);

        const timer = setTimeout(() => this.close(), 10_000);
        const settled = () => clearTimeout(timer);

        this.addEventListener('open', settled);
        this.addEventListener('close', settled);
    }
}

/**
 * Keeps trying to refresh the sign-in, which lasts an hour. @convex-dev/auth gives up after a few
 * seconds without a connection, and Convex then never connects again until the page is reloaded.
 */
class PersistentClient extends ConvexReactClient
{
    override setAuth(fetchToken: AuthTokenFetcher, onChange?: (signedIn: boolean) => void, onRefresh?: (refreshing: boolean) => void)
    {
        const persist: AuthTokenFetcher = (args) =>
            fetchToken(args).catch(() => new Promise((done) => setTimeout(done, 3000)).then(() => persist(args)));

        super.setAuth(persist, onChange, onRefresh);
    }
}

export const client = new PersistentClient(convexUrl, { webSocketConstructor: ImpatientSocket });

/** The text of an error the server meant for people, see convex/, or a general one. */
export function explain(reason: unknown, fallback: string): string
{
    return reason instanceof ConvexError && typeof reason.data === 'string' ? reason.data : fallback;
}

/** Why the server gave null for an upload, see storedPicture in convex/pictures.ts. */
const refused = 'That file is not a picture, or it is too big.';

/**
 * Map pictures are shrunk to this before uploading. A whole map on a 4K table screen is at most
 * 2160 pixels tall, so this is still sharp there, at about half the bytes of 4096, which every
 * screen and phone at the table downloads.
 */
const maxSide = 3072;

/**
 * Props are a few cells on the map, a few hundred pixels on the table screen, so this is still
 * sharp zoomed in, at a quarter of the bytes of 2048.
 */
const propSide = 1024;

/** Sends a host's picture or sound to Convex storage, to a one-time address from convex/pictures.ts. */
export async function upload(blob: Blob): Promise<Id<'_storage'>>
{
    return post(await client.mutation(api.pictures.uploadUrl, {}), blob);
}

/**
 * A player's picture for the chat: shrunk enough to fill a phone, then sent to the /chat-picture
 * route in convex/http.ts, which checks it before storing. authToken is the sign in, from
 * useAuthToken.
 */
export async function uploadChatPicture(sessionId: Id<'sessions'>, picture: File, authToken: string | null): Promise<Id<'_storage'>>
{
    const { blob } = await toWebp(picture, 1600).catch(() =>
    {
        throw new ConvexError('That picture could not be read. Pick another one.');
    });
    const response = await fetch(`${siteUrl}/chat-picture?${new URLSearchParams({ session: sessionId }).toString()}`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${authToken ?? ''}`, 'Content-Type': blob.type },
        body: blob,
    });

    if (response.status === 413 || response.status === 415)
        throw new ConvexError(refused);

    if (response.status === 429)
        throw new ConvexError('Too many pictures. Wait a moment and try again.');

    if (response.status === 403)
        throw new ConvexError('Join the session to chat.');

    if (!response.ok)
        throw new Error('The picture did not upload. Check the connection and try again.');

    const { storageId } = (await response.json()) as { storageId: Id<'_storage'> };

    return storageId;
}

/** Sends a file to a one-time upload address from Convex. */
async function post(address: string, blob: Blob): Promise<Id<'_storage'>>
{
    const response = await fetch(address, {
        method: 'POST',
        headers: { 'Content-Type': blob.type },
        body: blob,
    });

    if (!response.ok)
        throw new Error('The file did not upload. Check the connection and try again.');

    const { storageId } = (await response.json()) as { storageId: Id<'_storage'> };

    return storageId;
}

/**
 * Sends a picture to the /avatar route in convex/http.ts, which checks it before it is stored and
 * deletes the old one: a player's token's, with token one of their summons', or from the account
 * page a saved character's or summon's. authToken is the sign in, from useAuthToken. False when
 * the picture was refused.
 */
export async function uploadAvatar(
    to: { session: string; token?: string } | { character: string } | { companion: string },
    { blob, cutOut }: { blob: Blob; cutOut: CutOut | null },
    authToken: string | null,
): Promise<boolean>
{
    const response = await fetch(`${siteUrl}/avatar?${new URLSearchParams({ ...to, ...(cutOut && { cutOut: JSON.stringify(cutOut) }) }).toString()}`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${authToken ?? ''}`, 'Content-Type': blob.type },
        body: blob,
    });

    if (response.status === 413 || response.status === 415 || response.status === 422)
        return false;

    if (response.status === 429)
        throw new Error('Too many uploads. Wait a moment and try again.');

    if (!response.ok)
        throw new Error('The picture did not upload. Check the connection and try again.');

    return true;
}

/** Saves a prepared session with its pictures as a .tavrn file, see sessionFile.ts. */
export async function downloadSession(sessionId: Id<'sessions'>, name: string)
{
    const { session, pictures } = await client.query(api.files.read, { sessionId });
    const file = await pack(session, await Promise.all(pictures.map(async (picture) =>
    {
        const response = await fetch(pictureSrc(picture));

        if (!response.ok)
            throw new Error('A picture did not load. Try again.');

        return await response.blob();
    })));
    const link = document.createElement('a');

    link.href = URL.createObjectURL(file);
    // Without what Windows or a phone does not take in a file name.
    link.download = `${name.replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim() || 'Session'}.tavrn`;
    link.click();
    // A phone can still be reading it for a moment after the press.
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

/** Makes a new session from a .tavrn file. */
export async function restoreSession(picked: File)
{
    const { session: file, pictures } = await unpack(picked);
    const bytes = pictures.reduce((sum, picture) => sum + picture.size, 0);
    const addresses = await client.mutation(api.files.begin, { file, pictures: pictures.length, bytes });
    const uploaded = await Promise.all(pictures.map((picture, index) => post(addresses[index], picture)));

    await client.mutation(api.files.restore, { file, pictures: uploaded });
}

/** The editor's store for one saved session, see Store in types.ts. */
export function sessionStore(sessionId: Id<'sessions'>): Store
{
    return {
        uploadProp: async (file) =>
        {
            // A picture already in the library is given back as it is, without sending it again.
            const hash = await fingerprint(file);
            const twin = await client.query(api.pictures.findProp, { hash });

            if (twin)
                return twin;

            const { blob, width, height, scale } = await toWebp(file, propSide);
            const storageId = await upload(blob);

            // The size before shrinking, which sets how big it lands on the map, see placedSize in
            // map/props.ts, so a shrunk prop lands as big as the picture it came from.
            const picture = await client.mutation(api.pictures.addProp, {
                storageId,
                name: baseName(file),
                width: Math.round(width / scale),
                height: Math.round(height / scale),
                hash,
            });

            if (!picture)
                throw new Error(refused);

            return picture;
        },
        removeProp: async (picture) =>
        {
            await client.mutation(api.pictures.removeProp, { pictureId: picture.id as Id<'pictures'> });
        },
        uploadMap: async (picture) =>
        {
            const { blob, width, height } = await toWebp(picture, maxSide);
            const storageId = await upload(blob);
            const src = await client.mutation(api.pictures.addMap, { sessionId, storageId });

            if (!src)
                throw new Error(refused);

            return { src, width, height, bytes: blob.size };
        },
        save: async (scenarios, changed, held, doorsKnown) =>
        {
            const order = scenarios.map((scenario) => scenario.id);

            await client.mutation(api.sessions.save, { sessionId, order, changed, held, doorsKnown });
        },
        release: async () =>
        {
            await client.mutation(api.sessions.release, { sessionId });
        },
        addMaps: (picks) =>
            client.mutation(api.sessions.addMaps, { sessionId, picks: picks.map((pick) => ({ ...pick, sessionId: pick.sessionId as Id<'sessions'> })) }),
    };
}
