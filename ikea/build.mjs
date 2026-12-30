/* Puts the page, the code and Three.js in one file, live at /ikea/. In this folder: npm install, npm run build */
import { readFileSync, writeFileSync } from 'node:fs';

import { build } from 'esbuild';

const here = (name) => new URL(name, import.meta.url);
const result = await build({
    entryPoints: [here('app.js').pathname.replace(/^\/(\w:)/, '$1')],
    bundle: true,
    minify: true,
    format: 'iife',
    write: false,
});
const code = result.outputFiles[0].text.replaceAll('</script', '<\\/script');
const page = readFileSync(here('page.html'), 'utf8');
// A function, because a plain string would have its $ signs read as patterns.
writeFileSync(
    here('../public/ikea/index.html'),
    page.replace('/*APP*/', () => code),
);
