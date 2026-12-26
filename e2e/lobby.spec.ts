import { expect, test as base, type BrowserContext, type Page } from '@playwright/test';
import type {} from '../src/app/testHook';
import { greyRoom } from '../src/sim/room';
import { solutions } from '../tests/sim/solutions';
import { expectConnected, openGame, press, printsOf, tickOf, watchErrors, type Windows } from './helpers';
import { expectReadable, look } from './looks';
import { Network } from './network';
import { OwnChrome } from './ownChrome';

/** The room server lets one address make 10 rooms a minute. So every check comes from an address of its own. */
let visitors = 0;
const address = (worker: number): string => `198.18.${worker}.${++visitors}`;

declare global {
  interface Window {
    /** Every number that a countdown has shown. */
    __counts: string[];
    /** What the page put on the clipboard, which here is not the computer's own: that is not for a check to change. */
    __copied: string;
  }
}

type Fixtures = {
  /** Two players, each with a window of their own and no page yet. */
  pages: Windows;
  /** Another person's browser. */
  stranger: BrowserContext;
  network: Network;
  /** What is expected to go wrong, as part of the message. All else must not. */
  allowed: string[];
  open: () => Promise<BrowserContext>;
};
const test = base.extend<Fixtures>({
  allowed: async ({}, use) => use([]),
  open: async ({ browser, baseURL, permissions, allowed }, use, { workerIndex }) => {
    const contexts: BrowserContext[] = [];
    const errors: string[][] = [];
    await use(async () => {
      const extraHTTPHeaders = { 'CF-Connecting-IP': address(workerIndex) };
      const context = await browser.newContext({ baseURL, viewport: null, extraHTTPHeaders, permissions });
      await context.addInitScript(() => {
        if (navigator.clipboard) navigator.clipboard.writeText = async (text) => void (window.__copied = text);
      });
      contexts.push(context);
      errors.push(watchErrors(context));
      return context;
    });
    expect(errors.flat().filter((e) => !allowed.some((part) => e.includes(part)))).toEqual([]);
    for (const context of contexts) await context.close();
  },
  pages: async ({ open }, use) => use([await (await open()).newPage(), await (await open()).newPage()]),
  stranger: async ({ open }, use) => use(await open()),
  network: async ({}, use) => {
    const network = new Network();
    await use(network);
    await network.close();
  },
});

const click = (page: Page, name: string): Promise<void> => page.getByRole('button', { name }).click();
/** What is on the page to be seen, without what only screen readers are told. */
const says = (page: Page, words: string) => page.locator('#page').getByText(words);
const title = (page: Page) => page.getByRole('heading', { level: 1 });
const isPlaying = (page: Page) => expect.poll(() => page.evaluate(() => window.__grey?.session.status), { timeout: 20_000 }).toBe('playing');

/** One makes a room; the link is what the other gets sent. */
async function makeRoom(page: Page): Promise<string> {
  await page.goto('/');
  await click(page, 'Play together');
  await expect(title(page)).toHaveText('Waiting for your friend');
  return page.getByLabel('Send your friend this link').inputValue();
}

/** The first page is Wren's, who made the room, and the second Bodkin's. Both play. */
async function meet(pages: Windows): Promise<string> {
  const link = await makeRoom(pages[0]);
  await pages[1].goto(link);
  await click(pages[1], 'Join');
  await getReady(pages);
  return link;
}

async function getReady(pages: Windows): Promise<void> {
  await click(pages[0], 'Wren');
  await click(pages[1], 'Bodkin');
  for (const page of pages) await click(page, 'Ready');
  for (const page of pages) await isPlaying(page);
}

const xOf = (page: Page, hero: 0 | 1): Promise<number> => page.evaluate((hero) => window.__grey!.view.heroes[hero].pos.x, hero);

/** Both have come to the same fingerprints, and in the same game. */
async function expectSamePrints(pages: Windows, least = 2): Promise<void> {
  for (const page of pages) await expect.poll(async () => (await printsOf(page)).length).toBeGreaterThanOrEqual(least);
  const [wren, bodkin] = await Promise.all(pages.map(printsOf));
  const both = Math.min(wren.length, bodkin.length);
  expect(wren.slice(0, both)).toEqual(bodkin.slice(0, both));
  for (const page of pages) expect(await page.evaluate(() => window.__grey!.stats.mismatches)).toBe(0);
}

