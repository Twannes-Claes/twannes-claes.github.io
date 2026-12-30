import { readFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';

import babel from '@rolldown/plugin-babel';
import tailwindcss from '@tailwindcss/vite';
import react, { reactCompilerPreset } from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

// Read from version.txt so the page and the release pipeline cannot disagree.
const version = readFileSync(new URL('./version.txt', import.meta.url), 'utf8').trim();

/**
 * Drops every font preload but the Latin ones. vite-react-ssg preloads each font file a page
 * imports, Cyrillic, Greek and the rest included, and a preload downloads a file even when
 * unicode-range would never pick it. Left without one, those subsets still load if a page uses
 * them.
 */
function keepLatinFontPreloads(html: string): string
{
    return html.replace(/<link\b[^>]*\bas="font"[^>]*>/g, (link) =>
        /href="[^"]*-latin-(?!ext)[^"]*\.woff2"/.test(link) ? link : '',
    );
}

/**
 * Drops the preloads of what only some visits need: Tavrn's 3D dice, which load once a tray opens,
 * the paper of its light theme, and the picture only a chat app fetches.
 */
function dropRarePreloads(html: string): string
{
    return html.replace(/<link\b[^>]*\bhref="[^"]*(?:dice-box|paper-light|link-preview)[^>]*>/g, '');
}

/**
 * Leaves only the page itself preloaded on the Skylanders page. The demo and the real collection are
 * both preloaded otherwise, so the demo would download Convex without using it.
 */
function dropSkylandersBackend(html: string): string
{
    return html.replace(/<link\b(?=[^>]*\brel="modulepreload")(?![^>]*\/Skylanders-)[^>]*>/g, '');
}

/**
 * Empties the portfolio's 404 page under /tavrn before it is painted. GitHub Pages serves that one
 * page for every wrong address, and Tavrn renders its own there, see src/routes.tsx.
 */
function clearTavrnNotFound(html: string): string
{
    const script = `<script>
        if (/^[/]tavrn([/]|$)/i.test(location.pathname)) {
            var root = document.getElementById('root');
            root.replaceChildren();
            root.removeAttribute('data-server-rendered');
        }
    </script>`;

    return html.replace('</body>', () => `${script}</body>`);
}

/**
 * The dev server on this laptop's network address, for the TTRPG QR code, so phones on the same
 * Wi-Fi reach it wherever the laptop is. A home network's 192.168 address wins over the virtual
 * adapters Windows adds. Read when the dev server starts, so moving networks needs a restart.
 */
function lanOrigin(): string | null
{
    const addresses = Object.values(networkInterfaces())
        .flatMap((entries) => entries ?? [])
        .filter((entry) => entry.family === 'IPv4' && !entry.internal)
        .map((entry) => entry.address);
    const address = addresses.find((candidate) => candidate.startsWith('192.168.')) ?? addresses[0];

    return address ? `http://${address}:5173` : null;
}

/** Opens /ikea in npm run dev. GitHub Pages finds the index.html of a folder by itself, Vite does not. */
const openIkea: Plugin = {
    name: 'open-ikea',
    configureServer: ({ middlewares }) =>
    {
        middlewares.use((request, _response, next) =>
        {
            if (/^\/ikea\/?$/.test(request.url ?? ''))
                request.url = '/ikea/index.html';

            next();
        });
    },
};

export default defineConfig(({ command }) => ({
    plugins: [react(), babel({ presets: [reactCompilerPreset()] }), tailwindcss(), openIkea],
    define: {
        __APP_VERSION__: JSON.stringify(version),
        // Only for npm run dev: the built site is opened at its real address.
        __JOIN_ORIGIN__: JSON.stringify(command === 'serve' ? lanOrigin() : null),
    },
    ssgOptions: {
        onPageRendered: (route, html) =>
        {
            const page = dropRarePreloads(keepLatinFontPreloads(html));

            if (route.endsWith('skylanders'))
                return dropSkylandersBackend(page);

            return route.endsWith('404') ? clearTavrnNotFound(page) : page;
        },
    },
}));
