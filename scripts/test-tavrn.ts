import { execFileSync, spawn } from 'node:child_process';
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

import { createServer } from 'vite';

/*
 * Tavrn on a throwaway Convex backend with a test sign-in, to try what is behind signing in. It
 * listens on this laptop only and starts empty. The GM is on http://localhost:5174/tavrn and a
 * player on http://127.0.0.1:5174, which the browser signs in apart from the GM.
 */

const backend = 'http://127.0.0.1:3210';
const httpActions = 'http://127.0.0.1:3211';
const name = 'tavrn-test';
/**
 * The Convex CLI runs in here, never in the repo root: it writes the deployment it pushes to into
 * the .env.local beside it, and without the root's it does not know the dev deployment at all.
 */
const folder = resolve('node_modules/.cache/tavrn-test');

/** The backend the Convex CLI downloads for local deployments, the newest one. */
function findBinary(): string
{
    const windows = process.platform === 'win32';
    const binaries = join(windows ? process.env.LOCALAPPDATA ?? '' : join(homedir(), '.cache'), 'convex/binaries');
    const newest = existsSync(binaries) ? readdirSync(binaries).sort().at(-1) : undefined;

    if (!newest)
        throw new Error(`No local Convex backend in ${binaries}. Making a local deployment with the Convex CLI in another folder downloads it.`);

    return join(binaries, newest, `convex-local-backend${windows ? '.exe' : ''}`);
}

function convex(...args: string[]): string
{
    // Without a deployment or key set in the terminal itself, which would win over the folder's.
    const env = { ...process.env, CONVEX_DEPLOYMENT: undefined, CONVEX_DEPLOY_KEY: undefined };

    return execFileSync(process.execPath, [resolve('node_modules/convex/bin/main.js'), ...args], { cwd: folder, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
}

const answers = () => fetch(`${backend}/version`).then((answer) => answer.ok, () => false);

async function waitForBackend()
{
    for (let tries = 0; tries < 100; tries++)
    {
        if (await answers())
            return;

        await new Promise((done) => setTimeout(done, 200));
    }

    throw new Error('The test backend did not start.');
}

if (await answers())
    throw new Error('Something already runs on port 3210. Is this script running twice?');

const binary = findBinary();
const secret = randomBytes(32).toString('hex');
const adminKey = execFileSync(binary, ['keygen', 'admin-key', '--instance-name', name, '--instance-secret', secret], { encoding: 'utf8' }).trim();

async function setEnv(values: Record<string, string>)
{
    const answer = await fetch(`${backend}/api/update_environment_variables`, {
        method: 'POST',
        headers: { 'Authorization': `Convex ${adminKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ changes: Object.entries(values).map(([key, value]) => ({ name: key, value })) }),
    });

    if (!answer.ok)
        throw new Error(`The test backend refused its settings: ${await answer.text()}`);

}

rmSync(folder, { recursive: true, force: true });
mkdirSync(folder, { recursive: true });
writeFileSync(join(folder, '.env.local'), `CONVEX_SELF_HOSTED_URL=${backend}\nCONVEX_SELF_HOSTED_ADMIN_KEY=${adminKey}\n`);
writeFileSync(join(folder, 'package.json'), JSON.stringify({ dependencies: { convex: '*' } }));
writeFileSync(join(folder, 'convex.json'), JSON.stringify({ functions: '../../../src/personal/ttrpg/convex/' }));

const server = spawn(binary, [
    '--interface', '127.0.0.1', '--port', '3210', '--site-proxy-port', '3211', '--convex-origin', backend, '--convex-site', httpActions,
    '--instance-name', name, '--instance-secret', secret, '--disable-beacon', '--local-storage', join(folder, 'files'), join(folder, 'data.sqlite3'),
], { stdio: 'ignore' });

process.on('exit', () => server.kill());

for (const signal of ['SIGINT', 'SIGTERM'] as const)
    process.on(signal, () => process.exit());

await waitForBackend();

// Convex Auth signs with its own keys, new ones each run.
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });

await setEnv({
    SITE_URL: 'http://localhost:5174',
    JWT_PRIVATE_KEY: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString().trimEnd().replaceAll('\n', ' '),
    JWKS: JSON.stringify({ keys: [{ use: 'sig', ...publicKey.export({ format: 'jwk' }) }] }),
});

convex('dev', '--once', '--typecheck', 'disable', '--codegen', 'disable');
await setEnv({ OWNER_ID: JSON.parse(convex('run', 'auth:testUser')) as string });

// These win over .env.local, which names the dev deployment.
Object.assign(process.env, { VITE_CONVEX_URL: backend, VITE_CONVEX_SITE_URL: httpActions });

// Its own cache, as the dev server of `npm run dev:tavrn` may run beside it.
const site = await createServer({
    cacheDir: join(folder, 'vite'),
    define: { __JOIN_ORIGIN__: JSON.stringify('http://127.0.0.1:5174') },
    server: { host: '127.0.0.1', port: 5174, strictPort: true },
});

await site.listen();
site.printUrls();