/** Moves the focus on with Tab until it is on this, as somebody without a mouse does. It must show where it is. */
async function tabTo(page: Page, name: string): Promise<void> {
  const seen: string[] = [];
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab');
    const { label, ring } = await page.evaluate(() => {
      const e = document.activeElement as HTMLElement;
      const { outlineStyle, outlineWidth } = getComputedStyle(e);
      return { label: e.innerText || (e as HTMLInputElement).labels?.[0]?.innerText || '', ring: outlineStyle !== 'none' && parseFloat(outlineWidth) >= 2 };
    });
    expect(ring, `the focus shows on ${label}`).toBe(true);
    seen.push(label);
    if (label.includes(name)) return;
  }
  throw new Error(`Tab never came to ${name}, only to ${seen}`);
}

test('create, copy link, join, choose heroes, ready, play: under 60 s and by keyboard alone', async ({ pages }) => {
  const [wren, bodkin] = pages;
  const from = Date.now();
  await wren.goto('/');
  await expectReadable(wren, 'start');
  await tabTo(wren, 'Play together');
  await wren.keyboard.press('Enter');
  await expect(title(wren)).toHaveText('Waiting for your friend');
  await expect(wren).toHaveURL(/\/r\/[A-Z0-9]{6}$/);
  await tabTo(wren, 'Copy link');
  await wren.keyboard.press('Enter');
  await expect(says(wren, 'Copied')).toBeVisible();
  await expectReadable(wren, 'alone in the lobby');
  const link = await wren.evaluate(() => window.__copied);
  expect(link).toBe(wren.url());

  await bodkin.goto(link);
  await expectReadable(bodkin, 'join');
  await tabTo(bodkin, 'Join');
  await bodkin.keyboard.press('Enter');
  await expect(title(wren)).toHaveText('Your friend is here. Choose your hero');
  await expect(wren).toHaveTitle(/^Your friend is here/);
  // Whoever is first gets the hero; the other sees whose it is.
  await tabTo(wren, 'Wren');
  await wren.keyboard.press('Space');
  await expect(wren.getByRole('button', { name: 'Wren' })).toHaveAttribute('aria-pressed', 'true');
  const taken = bodkin.getByRole('button', { name: 'Wren' });
  await expect(taken).toContainText('Your friend');
  await expect(taken).toHaveAttribute('aria-disabled', 'true');
  await tabTo(bodkin, 'Bodkin');
  await bodkin.keyboard.press('Enter');
  await expect(title(wren)).toHaveText('Press Ready when you are');
  await expectReadable(wren, 'heroes chosen');
  for (const page of [wren, bodkin]) {
    await tabTo(page, 'Ready');
    await page.keyboard.press('Enter');
  }
  for (const page of pages) await isPlaying(page);
  const took = Date.now() - from;
  console.log(`from the first page to playing: ${took} ms`);
  expect(took).toBeLessThan(60_000);

  await expectReadable(wren, 'the game');
  const picture = (await wren.locator('.stage').boundingBox())!;
  // The window's width is given in whole pixels.
  expect(Math.round(picture.width)).toBe(await wren.evaluate(() => innerWidth));
  // Each has the whole keyboard, and moves the own hero alone.
  await expect(says(wren, 'You are Wren')).toBeVisible();
  await expect(says(bodkin, 'You are Bodkin')).toBeVisible();
  const [w, b] = greyRoom.spawns.map(({ x }) => x);
  await bodkin.keyboard.down('ArrowRight');
  await expect.poll(() => xOf(wren, 1)).toBeGreaterThan(b + 1);
  await bodkin.keyboard.up('ArrowRight');
  expect(Math.abs((await xOf(bodkin, 0)) - w)).toBeLessThan(0.1);
  await wren.keyboard.down('d');
  await expect.poll(() => xOf(bodkin, 0)).toBeGreaterThan(w + 0.5);
  await wren.keyboard.up('d');
  await wren.keyboard.down('Space');
  await expect.poll(() => bodkin.evaluate(() => window.__grey!.view.heroes[0].pos.y)).toBeGreaterThan(1);
  await wren.keyboard.up('Space');
  await expectSamePrints(pages);
});

