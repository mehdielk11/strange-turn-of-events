import { expect, test as base, type Page } from '@playwright/test';
import type { RoomState } from '../src/net/roomClient';
import { address, press, printsInNode, printsOf, randomPlay, tickOf, watchErrors, type Windows } from './helpers';
import { Network } from './network';
import type {} from './online/main';

const PAGE = '/e2e/online/index.html';

type Fixtures = {
  /** Two pages, not loaded yet. Each has a window of its own: of two tabs in one, only one would play. */
  pages: Windows;
  network: Network;
};
const test = base.extend<Fixtures>({
  pages: async ({ browser, baseURL, permissions }, use, { workerIndex }) => {
    const contexts = await Promise.all(
      [0, 1].map(() => browser.newContext({ baseURL, permissions, viewport: null, extraHTTPHeaders: { 'CF-Connecting-IP': address(workerIndex) } })),
    );
    const errors = contexts.map(watchErrors);
    await use([await contexts[0].newPage(), await contexts[1].newPage()]);
    expect(errors).toEqual([[], []]);
    for (const context of contexts) await context.close();
  },
  network: async ({}, use) => {
    const network = new Network();
    await use(network);
    await network.close();
  },
});

const phaseOf = (page: Page): Promise<RoomState['phase']> => page.evaluate(() => window.__online.client.state.phase);
const isOnline = (page: Page): Promise<boolean> => page.evaluate(() => window.__online.client.state.online);
const linksOf = (page: Page): Promise<number> => page.evaluate(() => window.__online.links);
const mismatchesOf = (page: Page): Promise<number> => page.evaluate(() => window.__grey!.stats.mismatches);

async function expectPhase(pages: Page[], phase: RoomState['phase'], timeout = 20_000): Promise<void> {
  for (const page of pages) await expect.poll(() => phaseOf(page), { timeout, intervals: [50] }).toBe(phase);
}

/** Once the page is ready to be asked anything. */
const isReady = (page: Page) => page.waitForFunction(() => window.__online);

/** The two are in a new room, have chosen their heroes and are connected. */
async function meet(windows: Windows): Promise<void> {
  await windows[0].goto(PAGE);
  await isReady(windows[0]);
  const code = await windows[0].evaluate(() => window.__online.create());
  for (const [hero, page] of windows.entries()) {
    await page.goto(`${PAGE}?code=${code}`);
    await isReady(page);
    await expectPhase([page], 'lobby');
    await page.evaluate((hero) => window.__online.client.chooseHero(hero), hero as 0 | 1);
  }
  await Promise.all(windows.map((page) => page.evaluate(() => window.__online.client.setReady(true))));
  await expectPhase(windows, 'open');
  for (const page of windows) await expect.poll(() => tickOf(page), { timeout: 20_000 }).toBeGreaterThan(30);
}

/** Ms from when a page was first told of a phase until it was told of another, both after `since`. */
const timeBetween = (page: Page, from: RoomState['phase'], to: RoomState['phase'], since = 0): Promise<number> =>
  page.evaluate(
    ([from, to, since]) => {
      const later = window.__online.states.filter((s) => s.at > since);
      const begin = later.find((s) => s.phase === from)!.at;
      return Math.round(later.find((s) => s.at > begin && s.phase === to)!.at - begin);
    },
    [from, to, since] as const,
  );

/** Presses random buttons for `ticks`, and checks that both worlds and one in Node become the same. */
async function playAndCompare(windows: Windows, ticks: number, meanwhile = async (_: number): Promise<void> => {}): Promise<void> {
  const script = randomPlay(ticks);
  const from = await press(windows, script);
  await meanwhile(from);
  for (const page of windows) await expect.poll(() => tickOf(page), { timeout: 60_000 }).toBeGreaterThan(from + ticks + 60);
  const idle = Array.from({ length: from }, () => [0, 0] as const);
  const expected = await printsInNode([...idle, ...script]);
  expect(expected.length).toBeGreaterThanOrEqual(ticks / 30);
  for (const page of windows) {
    expect((await printsOf(page)).filter(([tick]) => tick <= expected.at(-1)![0])).toEqual(expected);
    expect(await mismatchesOf(page)).toBe(0);
  }
}

