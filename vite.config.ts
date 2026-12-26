import { defineConfig } from 'vitest/config';

export default defineConfig(({ mode }) => ({
  // `vite build --mode e2e` builds the page that the online checks use, and only that. It never gets into `dist`.
  ...(mode === 'e2e' && { root: 'e2e/online', build: { outDir: '../../.wrangler/e2e/page', emptyOutDir: true } }),
  // Tells two builds apart, even of the same files: players may only meet if their pages come from one build.
  define: { __BUILD__: JSON.stringify(Date.now().toString(36)) },
  test: { include: ['tests/**/*.test.ts'] },
}));
