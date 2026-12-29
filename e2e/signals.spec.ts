import { expect, type Page } from '@playwright/test';
import type { Signs } from '../src/render/signalsArt';
import { tower } from '../src/sim/levels';
import { Btn } from '../src/sim/buttons';
import { press, tickOf } from './helpers';
import { expectReadable } from './looks';
import { click, expectSamePrints, makeRoom, meet, says, test, title, xOf } from './players';

declare global {
  interface Window {
    /** The first tick on which each word of the count was drawn. */
    __words: Record<string, number>;
    /** What the page takes for the gamepad that is plugged in. */
    __pad: { down: number[]; x: number } | null;
  }
}

const signs = (page: Page): Promise<Signs> => page.evaluate(() => window.__grey!.signs!);

test('a marker, an emote and a count are seen by both, and change nothing in the game', async ({ pages, network }) => {
  const [wren, bodkin] = pages;
  for (const page of pages) await network.join(page);
  await meet(pages);
  network.delayMs = 50;
  await expect.poll(() => tickOf(wren)).toBeGreaterThan(60);

  await wren.keyboard.press('q');
  const { spawns } = tower.rooms[0];
  for (const page of pages) await expect.poll(async () => (await signs(page)).marks[0]?.x).toBeCloseTo(spawns[0].x, 1);
  for (const page of pages) await expect.poll(async () => (await signs(page)).marks, { timeout: 5000 }).toEqual([]);
  // With the mouse: where it was put, seen from either side.
  const box = (await bodkin.locator('.stage').boundingBox())!;
  await bodkin.mouse.move(box.x + box.width * 0.8, box.y + box.height * 0.3, { steps: 3 });
  await bodkin.keyboard.press('q');
  for (const page of pages) await expect.poll(async () => (await signs(page)).marks[0]).toMatchObject({ who: 1 });
  const [mine, theirs] = [(await signs(bodkin)).marks[0], (await signs(wren)).marks[0]];
  expect(mine.x).toBeGreaterThan(spawns[1].x + 1);
  expect(theirs.x).toBeCloseTo(mine.x, 3);
  expect(theirs.y).toBeCloseTo(mine.y, 3);

  await bodkin.keyboard.press('4');
  for (const page of pages) await expect.poll(async () => (await signs(page)).emotes).toEqual([null, 'panic']);

  for (const page of pages) {
    await page.evaluate(() => {
      window.__words = {};
      const look = (): void => {
        const { signs, view } = window.__grey!;
        if (signs?.count) window.__words[signs.count] ??= view.tick;
        requestAnimationFrame(look);
      };
      look();
    });
  }
  await wren.keyboard.press('r');
  for (const page of pages) await expect.poll(() => page.evaluate(() => Object.keys(window.__words).sort()), { timeout: 10_000 }).toEqual(['1', '2', '3', 'GO!']);
  const [a, b] = await Promise.all(pages.map((page) => page.evaluate(() => window.__words['GO!'])));
  // A frame may run two or three ticks at once.
  expect(Math.abs(a - b)).toBeLessThanOrEqual(3);
  await expectSamePrints(pages);
});

test('the keys can be looked up in the lobby and are shown while Tab is held, and Tab still leads to the buttons of a card', async ({ pages }) => {
  const [wren, bodkin] = pages;
  await makeRoom(wren);
  await expect(says(wren, 'Talk without a microphone')).toBeHidden();
  await click(wren, 'Controls');
  await expect(says(wren, 'Talk without a microphone')).toBeVisible();
  await expect(says(wren, 'Trigger')).toBeVisible();
  await expectReadable(wren, 'lobby with controls');
  // They are wider than all else there, but push nothing aside.
  const heading = (await title(wren).boundingBox())!;
  expect(heading.x + heading.width / 2).toBeCloseTo(await wren.evaluate(() => document.body.clientWidth / 2), -1);
  await wren.keyboard.press('Escape');
  await expect(says(wren, 'Talk without a microphone')).toBeHidden();
  await click(wren, 'Back to start');
  await meet(pages);
  const help = wren.locator('.help');
  await expect(help).toBeHidden();
  await wren.keyboard.down('Tab');
  await expect(help).toBeVisible();
  await expect(help).toContainText('hold to glow');
  await expectReadable(wren, 'controls');
  await wren.keyboard.up('Tab');
  await expect(help).toBeHidden();

  await bodkin.goto('about:blank');
  await expect(says(wren, 'Lost your friend')).toBeVisible();
  await wren.keyboard.press('Tab');
  await expect(help).toBeHidden();
  await expect(wren.getByRole('button', { name: 'Back to start' })).toBeFocused();
});

