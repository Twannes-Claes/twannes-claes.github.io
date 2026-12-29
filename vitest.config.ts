import { defineConfig } from 'vitest/config';

/** The Convex tests of the personal apps, run against convex-test's in-memory backend. */
export default defineConfig({
    test: {
        environment: 'edge-runtime',
        include: ['src/personal/*/convex/**/*.test.ts'],
        server: { deps: { inline: ['convex-test'] } },
    },
});
