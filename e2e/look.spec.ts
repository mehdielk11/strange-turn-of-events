import { expect, test } from '@playwright/test';
import type {} from './look/main';
import { crookedSteeple } from '../src/sim/levels';
import { expectReadable } from './looks';
import { title } from './players';

const SIZES = [[1920, 1080], [1366, 768], [2560, 1080], [640, 420]] as const;
/** After the Topple the heroes come into the next room out of the one before, which this page can't show. */
const TICKS = 240;

for (const [i, room] of crookedSteeple.rooms.entries()) {
  test(`${room.name}: both heroes stay in view at every size, and drawing is quick`, async ({ browser, baseURL }) => {
    const page = await browser.newPage({ baseURL, viewport: { width: 1920, height: 1080 } });
    await page.goto(`/e2e/look/index.html?room=${i + 1}`);
    await expect.poll(() => page.evaluate(() => Boolean(window.__look)), { timeout: 30_000 }).toBe(true);
    let goesOn = true;
    for (let n = 0; goesOn && n < 4 * SIZES.length; n++) {
      const [width, height] = SIZES[n % SIZES.length];
      await page.setViewportSize({ width, height });
      const seen = await page.evaluate(async (ticks) => {
        const look = window.__look!;
        let goesOn = true;
        const places: { x: number; y: number }[] = [];
        for (let t = 0; goesOn && t < ticks; t += 20) {
          goesOn = await look.advance(20);
          places.push(...look.heroes());
        }
        return { goesOn, places };
      }, TICKS / 2);
      goesOn = seen.goesOn;
      const { width: w, height: h } = (await page.locator('#stage').boundingBox())!;
      for (const { x, y } of seen.places) {
        expect(x > 0 && x < w && y > 0 && y < h, `a hero at ${x.toFixed()}, ${y.toFixed()} of ${w} x ${h}`).toBe(true);
      }
    }
    const times = await page.evaluate(() => window.__look!.times);
    const mean = times.reduce((a, b) => a + b, 0) / times.length;
    console.log(`${room.name}: drawing takes ${mean.toFixed(2)} ms on average`);
    expect(mean).toBeLessThan(4);
    await page.close();
  });
}

test('a browser without WebGL shows a message', async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
    Object.defineProperty(navigator, 'gpu', { value: undefined });
  });
  await page.goto('/');
  await expect(title(page)).toHaveText('The picture can’t start');
  await expectReadable(page, 'no picture');
});