test('opening the link takes no seat and asks the server for nothing until Join is pressed', async ({ pages, stranger }) => {
  const link = await makeRoom(pages[0]);
  const asked: string[] = [];
  const watch = (page: Page): void => {
    page.on('websocket', (socket) => asked.push(socket.url()));
    page.on('request', (request) => /\/api\//.test(request.url()) && asked.push(request.url()));
  };
  // Two of them, as a chat program's preview for each of the two who write: were they to take seats, the room would be full.
  for (let i = 0; i < 2; i++) {
    const preview = await stranger.newPage();
    watch(preview);
    await preview.goto(link);
    await expect(preview.getByRole('button', { name: 'Join' })).toBeVisible();
  }
  await pages[0].waitForTimeout(3000);
  expect(asked).toEqual([]);
  await expect(title(pages[0])).toHaveText('Waiting for your friend');
  await pages[1].goto(link);
  await click(pages[1], 'Join');
  await expect(title(pages[1])).toHaveText('Your friend is here. Choose your hero');
});

test('a third visitor is told the room is full', async ({ pages, stranger }) => {
  const link = await makeRoom(pages[0]);
  await pages[1].goto(link);
  await click(pages[1], 'Join');
  await expect(title(pages[0])).toHaveText('Your friend is here. Choose your hero');
  const third = await stranger.newPage();
  await third.goto(link);
  await click(third, 'Join');
  await expect(title(third)).toHaveText('This room is full');
  await expectReadable(third, 'room full');
  // Once there is a place again, trying again is enough.
  await click(pages[1], 'Back to start');
  await expect(pages[1].getByRole('button', { name: 'Play together' })).toBeVisible();
  await expect(title(pages[0])).toHaveText('Waiting for your friend');
  await click(third, 'Try again');
  await expect(title(third)).toHaveText('Your friend is here. Choose your hero');
});

test('an unknown code shows a message and a way back', async ({ pages: [page] }) => {
  const asked: string[] = [];
  page.on('websocket', (socket) => asked.push(socket.url()));
  page.on('request', (request) => /\/api\//.test(request.url()) && asked.push(request.url()));
  // Without a vowel or a look-alike in them, codes that could be are the only ones that are asked for.
  for (const code of ['', 'ABCDEF', 'BCDFG', 'BCDFGHJ', '%F0%9F%92%A9', '%', 'BCDFGH/more', '<b>']) {
    await page.goto(`/r/${code}`);
    await expect(title(page), code).toHaveText('This link isn’t right');
  }
  await expectReadable(page, 'wrong link');
  expect(asked).toEqual([]);
  await click(page, 'Back to start');
  await expect(page.getByRole('button', { name: 'Play together' })).toBeVisible();
  await expect(page).toHaveURL('/');

  // As it may be typed.
  await page.goto('/r/zzzzz2');
  await click(page, 'Join');
  await expect(title(page)).toHaveText('This link no longer works');
  await click(page, 'Back to start');
  await expect(page.getByRole('button', { name: 'Play together' })).toBeVisible();
});

test('hiding a tab pauses both; returning counts down and continues', async ({ baseURL }, { workerIndex }) => {
  test.setTimeout(120_000);
  const [wren, bodkin] = await Promise.all([OwnChrome.start(), OwnChrome.start()]);
  try {
    // Each check may make rooms from an address of its own, but these browsers cannot say one.
    const answer = await fetch(`${baseURL}/api/rooms`, { method: 'POST', headers: { Origin: baseURL!, 'CF-Connecting-IP': address(workerIndex) } });
    const { code } = await answer.json();
    for (const [player, hero] of [[wren, 'Wren'], [bodkin, 'Bodkin']] as const) {
      await player.goto(`${baseURL}/r/${code}`);
      await player.press('Join');
      await player.press(hero);
    }
    for (const player of [wren, bodkin]) await player.press('Ready');
    const both = [wren, bodkin];
    const status = (player: OwnChrome) => player.run(() => window.__grey?.session.status);
    const ticks = () => Promise.all(both.map((player) => player.run(() => window.__grey!.view.tick)));
    const playing = async () => {
      for (const player of both) await expect.poll(() => status(player), { timeout: 20_000, intervals: [50] }).toBe('playing');
    };
    await playing();
    await expect.poll(async () => Math.min(...(await ticks()))).toBeGreaterThan(60);

    // Bodkin's player is running when the tab is hidden, and lets go of the key only afterwards.
    await bodkin.key('keyDown', 'KeyD', 'd');
    await expect.poll(() => bodkin.run(() => window.__grey!.view.heroes[1].vel.x)).toBeGreaterThan(1);
    await bodkin.hide();
    await expect.poll(() => wren.text(), { intervals: [50] }).toContain('Paused: your friend switched tab');
    expect(await bodkin.text()).toContain('Paused: you switched tab');
    expect(await wren.run(look)).toMatchObject({ faint: [], nameless: [], overflows: [] });
    const stoodAt = await ticks();
    const xOfBodkin = () => bodkin.run(() => window.__grey!.view.heroes[1].pos.x);
    const stoodAtX = await xOfBodkin();
    // Longer than it takes a link to be lost if nothing is said.
    await new Promise((resolve) => setTimeout(resolve, 8000));
    expect(await ticks()).toEqual(stoodAt);
    expect(await wren.text()).toContain('Paused: your friend switched tab');

    for (const player of both) {
      await player.run(() => {
        window.__counts = [];
        const look = (): void => {
          const count = document.querySelector('.count')?.textContent;
          if (count && window.__counts.at(-1) !== count) window.__counts.push(count);
          requestAnimationFrame(look);
        };
        look();
      });
    }
    const shownAt = Date.now();
    await bodkin.show();
    await playing();
    expect(Date.now() - shownAt).toBeGreaterThan(2900);
    for (const player of both) expect(await player.run(() => window.__counts)).toEqual(['3', '2', '1']);
    await expect.poll(async () => Math.min(...(await ticks()))).toBeGreaterThan(Math.max(...stoodAt) + 60);
    // The key that was never heard to go up does not make Bodkin run on.
    expect(Math.abs((await xOfBodkin()) - stoodAtX)).toBeLessThan(0.5);

    // Both hidden: only when both are back does it go on. Hiding again while it counts down stops that.
    await wren.hide();
    await bodkin.hide();
    const stillAt = await ticks();
    await wren.show();
    await new Promise((resolve) => setTimeout(resolve, 4000));
    expect(await ticks()).toEqual(stillAt);
    expect(await wren.text()).toContain('Paused: your friend switched tab');
    await bodkin.show();
    await expect.poll(() => wren.run(() => document.querySelector('.count')?.textContent), { intervals: [20] }).toBe('2');
    await wren.hide();
    await new Promise((resolve) => setTimeout(resolve, 4000));
    expect(await ticks()).toEqual(stillAt);
    await wren.show();
    await playing();

    await expect.poll(async () => Math.min(...(await ticks()))).toBeGreaterThan(Math.max(...stillAt) + 60);
    const [a, b] = await Promise.all(both.map((player) => player.run(() => [...window.__grey!.prints])));
    const length = Math.min(a.length, b.length);
    expect(length).toBeGreaterThan(3);
    expect(a.slice(0, length)).toEqual(b.slice(0, length));
    for (const player of both) expect(await player.run(() => window.__grey!.stats.mismatches)).toBe(0);
  } finally {
    await Promise.all([wren.close(), bodkin.close()]);
  }
});

test('closing a tab shows the countdown; reopening the link in that tab continues', async ({ pages }) => {
  const [wren, bodkin] = pages;
  const link = await meet(pages);
  await expect.poll(() => tickOf(wren)).toBeGreaterThan(60);
  // For the friend the same as closing it, but Playwright cannot open a closed tab again.
  await bodkin.goto('about:blank');
  await expect(says(wren, 'Lost your friend')).toBeVisible();
  await expect(says(wren, 'Waiting for them to come back')).toBeVisible();
  const count = async () => Number(await wren.locator('.count').textContent());
  expect(await count()).toBeGreaterThan(50);
  await expectReadable(wren, 'friend lost');
  const before = await count();
  await wren.waitForTimeout(2000);
  expect(await count()).toBeLessThan(before);

  // Without asking to join, as it still has the seat.
  await bodkin.goto(link);
  for (const page of pages) await isPlaying(page);
  await expect(says(wren, 'Lost your friend')).toBeHidden();
  await expect(says(bodkin, 'You are Bodkin')).toBeVisible();
  await expectSamePrints(pages);

  // A reload is over so soon that nobody is told that a friend was lost.
  await wren.reload();
  await expect.poll(() => tickOf(bodkin)).toBeLessThan(60);
  await isPlaying(wren);
  await expect(says(wren, 'You are Wren')).toBeVisible();
  await expectSamePrints(pages);
});

test('a friend who does not come back within a minute is given up, and the same link brings both together again', async ({ pages }) => {
  test.setTimeout(150_000);
  const [wren, bodkin] = pages;
  const link = await meet(pages);
  const from = Date.now();
  await bodkin.close();
  // Chrome ends a closed tab without a word to the other side, which then takes 5 seconds to be sure.
  await expect(says(wren, 'Lost your friend')).toBeVisible({ timeout: 10_000 });
  await expect(title(wren)).toHaveText('Your friend did not come back', { timeout: 75_000 });
  const took = Date.now() - from;
  console.log(`given up after ${took} ms`);
  expect(took).toBeGreaterThan(54_000);
  await expectReadable(wren, 'friend gone');
  await expect(wren.getByRole('button', { name: 'Back to start' })).toBeVisible();
  await click(wren, 'Wait in the room');
  await expect(title(wren)).toHaveText('Waiting for your friend');
  const again = await bodkin.context().newPage();
  await again.goto(link);
  await click(again, 'Join');
  await getReady([wren, again]);
});

test('when copying is refused, the link can still be selected', async ({ pages, baseURL }) => {
  const [page, friend] = pages;
  // Over plain http from another computer the page may not touch the clipboard.
  const far = baseURL!.replace('127.0.0.1', 'friend.test');
  await page.goto(far);
  expect(await page.evaluate(() => [isSecureContext, 'clipboard' in navigator])).toEqual([false, false]);
  await click(page, 'Play together');
  await click(page, 'Copy link');
  await expect(says(page, 'Your browser did not allow copying.')).toBeVisible();
  const field = page.getByLabel('Send your friend this link');
  await expect(field).toBeFocused();
  const chosen = await field.evaluate((e: HTMLInputElement) => e.value.slice(e.selectionStart!, e.selectionEnd!));
  expect(chosen).toBe(page.url());
  await expectReadable(page, 'copying refused');
  // It can be played all the same.
  await friend.goto(chosen);
  await click(friend, 'Join');
  await getReady(pages);
});

test('the grey room still works at /grey.html', async ({ open }) => {
  const windows = await openGame(await open());
  await expectConnected(windows);
  const from = await press(windows, Array.from({ length: 60 }, () => [2, 2] as const));
  for (const page of windows) {
    await expect.poll(() => tickOf(page)).toBeGreaterThan(from + 60);
    expect(await xOf(page, 0)).toBeGreaterThan(greyRoom.spawns[0].x + 1);
  }
  await expectSamePrints(windows);
});

test.describe(() => {
  test.use({ allowed: [['broken on purpose'], { scope: 'test' }] });

  for (const [where, part] of [['in a frame', 'correct'], ['while taking in a message', 'take']] as const) {
    test(`an error ${where} ends the game with a message, and the friend sees that the other is gone`, async ({ pages }) => {
      const [wren, bodkin] = pages;
      await meet(pages);
      await wren.evaluate((part) => {
        Object.assign(window.__grey!.session, {
          [part]: () => {
            throw new Error('broken on purpose');
          },
        });
      }, part);
      await expect(title(wren)).toHaveText('The game had a problem and stopped');
      await expect(wren.locator('canvas')).toHaveCount(0);
      await expectReadable(wren, 'a problem');
      await expect(title(bodkin)).toHaveText('Waiting for your friend');
      await expect(says(bodkin, 'Your friend left the game.')).toBeVisible();
      await expectReadable(bodkin, 'friend left');
      await click(wren, 'Go back to the room');
      await expect(title(bodkin)).toHaveText(/^Your friend is here|^Press Ready/);
      await click(wren, 'Wren');
      for (const page of pages) await click(page, 'Ready');
      for (const page of pages) await isPlaying(page);
    });
  }
});

test('after the win both have to ask for another game, and both worlds begin again together', async ({ pages }) => {
  await meet(pages);
  await press(pages, [...solutions.crossGap, ...solutions.bellLift]);
  for (const page of pages) await expect(says(page, 'You made it!')).toBeVisible({ timeout: 40_000 });
  await expectReadable(pages[0], 'won');
  const flag = await xOf(pages[0], 0);
  await click(pages[0], 'Play again');
  await expect(says(pages[0], 'Waiting for your friend to press it too.')).toBeVisible();
  await pages[0].waitForTimeout(1000);
  for (const page of pages) expect(await xOf(page, 0), 'one alone changes nothing').toBeCloseTo(flag, 1);
  await click(pages[1], 'Play again');
  for (const page of pages) {
    await expect(says(page, 'You made it!')).toBeHidden();
    await expect.poll(() => xOf(page, 0)).toBeCloseTo(greyRoom.spawns[0].x, 1);
  }
  // Nobody is still asking: the next reset would need both again.
  await pages[0].keyboard.down('d');
  await expect.poll(() => xOf(pages[1], 0)).toBeGreaterThan(greyRoom.spawns[0].x + 1);
  await pages[0].keyboard.up('d');
  await expectSamePrints(pages);
});

test('a slow connection shows as an icon with a name', async ({ pages, network }) => {
  for (const page of pages) await network.join(page);
  await meet(pages);
  const icon = (page: Page) => page.getByRole('img', { name: 'Slow connection' });
  await expect.poll(() => tickOf(pages[0])).toBeGreaterThan(200);
  for (const page of pages) await expect(icon(page)).toBeHidden();
  network.delayMs = 130;
  for (const page of pages) await expect(icon(page)).toBeVisible({ timeout: 15_000 });
  console.log(`ping ${await pages[0].evaluate(() => Math.round(window.__grey!.stats.pingMs))} ms`);
  await expectReadable(pages[0], 'slow connection');
  network.delayMs = 0;
  for (const page of pages) await expect(icon(page)).toBeHidden({ timeout: 15_000 });
});

test('who comes back to a room without the friend, and then loses the server, is told so and can leave', async ({ pages, network }) => {
  const [wren, bodkin] = pages;
  await network.join(wren);
  await meet(pages);
  await bodkin.goto('about:blank');
  await wren.reload();
  await expect(title(wren)).toHaveText('Connecting you to your friend…');
  await network.takeServerDown();
  await expect(title(wren)).toHaveText('The game’s server can’t be reached. Trying again…');
  await expectReadable(wren, 'connecting without a server');
  network.bringServerUp();
  await expect(title(wren)).toHaveText('Connecting you to your friend…');
  await click(wren, 'Back to start');
  await expect(wren.getByRole('button', { name: 'Play together' })).toBeVisible();
});

test('hiding the address without a relay says so, and playing without hiding it is one press away', async ({ pages: [page] }) => {
  await page.goto('/');
  await tabTo(page, 'Settings');
  await page.keyboard.press('Enter');
  await tabTo(page, 'Hide my address');
  await page.keyboard.press('Space');
  await expectReadable(page, 'start, with settings');
  // It is kept.
  await page.reload();
  await page.getByText('Settings').click();
  await expect(page.getByLabel('Hide my address')).toBeChecked();
  await click(page, 'Play together');
  await expect(title(page)).toHaveText('Your address can’t be hidden right now');
  await expectReadable(page, 'no relay');
  await click(page, 'Play without hiding it');
  await expect(title(page)).toHaveText('Waiting for your friend');
  await click(page, 'Back to start');
  await page.getByText('Settings').click();
  await expect(page.getByLabel('Hide my address')).not.toBeChecked();
});

test('the browser’s Back leaves the room, and a copy of the tab takes the seat over', async ({ pages }) => {
  const [wren, bodkin] = pages;
  const link = await makeRoom(wren);
  await bodkin.goto(link);
  await click(bodkin, 'Join');
  await expect(title(wren)).toHaveText('Your friend is here. Choose your hero');
  await expectReadable(wren, 'lobby');
  const [copy] = await Promise.all([bodkin.context().waitForEvent('page'), bodkin.evaluate(() => void window.open(location.href))]);
  await expect(title(copy)).toHaveText('Your friend is here. Choose your hero');
  await expect(title(bodkin)).toHaveText('You are playing in another tab');
  await wren.goBack();
  await expect(wren.getByRole('button', { name: 'Play together' })).toBeVisible();
  await expect(title(copy)).toHaveText('Waiting for your friend');
});
