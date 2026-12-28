import { defineConfig } from '@playwright/test';

/** Another one lets two copies of the project run their checks at the same time. */
const PORT = Number(process.env.E2E_PORT ?? 47391);
const ONLINE_PORT = PORT + 1;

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
    { name: 'checks', testIgnore: ['**/speed.spec.ts', '**/rtc.spec.ts', '**/lobby.spec.ts', '**/signals.spec.ts', '**/release.spec.ts'] },
    {
      name: 'online',
      testMatch: ['**/rtc.spec.ts', '**/lobby.spec.ts', '**/signals.spec.ts', '**/release.spec.ts'],
      use: {
        baseURL: `http://127.0.0.1:${ONLINE_PORT}`,
        // Lets the browsers meet at 127.0.0.1, where e2e/network.ts can come between them.
        // A name that is not this computer's stands for a page that came over plain http from another one.
        launchOptions: { args: ['--allow-loopback-in-peer-connection', '--host-resolver-rules=MAP friend.test 127.0.0.1'] },
        // Only with this does Chrome say addresses as they are, instead of by a made-up name.
        permissions: ['microphone'],
      },
    },
    { name: 'speed', testMatch: '**/speed.spec.ts', dependencies: ['checks', 'online'] },
  ],
  webServer: [
    {
      command: `npx vite --host 127.0.0.1 --port ${PORT} --strictPort`,
      url: `http://127.0.0.1:${PORT}`,
      reuseExistingServer: false,
    },
    {
      // With E2E_SERVER=vercel the online checks run on the other server, whose sockets then last only seconds.
      command:
        process.env.E2E_SERVER === 'vercel'
          ? `npm run vercel-server:e2e -- ${ONLINE_PORT} .wrangler/e2e/page`
          : `npm run room-server:e2e -- --ip 127.0.0.1 --port ${ONLINE_PORT} --inspector-port ${ONLINE_PORT + 1}`,
      env: { RENEW_AFTER_MS: process.env.RENEW_AFTER_MS ?? '15000' },
      url: `http://127.0.0.1:${ONLINE_PORT}`,
      reuseExistingServer: false,
    },
  ],
});
