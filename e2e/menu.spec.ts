import { expect, test as base, type Page } from '@playwright/test';
import type {} from '../src/app/testHook';
import { tower } from '../src/sim/levels';
import { Btn } from '../src/sim/buttons';
import { initSim } from '../src/sim/world';
import { throughPart, throughStorm, WAITED } from '../tests/sim/rooms/throughTower';
import { watchErrors } from './helpers';
import { expectReadable } from './looks';
import { click, says, title, xOf } from './players';

const test = base.extend<{
  /** What is expected to go wrong, as part of the message. All else must not. */
  allowed: string[];
}>({
  allowed: async ({}, use) => use([]),
  page: async ({ page, context, allowed }, use) => {
    const errors = watchErrors(context);
    await use(page);
    expect(errors.filter((e) => !allowed.some((part) => e.includes(part)))).toEqual([]);
  },
});

const LAST = tower.rooms.length - 1;
const roomOf = (page: Page): Promise<number> => page.evaluate(() => window.__grey!.view.room);
const tickOf = (page: Page): Promise<number> => page.evaluate(() => window.__grey!.view.tick);
const inBackground = (page: Page): Promise<boolean> => page.evaluate(() => window.__grey!.scene.calm);

/** Opens the game for two at one keyboard, in this room. */
async function playHere(page: Page, room = 0): Promise<void> {
  await page.addInitScript(
    ([key, room]) => void (localStorage.getItem(key) ?? localStorage.setItem(key, room)),
    [`strange-turn-room-${tower.id}-one-keyboard`, String(room)] as const,
  );
  await page.goto('/');
  await click(page, 'Play on one keyboard');
  await click(page, room ? 'Go on where you were' : 'Start');
  await expect.poll(() => page.evaluate(() => window.__grey?.view.tick ?? 0), { timeout: 30_000 }).toBeGreaterThan(60);
}

