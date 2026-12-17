import { defineConfig } from 'vitest/config';

/** The TTRPG's Convex tests, run against convex-test's in-memory backend, see play.test.ts. */
export default defineConfig({
    test: {
        environment: 'edge-runtime',
        include: ['src/personal/ttrpg/convex/**/*.test.ts'],
        server: { deps: { inline: ['convex-test'] } },
    },
});
