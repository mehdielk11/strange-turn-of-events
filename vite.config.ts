import { defineConfig } from 'vitest/config';

export default defineConfig(({ mode }) => ({
  build: {
    // `vite build --mode e2e` builds the game with what the checks need, and two pages more. They never get into `dist`: the grey
    // room is for whoever works on the game, with `npm run dev`.
    outDir: mode === 'e2e' ? '.wrangler/e2e/page' : 'dist',
    rolldownOptions: { input: ['index.html', ...(mode === 'e2e' ? ['grey.html', 'e2e/online/index.html'] : [])] },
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
