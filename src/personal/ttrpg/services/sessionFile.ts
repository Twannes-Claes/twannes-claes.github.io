import type { SessionFile } from '../convex/files';

/*
 * A .tavrn file: a prepared session with its pictures, as JSON packed with gzip, see Session files
 * in PLAN.md.
 *
 * A file someone keeps must open for good. So any change to what is in one, also a field added or
 * taken off in convex/schema.ts, goes like this:
 *   1. raise formatVersion,
 *   2. add the step to steps that turns a file of the version before into the new one,
 *   3. put the new field in the session of convex/files.test.ts, whose failure then prints the
 *      file of the new version to keep in services/sessionFiles.
 * Never change a step or a kept file that is already there.
 */

export const formatVersion = 2;

/** What each older version takes to become the next, by the version it starts from. */
const steps: Record<number, (session: unknown) => unknown> = {
    // The new sharedHealth setting is off when missing.
    1: (session) => session,
};

/** Unpacked, so a small file made to unpack to a huge one cannot fill the memory. */
const maxUnpacked = 256 * 1024 * 1024;

const damaged = 'That file is damaged, or not from Tavrn.';

interface Contents
{
    app: 'tavrn';
    version: number;
    session: unknown;
    /** Base64, as JSON holds no bytes. */
    pictures: { type: string; data: string }[];
}

async function toBase64(picture: Blob): Promise<string>
{
    const bytes = new Uint8Array(await picture.arrayBuffer());
    let binary = '';

    // In parts, as one call only takes so many arguments.
    for (let start = 0; start < bytes.length; start += 0x8000)
        binary += String.fromCharCode(...bytes.subarray(start, start + 0x8000));

    return btoa(binary);
}

function fromBase64({ type, data }: Contents['pictures'][number]): Blob
{
    return new Blob([Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0))], { type });
}

/** The file for a session and its pictures, in the order the session names them. */
export async function pack(session: SessionFile, pictures: Blob[]): Promise<Blob>
{
    const contents: Contents = {
        app: 'tavrn',
        version: formatVersion,
        session,
        pictures: await Promise.all(pictures.map(async (picture) => ({ type: picture.type, data: await toBase64(picture) }))),
    };
    const text = new Blob([JSON.stringify(contents)]);

    // Such a file could never be put back.
    if (text.size > maxUnpacked)
        throw new Error('This session is too big for one file.');

    const packed = await new Response(text.stream().pipeThrough(new CompressionStream('gzip'))).blob();

    // A type phones know no ending for, so they keep .tavrn.
    return new Blob([packed], { type: 'application/octet-stream' });
}

/** The text in a file, or null once it is longer than any of ours. */
async function unzip(file: Blob): Promise<string | null>
{
    const reader = file.stream().pipeThrough(new DecompressionStream('gzip')).getReader();
    const decoder = new TextDecoder();
    const parts: string[] = [];
    let size = 0;

    for (let part = await reader.read(); !part.done; part = await reader.read())
    {
        size += part.value.byteLength;

        if (size > maxUnpacked)
        {
            await reader.cancel();

            return null;
        }

        parts.push(decoder.decode(part.value, { stream: true }));
    }

    return parts.join('') + decoder.decode();
}

/**
 * The session and pictures in a file, brought up to the newest version, or an error that says why
 * not. The session itself is checked by the server, see convex/files.ts.
 */
export async function unpack(file: Blob): Promise<{ session: SessionFile; pictures: Blob[] }>
{
    const text = await unzip(file).catch(() => '');

    if (text === null)
        throw new Error('That file is too big.');

    let version: unknown;

    try
    {
        const contents = JSON.parse(text) as Contents;

        if (contents.app !== 'tavrn')
            throw new Error(damaged);

        ({ version } = contents);

        if (typeof version === 'number' && Number.isInteger(version) && version >= 1 && version <= formatVersion)
        {
            let { session } = contents;

            for (let from = version; from < formatVersion; from++)
                session = steps[from](session);

            return { session: session as SessionFile, pictures: contents.pictures.map(fromBase64) };
        }
    }
    catch
    {
        // Whatever a broken file trips over, it says the same to the one who picked it.
        throw new Error(damaged);
    }

    throw new Error(typeof version === 'number' && version > formatVersion ? 'That file is from a newer Tavrn. Reload the page and try again.' : damaged);
}
