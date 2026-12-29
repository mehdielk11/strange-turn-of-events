import { expect, test } from '@playwright/test';
import { runScript, type Script } from '../src/app/testHook';
import { Btn } from '../src/sim/buttons';
import { tower } from '../src/sim/levels';
import { greyRoom } from '../src/sim/levels/grey';
import { EXIT_TICKS, RESET_TICKS, TUG_SLIDE_TICKS } from '../src/sim/tuning';
import { initSim } from '../src/sim/world';
import { solutions } from '../tests/sim/solutions';
import { throughTower } from '../tests/sim/rooms/throughTower';
import { randomPlay } from './helpers';

const STEPS = 10_000;
/** Steps between two fingerprints. */
const EVERY = 500;

// The room is finished once both have stood in the exit for a while.
const stay: Script = Array.from({ length: EXIT_TICKS }, () => [0, 0] as const);
const solved = [...solutions.crossGap, ...solutions.bellLift, ...stay];
const script: Script = [...solved, ...randomPlay(STEPS - solved.length)];

test('10,000 recorded steps give the same fingerprint in two Chrome windows and in Node', async ({ browser, baseURL }) => {
  await initSim();
  const inNode: number[] = [];
  const seen = { skill: 0, brace: 0, tug: 0, fall: 0, reset: 0, win: 0 };
  const last = runScript(script, (world, tick) => {
    if (tick % EVERY === 0) inNode.push(world.fingerprint());
    const { heroes, finished } = world.view();
    const state = world['state'];
    if (heroes[1].heavy) seen.skill++;
    if (heroes.some((h) => h.bracing)) seen.brace++;
    if (state.heroes.some((h) => h.slide === TUG_SLIDE_TICKS)) seen.tug++;
    if (heroes.some((h) => h.pos.y < greyRoom.fallY)) seen.fall++;
    if (state.resetTicks === RESET_TICKS) seen.reset++;
    if (finished) seen.win++;
  });
  console.log('10,000 steps, steps with:', JSON.stringify(seen), 'fingerprint', last);
  for (const [what, times] of Object.entries(seen)) expect(times, `steps with a ${what}`).toBeGreaterThan(0);
  expect(new Set(inNode).size, 'different fingerprints').toBe(STEPS / EVERY);

  // Two contexts, so two windows that do not play with each other, each with a physics engine of its own.
  const inChrome = await Promise.all(
    [1, 2].map(async (player) => {
      const page = await (await browser.newContext({ baseURL, viewport: null })).newPage();
      await page.goto(`/grey.html?p=${player}`);
      await page.waitForFunction(() => window.__grey);
      return page.evaluate(
        ([steps, every]) => {
          const prints: number[] = [];
          const last = window.__grey!.run(steps, (world, tick) => {
            if (tick % every === 0) prints.push(world.fingerprint());
          });
          return { prints, last };
        },
        [script, EVERY] as const,
      );
    }),
  );

  const outcome = inChrome.map(({ prints }) => {
    const at = inNode.findIndex((print, i) => print !== prints[i]);
    return at < 0 ? 'same as Node' : `differs from Node, beginning between steps ${at * EVERY} and ${(at + 1) * EVERY}`;
  });
  expect(outcome).toEqual(['same as Node', 'same as Node']);
  expect(inChrome.map((c) => c.last)).toEqual([last, last]);
});

test('a chapter played from room to room gives the same fingerprints in Chrome and in Node', async ({ page }) => {
  // More than half an hour of play.
  test.setTimeout(400_000);
  await initSim();
  const { rooms } = tower;
  // Twice, with a new start in between: that takes both back to the first room.
  const again: Script = Array.from({ length: 2 * RESET_TICKS }, (_, i) => (i < RESET_TICKS ? [Btn.Reset, Btn.Reset] : [0, 0]));
  const twice: Script = [...throughTower(), ...again, ...throughTower()];
  const inNode: number[] = [];
  const visited: number[] = [];
  let ends = 0;
  runScript(
    twice,
    (world, tick) => {
      const { room, finishedAt } = world.view();
      if (visited.at(-1) !== room) visited.push(room);
      if (finishedAt === tick) ends++;
      if (tick % 50 === 0) inNode.push(world.fingerprint());
    },
    rooms,
  );
  const all = rooms.map((_, i) => i);
  expect(visited).toEqual([...all, ...all]);
  expect(ends).toBe(2);
  await page.goto('/grey.html?p=1');
  await page.waitForFunction(() => window.__grey);
  const inChrome = await page.evaluate((script) => {
    const prints: number[] = [];
    window.__grey!.run(script, (world, tick) => void (tick % 50 === 0 && prints.push(world.fingerprint())), window.__grey!.chapter);
    return prints;
  }, twice);
  expect(inChrome).toEqual(inNode);
});
