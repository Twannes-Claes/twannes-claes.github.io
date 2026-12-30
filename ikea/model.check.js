import assert from 'node:assert';

import { build, checks, defaults, paramInfo } from './model.js';

const failed = (p) => checks(build({ ...defaults, ...p })).filter((c) => c.ok === false);

for (const c of checks(build(defaults)))
    console.log(c.ok === null ? '!' : c.ok ? 'ok' : 'FAIL', c.title, '|', c.detail);
assert.deepEqual(failed({}), []);

// Every slider end has to stay buildable by itself.
for (const [key, , min, max] of paramInfo)
    for (const v of [min, max])
        console.log(
            key,
            v,
            failed({ [key]: v }).map((c) => `${c.title}: ${c.detail}`),
        );

// The checks have to notice a wrong size.
assert(failed({ width: 460 }).length);
assert(failed({ depth: 160 }).length);
assert(failed({ shelf3: 880 }).length);

// A cable that runs through a shelf without a slit has to be noticed.
const uncut = build(defaults);
uncut.parts.find((q) => q.id === 'shelf-2').solids[0].poly = [
    [26, 5],
    [424, 5],
    [424, 145],
    [26, 145],
];
assert(checks(uncut).some((c) => c.ok === false && /mains lead runs through/.test(c.detail)));
