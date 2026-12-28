import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { expect, type Page } from '@playwright/test';
import { crookedSteeple } from '../src/sim/levels';
import { initSim } from '../src/sim/world';
import { throughChapter } from '../tests/sim/walk';
import { press, tickOf } from './helpers';
import { expectSamePrints, getReady, click, makeRoom, meet, says, test } from './players';

const MB = 1_000_000;

/** What the build consists of, which `npm run e2e` has just made. */
const PAGE = '.wrangler/e2e/page';
const filesIn = (folder: string): string[] =>
  readdirSync(folder).flatMap((name) => {
    const path = join(folder, name);
    return statSync(path).isDirectory() ? filesIn(path) : [path];
  });
/** Pictures are compressed already; the rest is what Cloudflare compresses on its way. */
const sizeOf = (path: string): number => (path.endsWith('.webp') ? statSync(path).size : gzipSync(readFileSync(path)).length);

test('all there is comes to less than 2.5 MB compressed', () => {
  const total = filesIn(PAGE).reduce((sum, path) => sum + sizeOf(path), 0);
  console.log(`the whole build: ${(total / MB).toFixed(2)} MB compressed`);
  expect(total).toBeLessThan(2.5 * MB);
});

test('at 20 Mbps and 40 ms the first room is playable within 10 s of loading, and nothing comes from another site', async ({ pages, baseURL }) => {
  const [wren, bodkin] = pages;
  const asked: string[] = [];
  for (const page of pages) {
    page.on('request', (request) => asked.push(request.url()));
    page.on('websocket', (socket) => asked.push(socket.url()));
    const chrome = await page.context().newCDPSession(page);
    await chrome.send('Network.enable');
    await chrome.send('Network.setCacheDisabled', { cacheDisabled: true });
    await chrome.send('Network.emulateNetworkConditions', { offline: false, latency: 40, downloadThroughput: (20 * MB) / 8, uploadThroughput: (20 * MB) / 8 });
  }
  const link = await makeRoom(wren);
  // The friend's way: from the link to playing, with everything that has to load.
  const from = Date.now();
  await bodkin.goto(link);
  await click(bodkin, 'Join');
  await getReady(pages);
  const took = Date.now() - from;
  console.log(`from the link to playing: ${(took / 1000).toFixed(1)} s`);
  expect(took).toBeLessThan(10_000);

  const here = new URL(baseURL!).host;
  const elsewhere = asked.filter((url) => !/^(data|blob):/.test(url) && new URL(url).host !== here);
  expect(elsewhere).toEqual([]);
  expect(asked.length).toBeGreaterThan(5);
});

/** Everything that the page keeps in memory once the rubbish is out, with what the physics uses. */
async function memoryOf(page: Page): Promise<number> {
  // The checks' own notes on every frame are not the game's.
  await page.evaluate(() => void ((window.__grey!.frames as unknown[]).length = 0));
  const chrome = await page.context().newCDPSession(page);
  await chrome.send('HeapProfiler.collectGarbage');
  const usage = (await chrome.send('Runtime.getHeapUsage')) as { usedSize: number; backingStorageSize?: number };
  await chrome.detach();
  return usage.usedSize + (usage.backingStorageSize ?? 0);
}

test('the whole chapter at 100 ms ping and 2% loss: finished, never apart, and memory stays put', async ({ pages, network }) => {
  await initSim();
  const script = throughChapter();
  const seconds = script.length / 60;
  test.setTimeout((seconds + 120) * 1000);
  for (const page of pages) await network.join(page);
  network.delayMs = 50;
  network.lossPercent = 2;
  await meet(pages);
  const from = await press(pages, script);

  // Pictures, sounds and code that is used for the first time are in after half a minute.
  const WARM = 30;
  await expect.poll(() => tickOf(pages[0]), { timeout: (WARM + 20) * 1000 }).toBeGreaterThan(from + WARM * 60);
  const before = await Promise.all(pages.map(memoryOf));
  const at = Date.now();
  for (const page of pages) await expect(says(page, 'You made it!')).toBeVisible({ timeout: (seconds + 60) * 1000 });
  const after = await Promise.all(pages.map(memoryOf));
  const minutes = (Date.now() - at) / 60_000;

  for (const page of pages) expect(await page.evaluate(() => window.__grey!.view.room)).toBe(crookedSteeple.rooms.length - 1);
  await expectSamePrints(pages);
  for (const [i, page] of pages.entries()) {
    const stats = await page.evaluate(() => window.__grey!.stats);
    const grown = (after[i] - before[i]) / MB;
    console.log(`player ${i + 1}: ${(after[i] / MB).toFixed(1)} MB, ${grown.toFixed(1)} MB more after ${minutes.toFixed(1)} minutes; ${stats.replayed} steps replayed, ${stats.stalls} stalls`);
    expect(stats.replayed).toBeGreaterThan(0);
    // It goes up and down by 2 to 4 MB, so a few minutes say nothing about twenty. In three games one after the other it
    // stayed between 109 and 113 MB, and was lower at the end (28 December 2026).
    expect(grown, 'MB more').toBeLessThan(8);
  }
});
