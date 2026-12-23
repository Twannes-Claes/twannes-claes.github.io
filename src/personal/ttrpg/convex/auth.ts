import Discord from '@auth/core/providers/discord';
import { Anonymous } from '@convex-dev/auth/providers/Anonymous';
import { ConvexCredentials } from '@convex-dev/auth/providers/ConvexCredentials';
import { convexAuth } from '@convex-dev/auth/server';
import { v } from 'convex/values';

import { internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import { internalMutation } from './_generated/server';

/**
 * Whether Discord may send the browser back to an address. The site's own always; while the site
 * is the dev server on localhost, also that dev server on the laptop's network address, the one
 * the QR code gives phones, see lanOrigin in vite.config.ts. On a phone localhost is the phone.
 */
function allowed(target: URL, site: URL): boolean
{
    if (target.origin === site.origin)
        return true;

    const dev = site.hostname === 'localhost' && target.protocol === 'http:' && target.port === site.port;

    return dev && /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(target.hostname);
}

/**
 * Whether this is the throwaway backend of `npm run test:tavrn`. Convex sets the address itself,
 * and a cloud deployment's is always https on convex.site, so dev and prod can never have it.
 */
function onTestBackend(): boolean
{
    return /^http:\/\/127\.0\.0\.1:\d+$/.test(process.env.CONVEX_SITE_URL ?? '');
}

/** Signs in as one test user without a password. Not even there on dev and prod, see providers. */
const Test = ConvexCredentials({
    id: 'test',
    authorize: async (_, ctx): Promise<{ userId: Id<'users'> }> => ({ userId: await ctx.runMutation(internal.auth.testUser) }),
});

/** The test user, made the first time. scripts/test-tavrn.ts makes it the owner. */
export const testUser = internalMutation({
    args: {},
    handler: async (ctx): Promise<Id<'users'>> =>
    {
        if (!onTestBackend())
            throw new Error('Only the local test backend has a test user.');

        const user = await ctx.db.query('users').withIndex('email', (q) => q.eq('email', 'test@tavrn.test')).unique();

        return user?._id ?? await ctx.db.insert('users', { name: 'Test GM', email: 'test@tavrn.test' });
    },
});

/**
 * Game masters sign in with Discord, run by Convex itself. Players sign in anonymously when they
 * join, which keeps them the same user on that phone, or with Discord to keep their characters.
 * The Discord client id and secret are environment variables of the deployment (AUTH_DISCORD_ID,
 * AUTH_DISCORD_SECRET), never in the repo, see README.md.
 */
export const { auth, signIn, signOut, store, isAuthenticated } = convexAuth({
    // Discord sends an "iss" back with the sign in, which must match, or the callback fails.
    providers: [Discord({ issuer: 'https://discord.com' }), Anonymous, ...(onTestBackend() ? [Test] : [])],
    callbacks: {
        async redirect({ redirectTo })
        {
            const site = new URL(process.env.SITE_URL ?? '');
            const target = new URL(redirectTo, site);

            if (!allowed(target, site))
                throw new Error(`Discord may not send the browser to ${target.origin}.`);

            return target.href;
        },
    },
});

const day = 24 * 60 * 60 * 1000;

/**
 * Clears what @convex-dev/auth leaves behind, a page at a time, see crons.ts. Every hourly refresh
 * of a sign-in adds a refresh token and keeps the used one, which the library only deletes on
 * sign-out, and it never deletes a sign-in that ran out. A used token is only needed for a few
 * seconds after, for a refresh whose answer got lost, so a day is plenty.
 */
export const cleanUp = internalMutation({
    args: { cursor: v.union(v.string(), v.null()) },
    handler: async (ctx, { cursor }): Promise<null> =>
    {
        const now = Date.now();
        const { page, isDone, continueCursor } = await ctx.db.query('authRefreshTokens').paginate({ numItems: 200, cursor });

        for (const token of page)
        {
            const session = await ctx.db.get('authSessions', token.sessionId);

            // A refresh token outlives its sign-in, so every sign-in that ran out is found here.
            if (session && session.expirationTime < now)
                await ctx.db.delete('authSessions', session._id);

            const used = token.firstUsedTime !== undefined && token.firstUsedTime < now - day;

            if (!session || session.expirationTime < now || token.expirationTime < now || used)
                await ctx.db.delete('authRefreshTokens', token._id);

        }

        if (!isDone)
            await ctx.scheduler.runAfter(0, internal.auth.cleanUp, { cursor: continueCursor });

        return null;
    },
});
