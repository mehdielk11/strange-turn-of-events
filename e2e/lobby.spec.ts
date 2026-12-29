import { expect, type Page } from '@playwright/test';
import type {} from '../src/app/testHook';
import { tower } from '../src/sim/levels';
import { greyRoom } from '../src/sim/levels/grey';
import { initSim, type SimWorld } from '../src/sim/world';
import { throughPart, throughStorm, WAITED } from '../tests/sim/rooms/throughTower';
import { address, expectConnected, openGame, press, tickOf } from './helpers';
import { expectReadable, look } from './looks';
import { OwnChrome } from './ownChrome';
import { click, expectSamePrints, getReady, isPlaying, makeRoom, meet, says, test, title, xOf } from './players';
import { Turn } from './turn';

declare global {
  interface Window {
    /** Every number that a countdown has shown. */
    __counts: string[];
    /** Every connection that the page has made. */
    __links: RTCPeerConnection[];
    /** Throws. */
    __fail: () => never;
  }
}

const roomOf = (page: Page): Promise<number> => page.evaluate(() => window.__grey!.view.room);
const SAVED = `strange-turn-room-${tower.id}`;
const savedBy = (page: Page): Promise<string | null> => page.evaluate((key) => localStorage.getItem(key), SAVED);
const saveIn = (page: Page, room: string): Promise<void> => page.evaluate(([key, room]) => localStorage.setItem(key, room), [SAVED, room] as const);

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
  // Before that, Ready does nothing. What Wren sees next does not tell.
  await expect(bodkin.getByRole('button', { name: 'Bodkin' })).toHaveAttribute('aria-pressed', 'true');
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
  const [w, b] = tower.rooms[0].spawns.map(({ x }) => x);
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

test('each names the own hero, and both see the same names, also when one changes', async ({ pages }) => {
  const [wren, bodkin] = pages;
  const rename = async (page: Page, hero: string, name: string): Promise<void> => {
    await click(page, 'Settings');
    await page.getByLabel(`Name of ${hero}`).fill(name);
    await click(page, 'Done');
  };
  await wren.goto('/');
  await rename(wren, 'Wren', 'Mia');
  await bodkin.goto('/');
  await rename(bodkin, 'Wren', 'Lamp');
  await rename(bodkin, 'Bodkin', 'Clank');
  const link = await makeRoom(wren);
  await bodkin.goto(link);
  await click(bodkin, 'Join');
  await click(wren, 'Mia');
  await click(bodkin, 'Clank');
  for (const page of pages) await click(page, 'Ready');
  for (const page of pages) await isPlaying(page);
  await expect(says(wren, 'You are Mia')).toBeVisible();
  await expect(says(bodkin, 'You are Clank')).toBeVisible();
  const names = (page: Page) => page.evaluate(() => window.__grey!.scene.names);
  for (const page of pages) await expect.poll(() => names(page)).toEqual(['Mia', 'Clank']);
  await wren.keyboard.press('Escape');
  await rename(wren, 'Wren', 'Zoë');
  for (const page of pages) await expect.poll(() => names(page)).toEqual(['Zoë', 'Clank']);
});

