import { defineConfig } from '@playwright/test';

const PORT = 47391;

/** The checks in real Chrome. They start their own server and stop it when they are done. */
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  workers: 3,
  timeout: 90_000,
  reporter: 'list',
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    channel: 'chrome',
    // Windows that can be seen, at their own size, as a player has them.
    headless: false,
    viewport: null,
  },
  // The speed checks must have the computer to themselves: when all are run, they wait until the others are done.
  projects: [
    { name: 'checks', testIgnore: '**/speed.spec.ts' },
    { name: 'speed', testMatch: '**/speed.spec.ts', dependencies: ['checks'] },
  ],
  webServer: {
    command: `npx vite --host 127.0.0.1 --port ${PORT} --strictPort`,
    url: `http://127.0.0.1:${PORT}`,
    reuseExistingServer: false,
  },
});
