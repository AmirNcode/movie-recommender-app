import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { loadLocalEnv } from './scripts/local-env.mjs';

const path = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));

// Tests against the local database. Loading the settings here stops the run
// before any test starts when they are missing or point at a hosted project.
export default defineConfig({
  resolve: {
    alias: {
      '@': path('.'),
      'server-only': path('./tests/db/server-only.ts'),
    },
  },
  test: {
    environment: 'node',
    include: ['tests/db/**/*.dbtest.ts'],
    fileParallelism: false,
    env: loadLocalEnv(),
  },
});