/** The least contrast of a text with the painting behind it, which `expectReadable` can't see. */
async function leastOnPainting(page: Page, selector: string): Promise<number> {
  const text = page.locator(selector);
  const color = await text.evaluate((e) => getComputedStyle(e).color.match(/\d+/g)!.map(Number));
  await text.evaluate((e) => void (e.style.color = 'transparent'));
  const shot = (await text.screenshot()).toString('base64');
  await text.evaluate((e) => void (e.style.color = ''));
  return page.evaluate(
    async ([shot, color]) => {
      const image = new Image();
      image.src = `data:image/png;base64,${shot}`;
      await image.decode();
      const canvas = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
      canvas.drawImage(image, 0, 0);
      const { data } = canvas.getImageData(0, 0, image.width, image.height);
      const light = (rgb: ArrayLike<number>): number => {
        const [r, g, b] = [0, 1, 2].map((i) => (rgb[i] / 255 <= 0.04045 ? rgb[i] / 255 / 12.92 : ((rgb[i] / 255 + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      let most = 0;
      for (let i = 0; i < data.length; i += 4) most = Math.max(most, light(data.subarray(i, i + 3)));
      return (light(color) + 0.05) / (most + 0.05);
    },
    [shot, color] as const,
  );
}

/** Has both press a script from soon on. */
async function press(page: Page, script: ReturnType<typeof throughPart>, at?: number): Promise<void> {
  await page.evaluate(([s, at]) => window.__grey!.press(s, at ?? window.__grey!.view.tick + 30), [script, at] as const);
}

test('one keyboard: both heroes move at the same time and can finish First Steps', async ({ page }) => {
  await initSim();
  await playHere(page, 1);
  const [wren, bodkin] = [await xOf(page, 0), await xOf(page, 1)];
  await page.keyboard.down('KeyD');
  await page.keyboard.down('ArrowRight');
  await expect.poll(() => xOf(page, 0)).toBeGreaterThan(wren + 0.7);
  await expect.poll(() => xOf(page, 1)).toBeGreaterThan(bodkin + 0.7);
  await page.keyboard.up('KeyD');
  await page.keyboard.up('ArrowRight');

  // One key starts the room again for both.
  await page.keyboard.down('Backspace');
  await expect.poll(() => xOf(page, 0)).toBeCloseTo(wren, 1);
  await page.keyboard.up('Backspace');
  await page.waitForTimeout(700);
  await press(page, throughPart(1));
  await expect.poll(() => roomOf(page), { timeout: 60_000 }).toBe(2);
  // They go on from there next time.
  await page.reload();
  await click(page, 'Play on one keyboard');
  await click(page, 'Go on where you were');
  await expect.poll(() => page.evaluate(() => window.__grey?.view.room), { timeout: 30_000 }).toBe(2);
});

test.describe('without a part of the game', () => {
  test.use({ allowed: [['ERR_FAILED', 'Failed to fetch dynamically imported module'], { scope: 'test' }] });

  test('refreshing the page helps', async ({ page }) => {
    await page.route('**/localGame*', (route) => route.abort());
    await page.goto('/');
    await click(page, 'Play on one keyboard');
    await click(page, 'Start');
    await expect(page.getByRole('heading', { name: 'The game could not be loaded' })).toBeVisible();
    await page.unroute('**/localGame*');
    await click(page, 'Refresh the page');
    await click(page, 'Play on one keyboard');
    await click(page, 'Start');
    await expect.poll(() => page.evaluate(() => window.__grey?.view.room), { timeout: 30_000 }).toBe(0);
  });
});

test('only a phone is told that the game needs a computer', async ({ browser, page }) => {
  const words = 'You need a computer for this';
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Play together' })).toBeVisible();
  await expect(page.getByText(words)).toBeHidden();
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const there = await phone.newPage();
  for (const path of ['/', '/r/BCDFGH']) {
    await there.goto(new URL(path, page.url()).href);
    await expect(there.getByText(words)).toBeVisible();
  }
  await phone.close();
});

test('settings survive a reload and take effect without one', async ({ page }) => {
  await playHere(page);
  expect(await inBackground(page)).toBe(false);
  await page.keyboard.press('Escape');
  await click(page, 'Settings');
  await page.getByLabel('Calm camera').check();
  await page.getByLabel('Music').fill('20');
  expect(await inBackground(page)).toBe(true);
  await expectReadable(page, 'settings over the game');
  await page.reload();
  await click(page, 'Settings');
  await expect(page.getByLabel('Calm camera')).toBeChecked();
  await expect(page.getByLabel('Music')).toHaveValue('20');
  await expect(page.getByLabel('Sounds')).toHaveValue('80');
});

test('the heroes can be given other names, before a game and in the middle of one', async ({ page }) => {
  await page.goto('/');
  await click(page, 'Settings');
  await page.getByLabel('Name of Wren').pressSequentially('  Mia  Lou ');
  await page.getByLabel('Name of Bodkin').pressSequentially('Bartholomew the Third');
  await expectReadable(page, 'settings with names');
  await click(page, 'Done');
  await click(page, 'Play on one keyboard');
  await expect(page.getByRole('heading', { name: 'Mia Lou' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Bartholomew' })).toBeVisible();
  await click(page, 'Start');
  await expect.poll(() => page.evaluate(() => window.__grey?.view.tick ?? 0), { timeout: 30_000 }).toBeGreaterThan(60);
  await expect(says(page, 'Mia Lou and Bartholomew')).toBeVisible();

  await page.keyboard.press('Escape');
  await click(page, 'Settings');
  const name = page.getByLabel('Name of Wren');
  await expect(name).toHaveValue('Mia Lou');
  // The letter M turns the sound off elsewhere.
  await name.fill('');
  await name.pressSequentially('mimi');
  await expect(page.getByLabel('No sound at all')).not.toBeChecked();
  await page.getByLabel('Name of Bodkin').fill('');
  await click(page, 'Done');
  await page.keyboard.press('Escape');
  await expect(says(page, 'mimi and Bodkin')).toBeVisible();
  await page.reload();
  await click(page, 'Settings');
  await expect(name).toHaveValue('mimi');
});

test('changed keys are used and shown in the controls card', async ({ page }) => {
  await page.goto('/');
  await click(page, 'Settings');
  await click(page, 'Change keys');
  await expectReadable(page, 'keys');
  const right = page.getByRole('button', { name: 'One keyboard: Wren, go right' });
  await right.click();
  await expect(right).toHaveText('Press a key');
  await page.keyboard.press('ArrowUp');
  await expect(says(page, 'is already Bodkin’s “jump”')).toBeVisible();
  await right.click();
  await page.keyboard.press('F5');
  await expect(says(page, 'F5 is used for something else')).toBeVisible();
  await right.click();
  await page.keyboard.press('KeyG');
  await expect(right).toHaveText('G');
  await click(page, 'Done');
  await click(page, 'Done');

  await click(page, 'Play on one keyboard');
  await expect(page.locator('.player.wren dl')).toContainText('G');
  await click(page, 'Start');
  await expect.poll(() => page.evaluate(() => window.__grey?.view.tick ?? 0), { timeout: 30_000 }).toBeGreaterThan(60);
  const from = await xOf(page, 0);
  await page.keyboard.down('KeyG');
  await expect.poll(() => xOf(page, 0)).toBeGreaterThan(from + 0.7);
  await page.keyboard.up('KeyG');
  await page.keyboard.down('Tab');
  await expect(page.locator('.help')).toContainText('G');
  await page.keyboard.up('Tab');

  // Back to what they were, in the middle of the game.
  await page.keyboard.press('Escape');
  await click(page, 'Settings');
  await click(page, 'Change keys');
  await click(page, 'Reset to defaults');
  for (let i = 0; i < 3; i++) await page.keyboard.press('Escape');
  await expect(page.locator('.menu')).toBeHidden();
  await expect(page.locator('.keys .wren')).not.toContainText('G');
  const now = await xOf(page, 0);
  await page.keyboard.down('KeyD');
  await expect.poll(() => xOf(page, 0)).toBeGreaterThan(now + 0.3);
  await page.keyboard.up('KeyD');
});

test('the menus work by keyboard alone, and Escape stops the game for both', async ({ page }) => {
  const focused = (): Promise<string> => page.evaluate(() => (document.activeElement as HTMLElement).innerText);
  await page.goto('/');
  await expect(title(page)).toHaveText('Strange Turn Of Events');
  await expectReadable(page, 'title');
  await page.keyboard.press('ArrowDown');
  expect(await focused()).toContain('Play together');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(title(page)).toHaveText('One keyboard, two heroes');
  await expectReadable(page, 'one keyboard');
  await page.keyboard.press('Escape');
  await expect(title(page)).toHaveText('Strange Turn Of Events');
  // Back at the button that led there.
  expect(await focused()).toContain('Play on one keyboard');
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowDown');
  expect(await focused()).toBe('Start');
  await page.keyboard.press('Enter');
  await expect.poll(() => page.evaluate(() => window.__grey?.view.tick ?? 0), { timeout: 30_000 }).toBeGreaterThan(60);

  await page.keyboard.press('Escape');
  expect(await focused()).toBe('Continue');
  await expectReadable(page, 'menu');
  const stood = await tickOf(page);
  await page.waitForTimeout(400);
  expect(await tickOf(page)).toBe(stood);
  // Neither does a key of the game do anything there.
  await page.keyboard.press('KeyD');
  await page.keyboard.press('Enter');
  await expect.poll(() => tickOf(page)).toBeGreaterThan(stood);

  // The room again.
  const from = await xOf(page, 0);
  await page.keyboard.down('KeyD');
  await expect.poll(() => xOf(page, 0)).toBeGreaterThan(from + 1);
  await page.keyboard.up('KeyD');
  await page.keyboard.press('Escape');
  await page.keyboard.press('ArrowDown');
  expect(await focused()).toBe('Restart room');
  await page.keyboard.press('Enter');
  await expect.poll(() => xOf(page, 0)).toBeCloseTo(from, 1);

  await page.keyboard.press('Escape');
  await page.keyboard.press('ArrowUp');
  expect(await focused()).toBe('Leave the game');
  await page.keyboard.press('Enter');
  await expect(title(page)).toHaveText('Strange Turn Of Events');
});

test('nothing goes on behind a menu that was opened while the game was made, nor in a window without the focus', async ({ page }) => {
  await page.addInitScript(() => {
    // As soon as there is a place for the picture.
    const watching = new MutationObserver(() => {
      if (!document.querySelector('.stage')) return;
      watching.disconnect();
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape' }));
    });
    watching.observe(document, { childList: true, subtree: true });
  });
  await page.goto('/');
  await click(page, 'Play on one keyboard');
  await click(page, 'Start');
  await expect(title(page)).toHaveText('Paused');
  await expect.poll(() => page.evaluate(() => window.__grey !== undefined), { timeout: 30_000 }).toBe(true);
  await page.waitForTimeout(700);
  expect(await tickOf(page)).toBe(0);
  await click(page, 'Continue');
  await expect.poll(() => tickOf(page)).toBeGreaterThan(20);

  await page.evaluate(() => void (document.hasFocus = () => false));
  await expect(says(page, 'Click here to play')).toBeVisible();
  const stood = await tickOf(page);
  await page.waitForTimeout(700);
  expect(await tickOf(page)).toBe(stood);
  await page.evaluate(() => void (document.hasFocus = () => true));
  await expect.poll(() => tickOf(page)).toBeGreaterThan(stood + 10);
});

test('in small windows the ending can be scrolled to its buttons, and the first page stands out from the moon', async ({ browser, baseURL }) => {
  const page = await browser.newPage({ baseURL, viewport: { width: 683, height: 384 } });
  await page.goto('/');
  await expect(title(page)).toHaveText('Strange Turn Of Events');
  for (const [width, height] of [[600, 900], [390, 700]]) {
    await page.setViewportSize({ width, height });
    expect(await leastOnPainting(page, '.start > .about'), `${width} x ${height}`).toBeGreaterThan(4.5);
  }
  await page.setViewportSize({ width: 683, height: 384 });
  await page.evaluate(async () => {
    const { Overlay } = (await import('/src/ui/overlay.ts' as string)) as typeof import('../src/ui/overlay');
    const overlay = new Overlay(0, { again: () => {}, leave: () => {} });
    const place = document.getElementById('page')!;
    place.className = 'playing';
    place.replaceChildren(overlay.root);
    overlay.show({ kind: 'won', again: false, tale: { seconds: 1466, falls: 17, dragged: [46, 113] } });
  });
  const again = page.getByRole('button', { name: 'Play again' });
  await page.locator('.card.won').hover();
  await page.mouse.wheel(0, 2000);
  await expect(again).toBeInViewport({ ratio: 1 });
  await page.close();
});

test('one keyboard: the counter goes up with them, a lantern of their own is a place to come back to, and marks stay', async ({ page }) => {
  test.setTimeout(150_000);
  await initSim();
  await playHere(page, 2);
  const climb = page.locator('.climb');
  await expect(climb).toContainText('Lanterns: 2. To light one');
  await expect(page.locator('.height .now')).toHaveText('0 m');
  // As far as the first ledges.
  await press(page, throughPart(2).slice(0, 900));
  await expect.poll(async () => parseInt(await page.locator('.height .now').innerText()), { timeout: 30_000 }).toBeGreaterThan(3);
  await page.waitForTimeout(12_000);
  const best = parseInt((await climb.innerText()).match(/Best (\d+) m/)![1]);
  expect(best).toBeGreaterThan(3);
  await page.keyboard.down('Backspace');
  // Back where they came in, side by side.
  for (const i of [0, 1] as const) await expect.poll(() => xOf(page, i)).toBeCloseTo(tower.rooms[2].spawns[i].x, 1);
  await page.keyboard.up('Backspace');
  // Side by side on the floor, both powers: then there is one.
  await page.waitForTimeout(500);
  await press(page, Array.from({ length: 150 }, () => [Btn.Skill, Btn.Skill] as [number, number]));
  await expect(climb).toContainText('Lanterns: 1', { timeout: 10_000 });
  await expect(climb).not.toContainText('To light one');
  await page.reload();
  await click(page, 'Play on one keyboard');
  await click(page, 'Go on where you were');
  await expect(page.locator('.climb')).toContainText(`Best ${best} m`, { timeout: 30_000 });
});

test('one keyboard: the way that was chosen on the first page is told before the start, and played', async ({ page }) => {
  await page.goto('/');
  await click(page, 'Helping hand');
  await click(page, 'Play on one keyboard');
  await expect(says(page, 'Helping hand: ')).toBeVisible();
  await expectReadable(page, 'one keyboard');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__grey?.view.way), { timeout: 30_000 }).toBe('helping');
});

test('the ending shows after the last room and Play again starts over for both', async ({ page }) => {
  // The storm alone takes five minutes, for a pair that makes no mistake.
  test.setTimeout(560_000);
  await initSim();
  const script = throughStorm();
  await playHere(page, LAST);
  await press(page, script, WAITED);
  await expect(says(page, 'You made it!')).toBeVisible({ timeout: 450_000 });
  await expect(page.locator('.ending dl')).toContainText(/Time\s*\d:\d\d/);
  await expect(page.locator('.ending dl')).toContainText(/Bodkin pulled Wren \d+ metres?\. Wren pulled Bodkin \d+ metres?\./);
  await expectReadable(page, 'ending');
  await click(page, 'Play again');
  await expect.poll(() => roomOf(page)).toBe(0);
  await expect(says(page, 'You made it!')).toBeHidden();
  await page.waitForTimeout(500);
  expect(await xOf(page, 0)).toBeCloseTo(tower.rooms[0].spawns[0].x, 1);
});

test('the frame that goes into another room takes at most 8 ms more than others', async ({ page }) => {
  await initSim();
  await playHere(page, 0);
  for (const room of [0, 1]) {
    await press(page, throughPart(room));
    await expect.poll(() => roomOf(page), { timeout: 60_000 }).toBe(room + 1);
    await page.waitForTimeout(1500);
  }
  const { changes, draws } = await page.evaluate(() => ({ changes: [...window.__grey!.changes], draws: [...window.__grey!.draws] }));
  const mean = draws.reduce((a, b) => a + b, 0) / draws.length;
  console.log(`room changes ${changes.map((ms) => ms.toFixed(1))} ms, drawing ${mean.toFixed(2)} ms on average`);
  // The first one is the game's own beginning.
  expect(changes).toHaveLength(3);
  for (const ms of changes.slice(1)) expect(ms - mean, 'on top of the drawing').toBeLessThan(8);
});
