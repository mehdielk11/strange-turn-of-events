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
  webServer: {
    command: `npx vite --host 127.0.0.1 --port ${PORT} --strictPort`,
    url: `http://127.0.0.1:${PORT}`,
    reuseExistingServer: false,
  },
});