test('two pages connect and play 600 matching ticks', async ({ pages: windows }) => {
  await meet(windows);
  await playAndCompare(windows, 600);
  for (const [i, page] of windows.entries()) {
    const { seat, relayed, ping } = await page.evaluate(() => {
      const { client, session } = window.__online;
      return { seat: client.state.seat, relayed: client.state.link!.relayed, ping: session.stats.pingMs };
    });
    expect(seat).toBe(i);
    expect(relayed).toBe(false);
    console.log(`player ${i + 1}: connected in ${await timeBetween(page, 'connecting', 'open')} ms, ping ${ping.toFixed(1)} ms`);
  }
});

test('losing and regaining the network reconnects and the worlds still match', async ({ pages: windows, network }) => {
  for (const page of windows) await network.join(page);
  await meet(windows);
  await playAndCompare(windows, 900, async (from) => {
    await expect.poll(() => tickOf(windows[0]), { timeout: 20_000 }).toBeGreaterThan(from + 200);
    // Both browsers use this network and no other way.
    expect(network.passed).toBeGreaterThan(400);

    network.cut();
    await windows[0].waitForTimeout(1000);
    const { passed, dropped } = network;
    const stoppedAt = await Promise.all(windows.map(tickOf));
    await expectPhase(windows, 'lost');
    await windows[0].waitForTimeout(3000);
    expect(network.passed, 'nothing gets through').toBe(passed);
    expect(network.dropped, 'though both go on trying').toBeGreaterThan(dropped);
    expect(await Promise.all(windows.map(tickOf)), 'nobody plays on alone').toEqual(stoppedAt);

    const mendedAt = Date.now();
    network.mend();
    await expectPhase(windows, 'open');
    console.log(`open again ${Date.now() - mendedAt} ms after the network came back`);
  });
  // The same game went on.
  for (const page of windows) expect(await linksOf(page)).toBe(1);
});

test('when the way between them changes for good, they find another and the game goes on', async ({ pages: windows, network }) => {
  for (const page of windows) await network.join(page);
  await meet(windows);
  await playAndCompare(windows, 900, async (from) => {
    await expect.poll(() => tickOf(windows[0]), { timeout: 20_000 }).toBeGreaterThan(from + 200);
    const movedAt = Date.now();
    network.moveOn();
    await windows[0].waitForTimeout(1000);
    const stoppedAt = await tickOf(windows[0]);
    await windows[0].waitForTimeout(500);
    expect(await tickOf(windows[0])).toBe(stoppedAt);
    await expect.poll(() => tickOf(windows[0]), { timeout: 20_000, intervals: [50] }).toBeGreaterThan(stoppedAt);
    console.log(`playing again ${Date.now() - movedAt} ms after the old way was gone`);
  });
  for (const page of windows) expect(await linksOf(page)).toBe(1);
});

test('the game goes on without the room server, and both find back to it', async ({ pages: windows, network }) => {
  for (const page of windows) await network.join(page);
  await meet(windows);
  await playAndCompare(windows, 900, async (from) => {
    await expect.poll(() => tickOf(windows[0]), { timeout: 20_000 }).toBeGreaterThan(from + 100);
    await network.takeServerDown();
    for (const page of windows) await expect.poll(() => isOnline(page), { intervals: [50] }).toBe(false);
    const before = await Promise.all(windows.map(tickOf));
    await windows[0].waitForTimeout(3000);
    for (const [i, page] of windows.entries()) {
      expect(await isOnline(page)).toBe(false);
      expect(await tickOf(page), 'three seconds of play, or nearly').toBeGreaterThan(before[i] + 150);
    }
    network.bringServerUp();
    for (const page of windows) await expect.poll(() => isOnline(page), { intervals: [50] }).toBe(true);
    for (const page of windows) {
      expect(new Set(await page.evaluate(() => window.__online.states.slice(-3).map((s) => s.phase)))).toEqual(new Set(['open']));
    }
    // Only by way of the room server can they find another way to each other.
    network.moveOn();
    await windows[0].waitForTimeout(1000);
    const stoppedAt = await tickOf(windows[0]);
    await expect.poll(() => tickOf(windows[0]), { timeout: 20_000, intervals: [50] }).toBeGreaterThan(stoppedAt + 30);
  });
  for (const page of windows) expect(await linksOf(page)).toBe(1);
});

