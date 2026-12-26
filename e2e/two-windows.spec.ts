import { expect, test, type Page } from '@playwright/test';
import { runScript, type Script } from '../src/app/testHook';
import { PRINT_EVERY } from '../src/net/tuning';
import { Btn } from '../src/sim/buttons';
import { greyRoom } from '../src/sim/room';
import { initSim } from '../src/sim/world';
import { solutions } from '../tests/sim/solutions';
import { expectConnected, openGame, press, printsOf, setLag, tickOf, watchErrors, type Windows } from './helpers';

declare global {
  interface Window {
    /** The latest tick told of in each message that this window sent its buttons in. */
    __sent: number[];
  }
}

/** Notes what the window really sends, past the lag simulator. */
const watchMessages = (page: Page): Promise<void> =>
  page.evaluate(() => {
    window.__sent = [];
    const { postMessage } = BroadcastChannel.prototype;
    BroadcastChannel.prototype.postMessage = function (m) {
      if (m.t === 'inputs') window.__sent.push(m.last);
      postMessage.call(this, m);
    };
  });

/** Ticks that no message was the first to tell of: theirs got lost. */
async function lostMessages(page: Page): Promise<number> {
  const sent = await page.evaluate(() => window.__sent);
  const ticks = new Set(sent);
  return Math.max(...sent) - Math.min(...sent) + 1 - ticks.size;
}

/** The fingerprints a world has that never had to guess. */
async function printsInNode(script: Script): Promise<[number, number][]> {
  await initSim();
  const prints: [number, number][] = [];
  runScript(script, (world, tick) => {
    if (tick % PRINT_EVERY === 0) prints.push([tick, world.fingerprint()]);
  });
  return prints;
}

test('two windows at 100 ms ping and 2% loss finish the bell lift, 0 mismatches', async ({ context }) => {
  const errors = watchErrors(context);
  const windows = await openGame(context);
  await setLag(windows, 100, 2);
  await Promise.all(windows.map(watchMessages));

  const script = [...solutions.crossGap, ...solutions.bellLift];
  const from = await press(windows, script);
  for (const page of windows) await expect(page.getByText('You made it!')).toBeVisible({ timeout: 40_000 });
  const end = from + script.length;
  // A second more, for the last buttons to be confirmed and compared.
  for (const page of windows) await expect.poll(() => tickOf(page)).toBeGreaterThan(end + 60);

  const idle = (ticks: number): Script => Array.from({ length: ticks }, () => [0, 0] as const);
  const expected = await printsInNode([...idle(from), ...script, ...idle(30)]);
  for (const [i, page] of windows.entries()) {
    const name = `player ${i + 1}`;
    const stats = await page.evaluate(() => window.__grey!.stats);
    const lost = await lostMessages(page);
    console.log(`${name}: ${stats.replayed} ticks replayed, ${stats.mismatches} mismatches, ${stats.stalls} stalls, ping ${Math.round(stats.pingMs)} ms, ${lost} messages lost`);
    expect(stats.mismatches, `${name}: mismatches`).toBe(0);
    // Without a mismatch, ticks are only run again after a wrong guess.
    expect(stats.replayed, `${name}: ticks replayed`).toBeGreaterThan(0);
    expect(stats.pingMs, `${name}: ping`).toBeGreaterThan(95);
    // About 25 at 2%. A pause can look like one or two.
    expect(lost, `${name}: messages lost`).toBeGreaterThanOrEqual(10);
    // Both windows, and a world that played the same buttons without lag, at the same confirmed ticks.
    const prints = (await printsOf(page)).filter(([tick]) => tick <= expected.at(-1)![0]);
    expect(prints, `${name}: fingerprints by tick`).toEqual(expected);
  }
  expect(errors).toEqual([]);
});

test('closing one window shows "Waiting for partner"; reopening restarts both', async ({ context }) => {
  const errors = watchErrors(context);
  const windows = await openGame(context);
  const walkRight: Script = Array.from({ length: 60 }, () => [Btn.Right, Btn.Right] as const);

  // First player 2's window is closed, then player 1's, which had opened the other.
  for (const gone of [1, 0] as const) {
    const stays = windows[gone === 0 ? 1 : 0];
    const from = await press(windows, walkRight);
    for (const page of windows) {
      await expect.poll(() => tickOf(page)).toBeGreaterThan(from + 60);
      // As far as the first step up.
      expect(await metresFromStart(page)).toBeGreaterThan(2);
    }

    await windows[gone].close();
    await expect(stays.locator('#waiting')).toBeVisible();
    await expect(stays.locator('#waiting')).toContainText('Waiting for partner');
    await expect(stays.locator('#status')).toHaveText('Waiting for partner');
    const stoppedAt = await tickOf(stays);
    await stays.waitForTimeout(500);
    expect(await tickOf(stays), 'nobody plays on alone').toBe(stoppedAt);

    [windows[gone]] = await Promise.all([context.waitForEvent('page'), stays.locator('#open-partner').click()]);
    await expectConnected(windows);
    for (const page of windows) {
      await expect(page.locator('#waiting')).toBeHidden();
      expect(await tickOf(page), 'both start again from tick 0').toBeLessThan(stoppedAt);
      expect(await metresFromStart(page)).toBeLessThan(0.1);
    }
    await expectSamePrints(windows);
  }
  expect(errors).toEqual([]);
});

const metresFromStart = async (page: Page): Promise<number> => {
  const { heroes } = await page.evaluate(() => window.__grey!.view);
  return Math.max(...heroes.map(({ pos }, i) => Math.hypot(pos.x - greyRoom.spawns[i].x, pos.y - greyRoom.spawns[i].y)));
};

/** Both have come to the same fingerprints in the run they are in now. */
async function expectSamePrints(windows: Windows): Promise<void> {
  for (const page of windows) await expect.poll(async () => (await printsOf(page)).length).toBeGreaterThanOrEqual(2);
  const [wren, bodkin] = await Promise.all(windows.map(printsOf));
  expect(wren.slice(0, 2)).toEqual(bodkin.slice(0, 2));
}
