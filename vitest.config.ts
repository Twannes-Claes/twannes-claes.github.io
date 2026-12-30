import { defineConfig } from 'vitest/config';

/** The tests of the personal apps, the Convex ones run against convex-test's in-memory backend. */
export default defineConfig({
    test: {
        environment: 'edge-runtime',
        include: ['src/personal/*/{convex,services}/**/*.test.ts'],
        server: { deps: { inline: ['convex-test'] } },
    },
});
