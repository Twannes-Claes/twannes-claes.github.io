import { spawn } from 'node:child_process';

/*
 * `npx convex dev` and the dev server reachable from phones, in this one terminal, with /tavrn
 * opened in a new Chrome window. Convex's own `--start` opens a second console window on Windows.
 * Ctrl+C reaches both, since they share this console.
 */

const env = { ...process.env, BROWSER: 'chrome', BROWSER_ARGS: '--new-window' };

for (const command of ['convex dev', 'vite --host --open /tavrn'])
    spawn(command, { shell: true, stdio: 'inherit', env });
