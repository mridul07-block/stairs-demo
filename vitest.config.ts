import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      // `server-only` throws outside React server code; unit tests run server modules directly.
      'server-only': fileURLToPath(new URL('./test/server-only.ts', import.meta.url)),
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.{ts,tsx}', 'scripts/**/*.test.ts'],
    // These need a real database: `pnpm test:db`.
    exclude: ['**/node_modules/**', '**/*.db.test.ts'],
  },
});