test('the game can be played with a gamepad, and unplugging it lets go', async ({ pages }) => {
  const [wren, bodkin] = pages;
  await wren.addInitScript(() => {
    window.__pad = null;
    navigator.getGamepads = () => {
      if (!window.__pad) return [null];
      const { down, x } = window.__pad;
      const buttons = Array.from({ length: 17 }, (_, i) => ({ pressed: down.includes(i), touched: false, value: Number(down.includes(i)) }));
      return [{ connected: true, mapping: 'standard', axes: [x, 0, 0, 0], buttons } as unknown as Gamepad];
    };
  });
  await meet(pages);
  const hold = (down: number[], x = 0) => wren.evaluate((pad) => void (window.__pad = pad), { down, x });
  const x = tower.rooms[0].spawns[0].x;
  await hold([], -1);
  await expect.poll(() => xOf(bodkin, 0)).toBeLessThan(x - 0.3);
  await wren.evaluate(() => void (window.__pad = null));
  await expect.poll(() => wren.evaluate(() => window.__grey!.view.heroes[0].vel.x)).toBeCloseTo(0, 1);
  await hold([]);
  await wren.waitForTimeout(100);
  await hold([12]);
  await expect.poll(async () => (await signs(bodkin)).count).toBe('3');
  await hold([1]);
  await expect.poll(() => bodkin.evaluate(() => window.__grey!.view.heroes[0].glowing)).toBe(true);

  // What closes the menu does nothing in the game.
  await hold([]);
  await wren.evaluate(() => window.dispatchEvent(new Event('gamepadconnected')));
  const glowing = () => wren.evaluate(() => window.__grey!.view.heroes[0].glowing);
  await expect.poll(glowing).toBe(false);
  const y = await wren.evaluate(() => window.__grey!.view.heroes[0].pos.y);
  for (const button of [0, 1]) {
    await wren.waitForTimeout(100);
    await hold([9]);
    await expect(wren.locator('.menu')).toBeVisible();
    await hold([]);
    await wren.waitForTimeout(100);
    await hold([button]);
    await expect(wren.locator('.menu')).toBeHidden();
    for (let i = 0; i < 10; i++) {
      expect(await wren.evaluate(() => window.__grey!.view.heroes[0].pos.y), `button ${button}`).toBeCloseTo(y, 1);
      expect(await glowing()).toBe(false);
      await wren.waitForTimeout(30);
    }
    await hold([]);
  }
  await wren.waitForTimeout(100);
  await hold([1]);
  await expect.poll(glowing).toBe(true);
});

test('after four resets the crow shows the way, to both', async ({ pages }) => {
  await meet(pages);
  await expect.poll(() => tickOf(pages[0])).toBeGreaterThan(30);
  const once = [...Array.from({ length: 35 }, () => [Btn.Reset, Btn.Reset] as const), ...Array.from({ length: 5 }, () => [0, 0] as const)];
  const from = await press(pages, [...once, ...once, ...once]);
  for (const page of pages) await expect.poll(() => tickOf(page), { timeout: 20_000 }).toBeGreaterThan(from + 130);
  for (const page of pages) expect((await signs(page)).crow).toBe(false);
  await press(pages, once);
  for (const page of pages) await expect.poll(async () => (await signs(page)).crow, { timeout: 20_000 }).toBe(true);
  await expectSamePrints(pages);
});