test('the way to climb goes along with the link, both play in it, and it lasts through a reload', async ({ pages }) => {
  const [wren, bodkin] = pages;
  await wren.goto('/');
  await click(wren, 'Cursed');
  await expect(wren.getByRole('button', { name: 'Cursed' })).toHaveAttribute('aria-pressed', 'true');
  await click(wren, 'Play together');
  await expect(title(wren)).toHaveText('Waiting for your friend');
  await expect(says(wren, 'Cursed: No lanterns.')).toBeVisible();
  expect(wren.url()).toMatch(/\/r\/\w+\?way=cursed$/);
  await bodkin.goto(wren.url());
  await expect(says(bodkin, 'Cursed: No lanterns.')).toBeVisible();
  await click(bodkin, 'Join');
  await getReady(pages);
  const wayOf = (page: Page) => page.evaluate(() => window.__grey!.view.way);
  for (const page of pages) expect(await wayOf(page)).toBe('cursed');
  await bodkin.reload();
  for (const page of pages) await isPlaying(page);
  for (const page of pages) expect(await wayOf(page)).toBe('cursed');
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

/** The same for two browsers that Playwright has no hand in. */
async function meetInOwn(both: [OwnChrome, OwnChrome], baseURL: string, worker: number): Promise<void> {
  // Each check may make rooms from an address of its own, but these browsers cannot say one.
  const answer = await fetch(`${baseURL}/api/rooms`, { method: 'POST', headers: { Origin: baseURL, 'CF-Connecting-IP': address(worker) } });
  const { code } = await answer.json();
  for (const [i, player] of both.entries()) {
    await player.goto(`${baseURL}/r/${code}`);
    await player.press('Join');
    await player.press(['Wren', 'Bodkin'][i]);
  }
  for (const player of both) await player.press('Ready');
}

test('a friend whose computer sleeps is waited for in the lobby, with the link, and is found again on waking up', async ({ baseURL }, { workerIndex }) => {
  test.skip(process.env.E2E_SERVER === 'vercel' && !process.env.RENEW_AFTER_MS, 'who sleeps cannot renew a socket, and here that is due every 15 s');
  test.setTimeout(180_000);
  const both = await Promise.all([OwnChrome.start(), OwnChrome.start()]);
  const [wren, bodkin] = both;
  const isPlaying = async () => {
    for (const player of both) await expect.poll(() => player.run(() => window.__grey?.session.status), { timeout: 30_000 }).toBe('playing');
  };
  const heading = (player: OwnChrome) => player.run(() => document.querySelector('h1')?.textContent);
  try {
    await meetInOwn(both, baseURL!, workerIndex);
    await isPlaying();
    await bodkin.sleep();
    const from = Date.now();
    await expect.poll(() => wren.text(), { timeout: 15_000 }).toContain('Lost your friend');
    await expect.poll(() => heading(wren), { timeout: 75_000 }).toBe('Your friend hasn’t come back yet');
    // The server, to which nobody has said goodbye, still believes that the friend is there.
    await wren.run(() => new Promise((resolve) => setTimeout(resolve, 5000)));
    expect(await heading(wren)).toBe('Your friend hasn’t come back yet');
    expect(await wren.text()).toContain('Send your friend this link');
    expect(await wren.run(() => window.__client!.state.seats![1].online)).toBe(true);
    expect(await wren.run(look)).toMatchObject({ faint: [], nameless: [], overflows: [] });
    await new Promise((resolve) => setTimeout(resolve, Math.max(0, from + 75_000 - Date.now())));
    await bodkin.wake();
    await expect.poll(() => heading(wren), { timeout: 30_000 }).toMatch(/^Press Ready|^Your friend is here/);
    await expect.poll(() => heading(bodkin), { timeout: 30_000 }).toMatch(/^Press Ready|^Your friend is here/);
    for (const player of both) await player.press('Ready');
    await isPlaying();
  } finally {
    await Promise.all(both.map((player) => player.close()));
  }
});

test('hiding a tab pauses both; returning counts down and continues', async ({ baseURL }, { workerIndex }) => {
  test.setTimeout(120_000);
  const both = await Promise.all([OwnChrome.start(), OwnChrome.start()]);
  const [wren, bodkin] = both;
  try {
    await meetInOwn(both, baseURL!, workerIndex);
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
  await expect(says(wren, 'Lost your friend')).toBeVisible();
  await expect(title(wren)).toHaveText('Your friend hasn’t come back yet', { timeout: 75_000 });
  const took = Date.now() - from;
  console.log(`given up after ${took} ms`);
  expect(took).toBeGreaterThan(54_000);
  await expectReadable(wren, 'friend gone');
  await expect(wren.getByRole('button', { name: 'Back to start' })).toBeVisible();
  await expect(wren.getByLabel('Send your friend this link')).toHaveValue(link);
  // Seconds later there is somebody to be found, though nobody has pressed anything.
  const again = await bodkin.context().newPage();
  await again.goto(link);
  await click(again, 'Join');
  await expect(title(wren)).toHaveText('Press Ready when you are');
  // Wren is still chosen from before.
  await click(again, 'Bodkin');
  for (const page of [wren, again]) await click(page, 'Ready');
  for (const page of [wren, again]) await isPlaying(page);
});

test('whoever is offline is told that, and the friend that a friend is lost', async ({ pages, network }) => {
  test.setTimeout(180_000);
  const [wren, bodkin] = pages;
  for (const page of pages) await network.join(page);
  await meet(pages);
  network.cut(wren);
  await expect(says(bodkin, 'Lost your friend')).toBeVisible({ timeout: 10_000 });
  // It takes the page an unanswered question to find out.
  await expect(says(wren, 'Your connection seems to be down')).toBeVisible({ timeout: 25_000 });
  await expect(says(wren, 'Trying again…')).toBeVisible();
  await expect(says(wren, 'Lost your friend')).toBeHidden();
  await expectReadable(wren, 'offline');
  await expect(title(bodkin)).toHaveText('Your friend hasn’t come back yet', { timeout: 75_000 });
  await expect(title(wren)).toHaveText('The game’s server can’t be reached', { timeout: 40_000 });
  network.mend();
  await click(wren, 'Try again');
  for (const page of pages) await expect(title(page)).toHaveText(/^Your friend is here|^Press Ready/);
});

test('closing the tab and opening the link in a new one within a minute goes on, alone in the lobby and in a game', async ({ pages }) => {
  const [first, bodkin] = pages;
  const browser = first.context();
  const link = await makeRoom(first);
  // The seat of a visitor who chooses nothing and is soon gone is not kept at all.
  await click(first, 'Wren');
  await expect(first.getByRole('button', { name: 'Wren' })).toHaveAttribute('aria-pressed', 'true');
  await first.close();
  const wren = await browser.newPage();
  await wren.goto(link);
  await click(wren, 'Join');
  await expect(title(wren)).toHaveText('Waiting for your friend');
  await expect(wren.getByRole('button', { name: 'Wren' })).toHaveAttribute('aria-pressed', 'true');
  // Had it taken the other seat, there would be none for the friend.
  await bodkin.goto(link);
  await click(bodkin, 'Join');
  await click(bodkin, 'Bodkin');
  for (const page of [wren, bodkin]) await click(page, 'Ready');
  for (const page of [wren, bodkin]) await isPlaying(page);

  await expect.poll(() => tickOf(bodkin)).toBeGreaterThan(60);
  await wren.close();
  await expect(says(bodkin, 'Lost your friend')).toBeVisible();
  const again = await browser.newPage();
  await again.goto(link);
  await click(again, 'Join');
  await isPlaying(again);
  await expect(says(again, 'You are Wren')).toBeVisible();
  await isPlaying(bodkin);
  await expect(says(bodkin, 'Lost your friend')).toBeHidden();
  await expectSamePrints([again, bodkin]);
});

test('two tabs of one browser can play each other', async ({ pages: [wren] }) => {
  const link = await makeRoom(wren);
  const bodkin = await wren.context().newPage();
  await bodkin.goto(link);
  await click(bodkin, 'Join');
  await getReady([wren, bodkin]);
  await expect(says(bodkin, 'You are Bodkin')).toBeVisible();
  await expect(says(wren, 'You are Wren')).toBeVisible();
});

test.describe(() => {
  test.use({ allowed: [['ERR_FAILED', 'Failed to fetch dynamically imported module'], { scope: 'test' }] });

  test('the lobby and its link are there long before the game is loaded, and once it is, nothing more is needed', async ({ pages, baseURL }) => {
    const [wren, bodkin] = pages;
    // All that the page does not name itself comes later, over a slow line or, at first, not at all.
    const first = await (await fetch(baseURL!)).text();
    let line: 'broken' | 'fast' = 'broken';
    let asked = 0;
    await wren.context().route('**/assets/**', async (route) => {
      const name = new URL(route.request().url()).pathname;
      if (first.includes(name) || name.includes('testHook')) return route.continue();
      asked++;
      return line === 'broken' ? route.abort() : route.continue();
    });
    const link = await makeRoom(wren);
    await expect(wren.getByRole('button', { name: 'Copy link' })).toBeVisible();
    await expect.poll(() => asked).toBeGreaterThan(0);
    await bodkin.goto(link);
    await click(bodkin, 'Join');
    await click(wren, 'Wren');
    await click(bodkin, 'Bodkin');
    for (const page of pages) await click(page, 'Ready');
    await expect(title(wren)).toHaveText('Loading the game…');
    await expectReadable(wren, 'loading');
    await expect(wren.getByRole('button', { name: 'Back to start' })).toBeVisible();
    line = 'fast';
    for (const page of pages) await isPlaying(page);

    // Here it is loaded while the players are in the lobby. From then on no file is asked for.
    await wren.context().unrouteAll();
    const again = await wren.context().newPage();
    const files: string[] = [];
    await again.goto('/');
    await click(again, 'Play together');
    await again.waitForLoadState('networkidle');
    again.on('request', (request) => /\/assets\//.test(request.url()) && files.push(request.url()));
    const other = await bodkin.context().newPage();
    await other.goto(again.url());
    await click(other, 'Join');
    await getReady([again, other]);
    expect(files).toEqual([]);
  });
});

test.describe(() => {
  test.use({ allowed: [['The picture cannot start', 'WebGL', 'WebGPU'], { scope: 'test' }] });

  test('with the graphics turned off, whoever follows a link is told that, before a seat is taken', async ({ pages }) => {
    const [wren, bodkin] = pages;
    await bodkin.addInitScript(() => {
      HTMLCanvasElement.prototype.getContext = () => null;
      Object.defineProperty(navigator, 'gpu', { value: undefined });
    });
    await bodkin.goto(await makeRoom(wren));
    await expect(title(bodkin)).toHaveText('The picture can’t start');
    await expectReadable(bodkin, 'no picture');
    await expect(title(wren)).toHaveText('Waiting for your friend');
  });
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
    await expect.poll(() => tickOf(page), { timeout: 20_000 }).toBeGreaterThan(from + 60);
    expect(await xOf(page, 0)).toBeGreaterThan(greyRoom.spawns[0].x + 1);
  }
  await expectSamePrints(windows);
});

test.describe(() => {
  test.use({ allowed: [['broken on purpose', 'unreachable'], { scope: 'test' }] });

  /** Each breaks something in the page of the first player. */
  const breaks = {
    'in a frame': () => void Object.assign(window.__grey!.session, { correct: window.__fail }),
    'while taking in a message': () => void Object.assign(window.__grey!.session, { take: window.__fail }),
    'when the tab is hidden': () => {
      Object.assign(window.__grey!.session, { setAway: window.__fail });
      document.dispatchEvent(new Event('visibilitychange'));
    },
    // One changed byte of its own data, which it reads without complaint. After that it cannot even be disposed of.
    'in the physics': () => {
      const { world } = window.__grey!.session as unknown as { world: SimWorld };
      const bad = world.save();
      bad[139] ^= 0xff;
      world.restore(bad);
    },
  };
  for (const [where, breakIt] of Object.entries(breaks)) {
    test(`an error ${where} ends the game with a message, and the friend sees that the other is gone`, async ({ pages }) => {
      const [wren, bodkin] = pages;
      await meet(pages);
      await wren.evaluate(() => {
        window.__fail = () => {
          throw new Error('broken on purpose');
        };
      });
      await wren.evaluate(breakIt);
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

test('after the last room both have to ask for another game, and both worlds begin again in the first', async ({ pages }) => {
  await initSim();
  test.setTimeout(560_000);
  const [wren, bodkin] = pages;
  // Takes a while to work out, so it is ready before the game begins.
  const script = throughStorm();
  // Both have come as far as the last room before.
  const last = tower.rooms.length - 1;
  await bodkin.goto(await makeRoom(wren));
  for (const page of pages) await saveIn(page, `${last}`);
  await click(bodkin, 'Join');
  await getReady(pages);
  for (const page of pages) expect(await roomOf(page)).toBe(last);
  await press(pages, script, WAITED);
  // The storm alone takes five minutes, for a pair that makes no mistake.
  for (const page of pages) await expect(says(page, 'You made it!')).toBeVisible({ timeout: 450_000 });
  // Whoever stops here begins at the start next time, and not in the last room.
  for (const page of pages) await expect.poll(() => savedBy(page)).toBe('0');
  await expectReadable(pages[0], 'won');
  for (const page of pages) await expect(page.getByRole('button', { name: 'Back to start' })).toBeVisible();
  const flag = await xOf(pages[0], 0);
  await click(pages[0], 'Play again');
  await expect(says(pages[0], 'Waiting for your friend to press it too.')).toBeVisible();
  await pages[0].waitForTimeout(1000);
  for (const page of pages) expect(await xOf(page, 0), 'one alone changes nothing').toBeCloseTo(flag, 1);
  await click(pages[1], 'Play again');
  for (const page of pages) {
    await expect(says(page, 'You made it!')).toBeHidden();
    expect(await roomOf(page)).toBe(0);
    await expect.poll(() => xOf(page, 0)).toBeCloseTo(tower.rooms[0].spawns[0].x, 1);
    await expect.poll(() => savedBy(page)).toBe('0');
  }
  // Nobody is still asking: the next reset would need both again.
  await pages[0].keyboard.down('d');
  await expect.poll(() => xOf(pages[1], 0)).toBeGreaterThan(tower.rooms[0].spawns[0].x + 1);
  await pages[0].keyboard.up('d');
  await expectSamePrints(pages);
});

test('the menu says that the game goes on, stops nobody, and asks both to start the room again', async ({ pages }) => {
  await meet(pages);
  const [wren, bodkin] = pages;
  await wren.keyboard.down('d');
  const { spawns } = tower.rooms[0];
  await expect.poll(() => xOf(bodkin, 0)).toBeGreaterThan(spawns[0].x + 1);
  await wren.keyboard.press('Escape');
  await expect(says(wren, 'The game goes on for your friend while this is open.')).toBeVisible();
  await expectReadable(wren, 'menu in a game with a friend');
  // The key that is still down counts no more, and the friend can go on.
  await wren.waitForTimeout(700);
  const [stood, tick] = [await xOf(bodkin, 0), await tickOf(bodkin)];
  await bodkin.keyboard.down('d');
  await expect.poll(() => xOf(wren, 1)).toBeGreaterThan(spawns[1].x + 0.7);
  await bodkin.keyboard.up('d');
  expect(await xOf(bodkin, 0)).toBeCloseTo(stood, 1);
  expect(await tickOf(bodkin)).toBeGreaterThan(tick);
  await click(wren, 'Restart room');
  await expect(says(wren, 'your friend has to hold Backspace too')).toBeVisible();
  await expect(says(bodkin, 'Your friend wants to start the room again. Hold Backspace too.')).toBeVisible();
  await wren.keyboard.up('d');
  expect(await xOf(bodkin, 0)).toBeCloseTo(stood, 1);
  await bodkin.keyboard.down('Backspace');
  for (const page of pages) await expect.poll(() => xOf(page, 0)).toBeCloseTo(spawns[0].x, 1);
  await bodkin.keyboard.up('Backspace');
  await expect(says(wren, 'your friend has to hold Backspace too')).toBeHidden();
  await expect(says(bodkin, 'Your friend wants to start the room again.')).toBeHidden();
  await expectSamePrints(pages);
});

test('after a reload both still have the same to tell at the end', async ({ pages }) => {
  const [wren, bodkin] = pages;
  const TALE = `strange-turn-tale-${tower.id}`;
  const taleOf = (page: Page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!) as { seconds: number; falls: number; dragged: number[] }, TALE);
  await bodkin.goto(await makeRoom(wren));
  for (const page of pages) await saveIn(page, '1');
  // Only one of them has played before.
  await wren.evaluate((key) => localStorage.setItem(key, '{"seconds":100,"falls":3,"dragged":[5,7]}'), TALE);
  await click(bodkin, 'Join');
  await getReady(pages);
  await expect.poll(() => tickOf(bodkin), { timeout: 20_000 }).toBeGreaterThan(300);
  await bodkin.reload();
  for (const page of pages) await isPlaying(page);
  await expect.poll(() => tickOf(bodkin)).toBeGreaterThan(60);
  for (const page of pages) await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  const [a, b] = [await taleOf(wren), await taleOf(bodkin)];
  expect(a.seconds).toBeGreaterThan(105);
  // They are not asked at the same moment.
  expect(Math.abs(a.seconds - b.seconds)).toBeLessThan(1);
  expect([b.falls, b.dragged]).toEqual([a.falls, a.dragged]);
});

test('in the lobby the keys have the names of this keyboard, also when the page was loaded again', async ({ pages: [page] }) => {
  await page.addInitScript(() => {
    const layout = new Map([['KeyW', 'z'], ['KeyA', 'q'], ['KeyQ', 'a'], ['KeyD', 'd']]);
    const getLayoutMap = (): Promise<typeof layout> => new Promise((done) => setTimeout(() => done(layout), 300));
    Object.defineProperty(navigator, 'keyboard', { value: { getLayoutMap } });
  });
  await makeRoom(page);
  await expect(page.locator('.controls').first()).toContainText('Z');
  await page.reload();
  await expect(title(page)).toHaveText('Waiting for your friend');
  await expect(page.locator('.controls').first()).toContainText('Z');
});

test('a pair begins in the lower of the two saved rooms, and after a reload in the room that it was in', async ({ pages }) => {
  await initSim();
  const [wren, bodkin] = pages;
  const link = await makeRoom(wren);
  await bodkin.goto(link);
  await saveIn(wren, '3');
  await saveIn(bodkin, '1');
  await click(bodkin, 'Join');
  await getReady(pages);
  for (const page of pages) expect(await roomOf(page)).toBe(1);
  expect(await savedBy(wren), 'a friend who is not so far takes nothing away').toBe('3');

  await press(pages, throughPart(1));
  // The room alone takes 21 s.
  for (const page of pages) await expect.poll(() => roomOf(page), { timeout: 40_000 }).toBe(2);
  await expect.poll(() => savedBy(bodkin)).toBe('2');
  await wren.keyboard.down('d');
  await expect.poll(() => xOf(bodkin, 0)).toBeGreaterThan(tower.rooms[2].spawns[0].x + 1);
  await wren.keyboard.up('d');

  // Whoever of the two it is.
  for (const page of pages) {
    const before = await tickOf(page);
    await page.reload();
    for (const p of pages) await isPlaying(p);
    for (const p of pages) {
      expect(await tickOf(p)).toBeLessThan(before);
      expect(await roomOf(p)).toBe(2);
      expect(await xOf(p, 0)).toBeCloseTo(tower.rooms[2].spawns[0].x, 1);
    }
    await expectSamePrints(pages);
  }
});

test('one of a pair that has been here before has both start from the beginning', async ({ pages }) => {
  const [wren, bodkin] = pages;
  await wren.goto('/');
  await saveIn(wren, '3');
  const link = await makeRoom(wren);
  await bodkin.goto(link);
  await saveIn(bodkin, '3');
  await click(bodkin, 'Join');
  await expect(says(wren, 'The game goes on in the furthest room')).toBeVisible();
  await click(bodkin, 'Start from the beginning');
  await expect(says(bodkin, 'You will both start from the beginning.')).toBeVisible();
  await expectReadable(bodkin, 'starting anew');
  await getReady(pages);
  for (const page of pages) expect(await roomOf(page)).toBe(0);
});

test('a damaged saved room is the first one', async ({ pages }) => {
  const link = await makeRoom(pages[0]);
  await pages[1].goto(link);
  await saveIn(pages[0], '99');
  await saveIn(pages[1], '{"room":2}');
  await click(pages[1], 'Join');
  await getReady(pages);
  for (const page of pages) expect(await roomOf(page)).toBe(0);
  await expectSamePrints(pages);
});

test('a slow connection is told by an icon and in words', async ({ pages, network }) => {
  for (const page of pages) await network.join(page);
  await meet(pages);
  const told = (page: Page) => says(page, 'Slow connection');
  await expect.poll(() => tickOf(pages[0]), { timeout: 30_000 }).toBeGreaterThan(200);
  // Nor by a computer that is busy with other checks: such a moment passes.
  for (const page of pages) await expect(told(page)).toBeHidden({ timeout: 30_000 });
  network.delayMs = 130;
  for (const page of pages) await expect(told(page)).toBeVisible({ timeout: 30_000 });
  await expect(pages[0].locator('.slow svg')).toBeVisible();
  console.log(`ping ${await pages[0].evaluate(() => Math.round(window.__grey!.stats.pingMs))} ms`);
  await expectReadable(pages[0], 'slow connection');
  network.delayMs = 0;
  for (const page of pages) await expect(told(page)).toBeHidden({ timeout: 30_000 });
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
  await expect(title(page)).toHaveText('Strange Turn Of Events');
  await tabTo(page, 'Settings');
  await page.keyboard.press('Enter');
  await tabTo(page, 'Hide my address');
  await page.keyboard.press('Space');
  await expectReadable(page, 'start, with settings');
  // It is kept.
  await page.reload();
  await click(page, 'Settings');
  await expect(page.getByLabel('Hide my address')).toBeChecked();
  await click(page, 'Done');
  await click(page, 'Play together');
  await expect(title(page)).toHaveText('Your address can’t be hidden right now');
  await expectReadable(page, 'no relay');
  await click(page, 'Play without hiding it');
  await expect(title(page)).toHaveText('Waiting for your friend');
  await click(page, 'Back to start');
  await click(page, 'Settings');
  await expect(page.getByLabel('Hide my address')).not.toBeChecked();
});

test('with a relay, no address of a player who hides it reaches the friend', async ({ pages }) => {
  const turn = await Turn.start();
  try {
    for (const page of pages) await page.route('**/api/relay', (route) => route.fulfill({ json: { iceServers: turn.iceServers } }));
    const [hiding, friend] = pages;
    const sent = pages.map((page) => {
      const all: string[] = [];
      page.on('websocket', (socket) => socket.on('framesent', ({ payload }) => all.push(String(payload))));
      return all;
    });
    // What the friend's browser comes to know, by its own account.
    await friend.addInitScript(() => {
      window.__links = [];
      window.RTCPeerConnection = class extends RTCPeerConnection {
        constructor(config?: RTCConfiguration) {
          super(config);
          window.__links.push(this);
        }
      };
    });
    await hiding.goto('/');
    await click(hiding, 'Settings');
    await hiding.getByLabel('Hide my address').check();
    await meet(pages);
    await expect.poll(() => tickOf(friend), { timeout: 20_000 }).toBeGreaterThan(120);
    await expectSamePrints(pages);

    const ADDRESS = /\b(?:\d{1,3}\.){3}\d{1,3}\b|[\da-f-]+\.local\b|\b(?:[\da-f]{1,4}:){4,}[\da-f]{1,4}\b/g;
    const [ofHiding, ofFriend] = sent.map((texts) => {
      const signals = texts.filter((text) => text.includes('"signal"')).join('\n');
      expect(signals).toContain('candidate:');
      // Every browser writes the first of these, whatever its address, and the second is a long random number that can
      // look like one. 0.0.0.0 stands for an address that is kept back.
      const told = signals.replace(/o=- \d+ \d+ IN IP4 127\.0\.0\.1|a=fingerprint:sha-256 [\dA-F:]+/g, '').match(ADDRESS)!;
      return new Set(told.filter((address) => address !== '0.0.0.0'));
    });
    expect([...ofHiding]).toEqual([turn.address]);
    // Who does not hide it does tell it, so this looked in the right place.
    expect(ofFriend.size).toBeGreaterThan(1);
    const known = await friend.evaluate(async () => {
      const reports = await Promise.all(window.__links.filter((link) => link.connectionState === 'connected').map((link) => link.getStats()));
      return reports.flatMap((report) => [...report.values()].filter((entry) => entry.type === 'remote-candidate').map((entry) => entry.address));
    });
    expect([...new Set(known)]).toEqual([turn.address]);
    expect(turn.relayed).toBeGreaterThan(100);
  } finally {
    turn.close();
  }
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
