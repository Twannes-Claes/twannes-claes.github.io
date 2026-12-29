import { ConvexCredentials } from '@convex-dev/auth/providers/ConvexCredentials';
import { convexAuth, getAuthSessionId, retrieveAccount } from '@convex-dev/auth/server';

import { internal } from './_generated/api';
import { internalMutation, query, type QueryCtx } from './_generated/server';

/** The one account everybody shares. There is no other, and no way to make one. */
const shared = { provider: 'password', providerAccountId: 'collection' };

/**
 * One password for everybody, in the SKYLANDERS_PASSWORD environment variable of the deployment,
 * never in the repo. The account is there because Convex Auth counts the wrong guesses on it: ten,
 * then one more every six minutes, until a right one.
 */
const Password = ConvexCredentials({
    id: shared.provider,
    authorize: async ({ password }, ctx) =>
    {
        // Without a secret retrieveAccount does not check one at all.
        if (typeof password !== 'string')
            return null;

        await ctx.runMutation(internal.auth.ensureAccount);

        const { user } = await retrieveAccount(ctx, {
            provider: shared.provider,
            account: { id: shared.providerAccountId, secret: password },
        });

        return { userId: user._id };
    },
    crypto: {
        hashSecret: () => Promise.reject(new Error('The password is an environment variable.')),
        verifySecret: async (secret) =>
        {
            const password = process.env.SKYLANDERS_PASSWORD;

            // Nobody gets in while it is not set.
            return Boolean(password) && secret === password;
        },
    },
});

export const { auth, signIn, signOut, store } = convexAuth({
    providers: [Password],
    // Long enough to do without refreshing, which only the library's React client does. A sign-in
    // can still be ended any time, since requireSignedIn looks for its session.
    jwt: { durationMs: 365 * 24 * 60 * 60 * 1000 },
});

/** Makes the shared account, the first time anyone signs in. */
export const ensureAccount = internalMutation({
    args: {},
    handler: async (ctx): Promise<null> =>
    {
        const account = await ctx.db
            .query('authAccounts')
            .withIndex('providerAndAccountId', (q) =>
                q.eq('provider', shared.provider).eq('providerAccountId', shared.providerAccountId))
            .unique();

        if (!account)
            await ctx.db.insert('authAccounts', { ...shared, userId: await ctx.db.insert('users', {}) });

        return null;
    },
});

/** Whether the caller's sign-in still stands. A token outlives signing out, its session does not. */
async function hasSession(ctx: QueryCtx): Promise<boolean>
{
    const sessionId = await getAuthSessionId(ctx);

    return sessionId !== null && await ctx.db.get('authSessions', sessionId) !== null;
}

/** Every query and mutation on the collection starts with this. */
export async function requireSignedIn(ctx: QueryCtx): Promise<void>
{
    if (!await hasSession(ctx))
        throw new Error('Not signed in');

}

export const signedIn = query({ args: {}, handler: hasSession });
