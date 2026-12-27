import { defineConfig } from 'vitest/config';

export default defineConfig(({ mode }) => ({
  build: {
    // `vite build --mode e2e` builds the same pages with what the checks need, and one page more. That never gets into `dist`.
    outDir: mode === 'e2e' ? '.wrangler/e2e/page' : 'dist',
    rolldownOptions: { input: ['index.html', 'grey.html', ...(mode === 'e2e' ? ['e2e/online/index.html'] : [])] },
  },
  // Tells two builds apart, even of the same files: players may only meet if their pages come from one build.
  define: { __BUILD__: JSON.stringify(Date.now().toString(36)) },
  // Node has a storage of its own that is off, and warns whoever looks. The tests bring theirs.
  test: {
    include: ['tests/**/*.test.ts'],
    execArgv: ['--no-experimental-webstorage'],
    // The long ones take seconds, and several times that on a computer that is busy with other work.
    testTimeout: 60_000,
  },
}));
