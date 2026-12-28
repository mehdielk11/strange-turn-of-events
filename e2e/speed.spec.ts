import { chromium, expect, test, type Page } from '@playwright/test';
import type {} from './look/main';
import type { Grey } from '../src/app/testHook';
import { MAX_GUESSED, MAX_TICKS_PER_FRAME } from '../src/net/tuning';
import { crookedSteeple } from '../src/sim/levels';
import { DT } from '../src/sim/tuning';
import { initSim } from '../src/sim/world';
import { throughChapter } from '../tests/sim/walk';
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
  await page.route('/grey.html?p=1', async (route) => {
    const response = await route.fetch();
    const headers = { 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp' };
    await route.fulfill({ response, headers: { ...response.headers(), ...headers } });
  });
  await page.goto('/grey.html?p=1');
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
  // Enough of them, as a taut chain is the most work.
  expect(taut).toBeGreaterThan(200);
  expect(at(0.5, timed.steps)).toBeLessThan(2);
  expect(at(0.99, timed.replays)).toBeLessThan(8);
});

const SECONDS = 20;

declare global {
  interface Window {
    /** When the empty page had its frames. */
    __empty: number[];
  }
}

/** Has an empty page note the time of each of its frames, on the same clock as the game does. */
const watchEmpty = (page: Page): Promise<void> =>
  page.evaluate(() => {
    window.__empty = [];
    const frame = (time: number): void => {
      window.__empty.push(performance.timeOrigin + time);
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });

/** Frames a second in the time that was watched, and the longest time without one, in ms. */
function rateOf(times: number[], from: number, to: number): { rate: number; longest: number } {
  const edges = [from, ...times, to];
  return { rate: (times.length * 1000) / (to - from), longest: Math.max(...edges.slice(1).map((t, i) => t - edges[i])) };
}

/**
 * Ticks that passed from the first frame to the last, as a share of those that the time between the frames should
 * bring. That goes by time and not by number of frames, so it holds at any refresh rate. After a pause no more ticks are
 * due than real play would run.
 */
function clockOf(frames: Grey['frames']): number {
  const due = frames.slice(1).reduce((sum, { at }, i) => sum + Math.min((at - frames[i].at) / 1000 / DT, MAX_TICKS_PER_FRAME), 0);
  return (frames.at(-1)!.tick - frames[0].tick) / due;
}

test('speed: at least 58 frames per second over 20 s, both windows open', async ({ context }) => {
  const errors = watchErrors(context);
  // The screen's own rate: an empty page in another Chrome, at the same time. Windows sometimes holds up all windows
  // at once, for up to a second when the screen is off. That is not the game's doing, so both must see it.
  const other = await chromium.launch({ channel: 'chrome', headless: false });
  try {
    const empty = await other.newPage();
    await watchEmpty(empty);
    const windows = await openGame(context);
    await setLag(windows, 100, 2);
    await press(windows, randomPlay((SECONDS + 10) * 60));
    await empty.waitForTimeout(2000);

    const from = Date.now();
    const to = from + SECONDS * 1000;
    const watched = (at: number): boolean => at >= from && at < to;
    await empty.waitForTimeout(SECONDS * 1000 + 500);
    const screen = rateOf((await empty.evaluate(() => window.__empty)).filter(watched), from, to);
    // The frames that the game itself played and drew, not those that the page could have had.
    const games = await Promise.all(
      windows.map(async (page) => {
        const frames = (await page.evaluate(() => window.__grey!.frames)).filter(({ at }) => watched(at));
        return { ...rateOf(frames.map(({ at }) => at), from, to), clock: clockOf(frames) };
      }),
    );

    const inWords = ({ rate, longest }: typeof screen): string => `${rate.toFixed(1)} a second, longest ${Math.round(longest)} ms`;
    const players = games.map((g, i) => `player ${i + 1} ${inWords(g)}, clock ${(100 * g.clock).toFixed(1)}%`);
    console.log(`frames: empty page ${inWords(screen)}; ${players.join('; ')}`);
    if (screen.longest > 100) console.log('The empty page stood still too: is the screen off or locked, or the computer busy?');
    for (const [i, { rate, clock }] of games.entries()) {
      expect(rate, `player ${i + 1}: frames a second`).toBeGreaterThanOrEqual((screen.rate * 58) / 60);
      expect(clock, `player ${i + 1}: game time that passed, as a share of real time`).toBeGreaterThanOrEqual(0.95);
    }
    for (const page of windows) expect(await page.evaluate(() => window.__grey!.stats.replayed)).toBeGreaterThan(0);
  } finally {
    await other.close();
  }
  expect(errors).toEqual([]);
});

test('speed: going from room to room takes no longer than any other frame', async ({ page }) => {
  // The whole chapter takes three minutes.
  test.setTimeout(330_000);
  const errors = watchErrors(page.context());
  await initSim();
  await page.addInitScript((script) => void (window.__script = script), throughChapter());
  await page.goto('/e2e/rooms/index.html');
  const last = crookedSteeple.rooms.length - 1;
  await page.waitForFunction((last) => window.__seen?.at(-1)?.pictures.every((room) => room === last), last, { timeout: 300_000 });
  // The light comes back.
  await page.waitForTimeout(1000);
  const seen = await page.evaluate(() => window.__seen);
  expect(await page.evaluate(() => window.__mismatches())).toEqual([0, 0]);

  const works = seen.slice(WARM).map(({ work }) => work);
  console.log(`frames of the slower of two games in one page: ${inWords(works)}`);
  for (let to = 1; to <= last; to++) {
    const first = seen.findIndex(({ worlds }) => worlds.some((room) => room >= to));
    const done = seen.findIndex(({ pictures }) => pictures.every((room) => room >= to));
    // The topple comes without a fade.
    expect(done).toBeGreaterThanOrEqual(first);
    // From the first world that changes to a few frames after the last picture does.
    const around = seen.slice(first, done + 5);
    const slowest = Math.max(...around.map(({ work }) => work));
    const longest = Math.max(...around.slice(1).map(({ at }, i) => at - around[i].at));
    console.log(`into room ${to}: ${around.length} frames, slowest ${slowest.toFixed(1)} ms of work, longest ${longest.toFixed(1)} ms apart`);
    // Half of a frame at 60 Hz.
    expect(slowest, `work in a frame on the way into room ${to}`).toBeLessThan(8);
  }
  expect(errors).toEqual([]);
});

test('speed: drawing takes less than 4 ms in every room', async ({ browser, baseURL }) => {
  test.setTimeout(300_000);
  for (const [i, room] of crookedSteeple.rooms.entries()) {
    const page = await browser.newPage({ baseURL, viewport: { width: 1920, height: 1080 } });
    await page.goto(`/e2e/look/index.html?room=${i + 1}`);
    await expect.poll(() => page.evaluate(() => Boolean(window.__look)), { timeout: 30_000 }).toBe(true);
    const times = await page.evaluate(async () => {
      const look = window.__look!;
      for (let goesOn = true, t = 0; goesOn && t < 960; t += 20) goesOn = await look.advance(20);
      return [...look.times];
    });
    const mean = times.reduce((a, b) => a + b, 0) / times.length;
    console.log(`${room.name}: drawing takes ${mean.toFixed(2)} ms on average`);
    expect(mean, room.name).toBeLessThan(4);
    await page.close();
  }
});

test('speed: the sound takes less than 0.3 ms of a frame', async ({ context }) => {
  const [wren] = await openGame(context);
  await wren.evaluate(async () => {
    const path = '/src/audio/sound.ts';
    const { Sound } = await import(/* @vite-ignore */ path);
    const spent = ((window as unknown as { __spent: number[] }).__spent = [] as number[]);
    let now = 0;
    for (const name of ['hear', 'frame']) {
      const real = Sound.prototype[name];
      Sound.prototype[name] = function (...args: unknown[]) {
        const from = performance.now();
        real.apply(this, args);
        now += performance.now() - from;
        if (name === 'frame') {
          spent.push(now);
          now = 0;
        }
      };
    }
  });
  for (const key of ['KeyD', 'KeyA', 'KeyD', 'KeyA'] as const) {
    await wren.keyboard.down(key);
    for (let i = 0; i < 3; i++) {
      await wren.keyboard.press('KeyW');
      await wren.waitForTimeout(500);
    }
    await wren.keyboard.up(key);
  }
  const spent = await wren.evaluate(() => (window as unknown as { __spent: number[] }).__spent);
  const mean = spent.reduce((a, b) => a + b, 0) / spent.length;
  const sorted = [...spent].sort((a, b) => a - b);
  console.log(`sound: ${mean.toFixed(3)} ms a frame, 99 in 100 under ${sorted[Math.floor(spent.length * 0.99)].toFixed(2)}, most ${sorted.at(-1)!.toFixed(2)}`);
  expect(spent.length).toBeGreaterThan(100);
  expect(mean).toBeLessThan(0.3);
});
