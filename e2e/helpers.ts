import { expect, type BrowserContext, type Page } from '@playwright/test';
import { runScript, type Script } from '../src/app/testHook';
import { PRINT_EVERY } from '../src/net/tuning';
import { Btn, type Buttons } from '../src/sim/buttons';
import { RESET_TICKS } from '../src/sim/tuning';
import { initSim } from '../src/sim/world';
import { randomButtons } from '../tests/sim/helpers';
import { solutions } from '../tests/sim/solutions';

/** Player 1's window and player 2's, connected. */
export type Windows = [Page, Page];

/** Opens the game as a player does. Playwright lets both windows think that they have the focus. */
export async function openGame(context: BrowserContext): Promise<Windows> {
  const wren = await context.newPage();
  await wren.goto('/grey.html');
  const [bodkin] = await Promise.all([context.waitForEvent('page'), wren.getByRole('button', { name: 'Start the grey room' }).click()]);
  await expectConnected([wren, bodkin]);
  return [wren, bodkin];
}

export async function expectConnected(windows: Windows): Promise<void> {
  for (const page of windows) await expect(page.locator('#status')).toHaveText('Connected', { timeout: 20_000 });
}

/** Moves the sliders in player 1's window, which sets both windows. */
export async function setLag([wren, bodkin]: Windows, pingMs: number, lossPercent: number): Promise<void> {
  await wren.locator('#ping').fill(String(pingMs));
  await wren.locator('#loss').fill(String(lossPercent));
  for (const page of [wren, bodkin]) {
    await expect(page.locator('output[for=ping]')).toHaveText(`${pingMs} ms`);
    await expect(page.locator('output[for=loss]')).toHaveText(`${lossPercent}%`);
  }
}

/** Has each window's player press their half of the script, from this tick or from about two seconds from now. Returns the first tick. */
export async function press(windows: Windows, script: Script, at?: number): Promise<number> {
  const from = at ?? (await tickOf(windows[0])) + 120;
  for (const page of windows) await page.evaluate(([s, f]) => window.__grey!.press(s, f), [script, from] as const);
  for (const page of windows) expect(await tickOf(page), 'the presses came too late').toBeLessThan(from);
  return from;
}

export const tickOf = (page: Page): Promise<number> => page.evaluate(() => window.__grey!.view.tick);

/** The fingerprints of the window's game so far, as pairs of tick and fingerprint. */
export const printsOf = (page: Page): Promise<[number, number][]> => page.evaluate(() => [...window.__grey!.prints]);

/** The fingerprints a world has that never had to guess. */
export async function printsInNode(script: Script): Promise<[number, number][]> {
  await initSim();
  const prints: [number, number][] = [];
  runScript(script, (world, tick) => {
    if (tick % PRINT_EVERY === 0) prints.push([tick, world.fingerprint()]);
  });
  return prints;
}

/** Notes what goes wrong in any window. The list must stay empty. */
export function watchErrors(context: BrowserContext): string[] {
  const errors: string[] = [];
  context.on('weberror', (e) => errors.push(String(e.error())));
  context.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text());
  });
  return errors;
}

/** Steps of the recorded solution that take both from the spawns out over the gap. */
const TO_THE_GAP = 120;

/**
 * Out over the gap, then any buttons for both, so that they swing, hang, fall and climb. Every 1,000 steps both hold
 * Reset and it begins again, as chance would leave them where the chain is slack.
 */
export function randomPlay(steps: number, seed = 1): [Buttons, Buttons][] {
  const random = randomButtons(seed);
  return Array.from({ length: steps }, (_, step) => {
    const i = step % 1000;
    if (i < TO_THE_GAP) return solutions.crossGap[i];
    return i < 1000 - RESET_TICKS ? random() : [Btn.Reset, Btn.Reset];
  });
}

let visitors = 0;
/** The room server lets one address do some things only 10 times a minute. So every visitor comes from an address of its own. */
export const address = (worker: number): string => `198.18.${worker}.${++visitors}`;
