import { expect, test as base, type BrowserContext, type Page } from '@playwright/test';
import type {} from '../src/app/testHook';
import { address, printsOf, watchErrors, type Windows } from './helpers';
import { Network } from './network';

declare global {
  interface Window {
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
export const test = base.extend<Fixtures>({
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

export const click = (page: Page, name: string): Promise<void> => page.getByRole('button', { name }).click();
/** What is on the page to be seen, without what only screen readers are told. */
export const says = (page: Page, words: string) => page.locator('#page').getByText(words);
export const title = (page: Page) => page.getByRole('heading', { level: 1 });
export const isPlaying = (page: Page) => expect.poll(() => page.evaluate(() => window.__grey?.session.status), { timeout: 20_000 }).toBe('playing');

/** One makes a room; the link is what the other gets sent. */
export async function makeRoom(page: Page): Promise<string> {
  await page.goto('/');
  await click(page, 'Play together');
  await expect(title(page)).toHaveText('Waiting for your friend');
  return page.getByLabel('Send your friend this link').inputValue();
}

/** The first page is Wren's, who made the room, and the second Bodkin's. Both play. */
export async function meet(pages: Windows): Promise<string> {
  const link = await makeRoom(pages[0]);
  await pages[1].goto(link);
  await click(pages[1], 'Join');
  await getReady(pages);
  return link;
}

export async function getReady(pages: Windows): Promise<void> {
  await click(pages[0], 'Wren');
  await click(pages[1], 'Bodkin');
  for (const page of pages) await click(page, 'Ready');
  for (const page of pages) await isPlaying(page);
}

export const xOf = (page: Page, hero: 0 | 1): Promise<number> => page.evaluate((hero) => window.__grey!.view.heroes[hero].pos.x, hero);

/** Both have come to the same fingerprints, and in the same game. */
export async function expectSamePrints(pages: Windows, least = 2): Promise<void> {
  for (const page of pages) await expect.poll(async () => (await printsOf(page)).length).toBeGreaterThanOrEqual(least);
  const [wren, bodkin] = await Promise.all(pages.map(printsOf));
  const both = Math.min(wren.length, bodkin.length);
  expect(wren.slice(0, both)).toEqual(bodkin.slice(0, both));
  for (const page of pages) expect(await page.evaluate(() => window.__grey!.stats.mismatches)).toBe(0);
}
