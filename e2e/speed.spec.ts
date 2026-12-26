import { chromium, expect, test, type Page } from '@playwright/test';
import { MAX_GUESSED } from '../src/net/tuning';
import { openGame, press, randomPlay, setLag, watchErrors } from './helpers';

// Run these alone, on a computer that is doing nothing else: npm run e2e:speed
test.describe.configure({ mode: 'default' });

/** Steps left out at the start: one second of play. */
const WARM = 60;

const at = (share: number, times: number[]): number => times.toSorted((a, b) => a - b)[Math.min(times.length - 1, Math.floor(times.length * share))];
const inWords = (times: number[]): string =>
  `${times.length} timed, median ${at(0.5, times).toFixed(3)} ms, 99% under ${at(0.99, times).toFixed(3)} ms, slowest ${at(1, times).toFixed(1)} ms`;

test('speed: median step < 2 ms, 99th percentile 10-step replay < 8 ms', async ({ page }) => {
  // Takes 4 seconds, but a game that is much too slow should still get as far as the numbers.
  test.setTimeout(300_000);
  // Chrome's clock shows only tenths of a millisecond, unless the page is served as one that shares nothing.
  await page.route('/?p=1', async (route) => {
    const response = await route.fetch();
    const headers = { 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp' };
    await route.fulfill({ response, headers: { ...response.headers(), ...headers } });
  });
  await page.goto('/?p=1');
  await page.waitForFunction(() => window.__grey);
  expect(await page.evaluate(() => crossOriginIsolated)).toBe(true);

  const script = randomPlay(WARM + 4000);
  const { steps, replays, taut } = await page.evaluate(
    ([script, length]) => {
      const steps: number[] = [];
      const replays: number[] = [];
      let taut = 0;
      const time = (into: number[], work: () => void): void => {
        const from = performance.now();
        work();
        into.push(performance.now() - from);
      };
      // Just to get hold of a world.
      window.__grey!.run([[0, 0]], (world) => {
        const saves: Uint8Array[] = [];
        // As the session does it: every step comes with a save.
        const step = (i: number): void => {
          saves[i] = world.save();
          world.step([script[i][0], script[i][1]]);
        };
        for (let i = 0; i < script.length; i++) {
          time(steps, () => step(i));
          if (world.view().taut) taut++;
          if (i < length) continue;
          const print = world.fingerprint();
          time(replays, () => {
            world.restore(saves[i - length + 1]);
            for (let k = i - length + 1; k <= i; k++) step(k);
          });
          if (world.fingerprint() !== print) throw new Error(`the replay up to step ${i} gave another world`);
        }
      });
      return { steps, replays, taut };
    },
    [script, MAX_GUESSED] as const,
  );

  const timed = { steps: steps.slice(WARM), replays: replays.slice(WARM) };
  console.log(`single steps: ${inWords(timed.steps)}`);
  console.log(`10-step replays: ${inWords(timed.replays)}; chain taut in ${Math.round((100 * taut) / script.length)}% of the steps`);
  expect(timed.steps.length).toBeGreaterThanOrEqual(3000);
  expect(timed.replays.length).toBeGreaterThanOrEqual(3000);
  expect(taut).toBeGreaterThan(script.length / 10);
  expect(at(0.5, timed.steps)).toBeLessThan(2);
  expect(at(0.99, timed.replays)).toBeLessThan(8);
});

const SECONDS = 20;

/** Counts the page's animation frames for that long. */
const countFrames = (page: Page): Promise<{ rate: number; longest: number }> =>
  page.evaluate(
    (ms) =>
      new Promise((resolve) => {
        const times: number[] = [];
        const frame = (time: number): void => {
          times.push(time);
          if (time - times[0] < ms) return void requestAnimationFrame(frame);
          const longest = Math.max(...times.slice(1).map((t, i) => t - times[i]));
          resolve({ rate: ((times.length - 1) * 1000) / (time - times[0]), longest });
        };
        requestAnimationFrame(frame);
      }),
    SECONDS * 1000,
  );

test('speed: at least 58 frames per second over 20 s, both windows open', async ({ context }) => {
  const errors = watchErrors(context);
  // The screen's own rate: an empty page in another Chrome, at the same time. Windows sometimes holds up all windows
  // at once, for up to a second when the screen is off. That is not the game's doing, so both must see it.
  const other = await chromium.launch({ channel: 'chrome', headless: false });
  try {
    const empty = await other.newPage();
    const windows = await openGame(context);
    await setLag(windows, 100, 2);
    await press(windows, randomPlay((SECONDS + 10) * 60));
    await empty.waitForTimeout(2000);

    const [screen, ...game] = await Promise.all([empty, ...windows].map(countFrames));
    const inWords = ({ rate, longest }: typeof screen): string => `${rate.toFixed(1)} a second, longest ${Math.round(longest)} ms`;
    console.log(`frames: empty page ${inWords(screen)}; player 1 ${inWords(game[0])}; player 2 ${inWords(game[1])}`);
    if (screen.longest > 100) console.log('The empty page stood still too: is the screen off or locked, or the computer busy?');
    for (const { rate } of game) expect(rate).toBeGreaterThanOrEqual((screen.rate * 58) / 60);
    for (const page of windows) expect(await page.evaluate(() => window.__grey!.stats.replayed)).toBeGreaterThan(0);
  } finally {
    await other.close();
  }
  expect(errors).toEqual([]);
});