test('a page that is loaded again comes back to its seat, whichever it is, and a new game begins', async ({ pages: windows }) => {
  await meet(windows);
  for (const gone of [1, 0] as const) {
    const stays = windows[1 - gone];
    const links = await linksOf(stays);
    const since = await stays.evaluate(() => performance.timeOrigin + performance.now());
    await windows[gone].reload();
    await isReady(windows[gone]);
    await expectPhase([windows[gone]], 'open');
    await expect.poll(() => linksOf(stays)).toBe(links + 1);
    await expectPhase([stays], 'open');
    expect(await windows[gone].evaluate(() => window.__online.client.state.seat)).toBe(gone);
    console.log(`player ${2 - gone} waited ${await timeBetween(stays, 'lost', 'open', since)} ms for player ${gone + 1} to reload`);
    // The link is there a moment before the new game, and what is pressed until then belongs to the old one.
    for (const page of windows) await expect.poll(() => tickOf(page), { timeout: 20_000 }).toBeGreaterThan(30);
    await playAndCompare(windows, 120);
  }
});

test('a page that draws no frames, as a hidden one, stops the game but does not lose the connection', async ({ pages: windows }) => {
  await meet(windows);
  // Playwright makes Chrome take every page for a visible one, so the page only does as if.
  await windows[1].evaluate(() => window.__online.hide(true));
  await windows[0].waitForTimeout(1500);
  const stoppedAt = await tickOf(windows[0]);
  await windows[0].waitForTimeout(8000);
  expect(await tickOf(windows[0]), 'the game stands still').toBe(stoppedAt);
  expect(await windows[0].evaluate(() => window.__online.session.status)).toBe('waiting');
  await windows[1].evaluate(() => window.__online.hide(false));
  await expect.poll(() => tickOf(windows[0])).toBeGreaterThan(stoppedAt + 60);
  for (const page of windows) expect(await page.evaluate(() => window.__online.states.map((s) => s.phase))).not.toContain('lost');
});

test('the largest world gets through, and nonsense does no harm', async ({ pages: windows }) => {
  await meet(windows);
  // It listens before anything is sent.
  const got = await windows[1].evaluateHandle(() => ({
    world: new Promise<[number, number]>((resolve) => {
      const link = window.__online.client.state.link!;
      const receive = link['receive'];
      link.onMessage((m) => {
        if (m.t !== 'state') return receive(m);
        link.onMessage(receive);
        resolve([m.data.length, m.data.reduce((sum, byte) => (sum * 31 + byte) | 0, 0)]);
      });
    }),
  }));
  const sent = await windows[0].evaluate(() => {
    const link = window.__online.client.state.link!;
    for (let i = 0; i < 300; i++) {
      const junk = crypto.getRandomValues(new Uint8Array(1 + (i % 64) * 20));
      if (i % 2) junk[0] = i % 6;
      for (const channel of [link['fast']!, link['sure']!]) channel.send(junk);
    }
    link['fast']!.send('text');
    link['pc']!.createDataChannel('one more');
    const data = new Uint8Array(1024 * 1024).map((_, i) => (i * i) >> 7);
    link.send({ t: 'state', run: 1, tick: 30, data });
    return [data.length, data.reduce((sum, byte) => (sum * 31 + byte) | 0, 0)];
  });
  expect(await got.evaluate(({ world }) => world)).toEqual(sent);
  await playAndCompare(windows, 300);
});
