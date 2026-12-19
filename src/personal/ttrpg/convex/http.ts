import { getAuthUserId } from '@convex-dev/auth/server';
import { httpRouter } from 'convex/server';

import type { CutOut } from '../types';

import { internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import { httpAction } from './_generated/server';
import { auth } from './auth';
import { pictureTypes } from './pictures';
import { maxPlayerPictureBytes } from './chat';
import { maxAvatarBytes } from './play';

/** The address Discord sends people back to after signing in, and the players' picture uploads. */
const http = httpRouter();

auth.addHttpRoutes(http);

/** The site calls from its own address, on another domain than this one. */
const cors = { 'Access-Control-Allow-Origin': '*' };

/** What keepAvatar in play.ts says, as the answer the browser gets. */
const statusOf = { 'kept': 204, 'refused': 422, 'not joined': 403 } as const;

/**
 * A player's token picture, sent by uploadAvatar in services/backend.ts. Everything that can be
 * checked is checked before the file is stored: signed in, a picture, and small enough, so a
 * player cannot fill storage the way an open upload address would let them. keepAvatar then
 * checks they joined, and swaps it for their old picture. Answers 204 when kept, 422 when the
 * picture was refused, 403 for someone not at the table, and 400, 401, 413, 415 or 429 (too many
 * uploads, see limits.ts) before storing.
 */
http.route({
    path: '/avatar',
    method: 'POST',
    handler: httpAction(async (ctx, request) =>
    {
        const answer = (status: number) => new Response(null, { status, headers: cors });
        const userId = await getAuthUserId(ctx);
        const { searchParams } = new URL(request.url);
        const sessionId = searchParams.get('session');
        // A summon's picture names the summon, see summons.ts; without it, the player's own.
        const tokenId = searchParams.get('token') ?? undefined;
        // From the account page, a saved character's or summon's picture, see characters.ts.
        const characterId = searchParams.get('character') ?? undefined;
        const companionId = searchParams.get('companion') ?? undefined;

        // How it can stick out, see CutOut in types.ts. Its shape is checked by the mutation below.
        const cutOut = await new Response(searchParams.get('cutOut') ?? 'null').json().catch(() => null) as CutOut | null ?? undefined;

        if (!userId)
            return answer(401);

        if (!sessionId && !characterId && !companionId)
            return answer(400);

        if (!pictureTypes.includes(request.headers.get('Content-Type') ?? ''))
            return answer(415);

        // Without a length the body is not read at all, so nothing big is taken in to find out.
        if (Number(request.headers.get('Content-Length') ?? Infinity) > maxAvatarBytes)
            return answer(413);

        if (!(await ctx.runMutation(internal.limits.spendOn, { userId, rate: 'upload' })))
            return answer(429);

        const picture = await request.blob();

        if (picture.size > maxAvatarBytes)
            return answer(413);

        const storageId = await ctx.storage.store(picture);
        const keep = sessionId
            ? ctx.runMutation(internal.play.keepAvatar, { sessionId: sessionId as Id<'sessions'>, userId, storageId, tokenId, cutOut })
            : ctx.runMutation(internal.characters.keepPicture, { userId, storageId, characterId, companionId, cutOut });
        const result = await keep
            .catch(async () =>
            {
                // A session id that is not one fails the arguments check, before keepAvatar can
                // delete the file itself.
                await ctx.storage.delete(storageId);

                return 'not joined' as const;
            });

        return answer(statusOf[result]);
    }),
});

/**
 * A player's picture for the chat, sent by uploadChatPicture in services/backend.ts. Checked like
 * /avatar before it is stored, where a Convex upload address would take a file of any size. Answers
 * the storage id for chat.send, or 400, 401, 403, 413, 415 or 429.
 */
http.route({
    path: '/chat-picture',
    method: 'POST',
    handler: httpAction(async (ctx, request) =>
    {
        const answer = (status: number) => new Response(null, { status, headers: cors });
        const userId = await getAuthUserId(ctx);
        const sessionId = new URL(request.url).searchParams.get('session');

        if (!userId)
            return answer(401);

        if (!sessionId)
            return answer(400);

        if (!pictureTypes.includes(request.headers.get('Content-Type') ?? ''))
            return answer(415);

        if (Number(request.headers.get('Content-Length') ?? Infinity) > maxPlayerPictureBytes)
            return answer(413);

        // A session id that is not one fails the arguments check, like someone not at the table.
        const allowed = await ctx.runMutation(internal.chat.allowPicture, { sessionId: sessionId as Id<'sessions'>, userId }).catch(() => 'not joined' as const);

        if (allowed !== 'allowed')
            return answer(allowed === 'too many' ? 429 : 403);

        const picture = await request.blob();

        if (picture.size > maxPlayerPictureBytes)
            return answer(413);

        const storageId = await ctx.storage.store(picture);

        return Response.json({ storageId }, { headers: cors });
    }),
});

/**
 * A stored picture by its storage id, as pictureSrc in services/config.ts asks for it: sends the
 * browser on to the file's address on this deployment. Pictures are kept as ids rather than
 * addresses, since an address names the deployment and a backup restored elsewhere would still
 * point at the old one. The file behind an id never changes, so the browser keeps the answer.
 */
http.route({
    pathPrefix: '/picture/',
    method: 'GET',
    handler: httpAction(async (ctx, request) =>
    {
        const id = new URL(request.url).pathname.slice('/picture/'.length);
        const url = /^[a-z0-9]+$/.test(id) ? await ctx.storage.getUrl(id as Id<'_storage'>).catch(() => null) : null;

        if (!url)
            return new Response(null, { status: 404, headers: cors });

        return new Response(null, { status: 302, headers: { ...cors, 'Location': url, 'Cache-Control': 'public, max-age=2592000' } });
    }),
});

/** The browser's check before an upload, since it sends a sign-in token to another domain. */
for (const path of ['/avatar', '/chat-picture'])
{
    http.route({
        path,
        method: 'OPTIONS',
        handler: httpAction(async () =>
            new Response(null, {
                status: 204,
                headers: {
                    ...cors,
                    'Access-Control-Allow-Methods': 'POST',
                    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
                    'Access-Control-Max-Age': '86400',
                },
            })),
    });
}

export default http;
