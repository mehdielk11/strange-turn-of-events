import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import type { GameEvent } from '../src/app/events';
import { openGame, watchErrors } from './helpers';

declare global {
  interface Window {
    /** What goes to the loudspeakers, for each audio context that the page has made. */
    __ears: AnalyserNode[];
  }
}

const at = { x: 0, y: 0 };
const ofHeroes = (['jump', 'land', 'brace', 'tug', 'grab', 'slip', 'heavy', 'glow', 'fall', 'return'] as const).flatMap((t) =>
  ([0, 1] as const).flatMap((who): GameEvent[] => [0.14, 1].map((strength) => ({ t, who, at, strength }))),
);
const EVENTS: GameEvent[] = [
  ...ofHeroes,
  ...(['chainTight', 'chainSlack'] as const).flatMap((t) => [0, 0.3, 1].map((strength) => ({ t, strength }))),
  ...(['crack', 'ghostSolid', 'ring', 'snap'] as const).map((t) => ({ t, at })),
  { t: 'push', at, strength: 0 },
  { t: 'push', at, strength: 1 },
  { t: 'room', room: 1 },
  { t: 'topple' },
  { t: 'finished' },
];

/** Plays the events in a recording, all at once, at the volumes that a new player has. Returns its loudest sample, in dBFS. */
const peakOf = (page: Page, events: GameEvent[], seconds = 5): Promise<{ db: number; ends: number }> =>
  page.evaluate(
    async ([events, seconds]) => {
      const load = (path: string) => import(/* @vite-ignore */ path);
      const [{ Engine }, { Sound }, { loadSettings }] = [await load('/src/audio/engine.ts'), await load('/src/audio/sound.ts'), await load('/src/app/settings.ts')];
      const context = new OfflineAudioContext(2, 44100 * seconds, 44100);
      const engine = new Engine(context);
      engine.setVolumes(loadSettings());
      const sound = new Sound(0, [], engine);
      for (const event of events) sound.hear(event);
      const { playing } = engine;
      if (playing !== events.length) throw new Error(`${playing} sounds`);
      const buffer = await context.startRendering();
      let [peak, ends] = [0, 0];
      for (const side of [0, 1]) {
        const data = buffer.getChannelData(side);
        for (const v of data) peak = Math.max(peak, Math.abs(v));
        ends = Math.max(ends, Math.abs(data[0]), Math.abs(data[data.length - 1]));
      }
      return { db: 20 * Math.log10(peak), ends };
    },
    [events, seconds] as const,
  );

/** Notes every audio context, and listens to what it gives to the loudspeakers. */
async function listenIn(context: BrowserContext): Promise<void> {
  await context.addInitScript(() => {
    window.__ears = [];
    const { connect } = AudioNode.prototype;
    AudioNode.prototype.connect = function (this: AudioNode, to: AudioNode, ...rest: number[]) {
      if (to instanceof AudioDestinationNode && this.context instanceof AudioContext) {
        const ear = new AnalyserNode(this.context, { fftSize: 32768 });
        window.__ears.push(ear);
        (connect as (to: AudioNode) => AudioNode).call(this, ear);
      }
      return (connect as (...args: unknown[]) => AudioNode).call(this, to, ...rest);
    } as typeof connect;
  });
}

/** The loudest sample of the last 0.7 seconds; -1 while there is no audio at all. */
const heardIn = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const [ear] = window.__ears;
    if (!ear || ear.context.state !== 'running') return -1;
    const data = new Float32Array(ear.fftSize);
    ear.getFloatTimeDomainData(data);
    return data.reduce((most, v) => Math.max(most, Math.abs(v)), 0);
  });

const setVolumes = (page: Page, volumes: { music?: number; effects?: number }): Promise<void> =>
  page.evaluate(async (volumes) => {
    const path = '/src/app/settings.ts';
    (await import(/* @vite-ignore */ path)).saveSettings(volumes);
  }, volumes);

test('every event makes a sound between -40 and -6 dBFS peak, and nothing clips with 24 at once', async ({ page }) => {
  await page.goto('/');
  for (const event of EVENTS) {
    const { db, ends } = await peakOf(page, [event], 6);
    const name = JSON.stringify(event);
    expect(db, name).toBeGreaterThan(-40);
    expect(db, name).toBeLessThan(-6);
    // Neither jumps from silence into sound nor back.
    expect(ends, name).toBeLessThan(0.002);
  }
  const loudest = (['ring', 'crack', 'snap'] as const).map((t): GameEvent => ({ t, at }));
  const heavy: GameEvent[] = [{ t: 'chainTight', strength: 1 }, { t: 'land', who: 1, at, strength: 1 }, { t: 'topple' }];
  const { db } = await peakOf(page, Array.from({ length: 4 }, () => [...loudest, ...heavy]).flat());
  expect(db).toBeLessThan(-0.1);
});

test('no sound before the first press, no console errors, sound after it', async ({ context }) => {
  const errors = watchErrors(context);
  await listenIn(context);
  const page = await context.newPage();
  const other = await context.newPage();
  await page.goto('/grey.html?p=1');
  await other.goto('/grey.html?p=2');
  await page.bringToFront();
  await expect(page.locator('#status')).toHaveText('Connected', { timeout: 20_000 });
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => window.__ears.length)).toBe(0);
  await page.keyboard.press('KeyW');
  await expect.poll(() => heardIn(page), { timeout: 5000 }).toBeGreaterThan(0.01);
  // M turns it off, and on.
  await page.keyboard.press('KeyM');
  await page.waitForTimeout(1000);
  await page.keyboard.press('KeyW');
  await page.waitForTimeout(300);
  expect(await heardIn(page)).toBeLessThan(0.001);
  await page.keyboard.press('KeyM');
  await page.keyboard.press('KeyW');
  await expect.poll(() => heardIn(page), { timeout: 5000 }).toBeGreaterThan(0.01);
  // Nobody else is there any more: the game waits, and is quiet.
  await other.close();
  await expect(page.locator('#waiting')).toBeVisible();
  await expect.poll(() => heardIn(page), { timeout: 5000 }).toBeLessThan(0.001);
  expect(errors).toEqual([]);
});

test('muting music leaves effects, and the reverse', async ({ context }) => {
  const errors = watchErrors(context);
  await listenIn(context);
  const [wren] = await openGame(context);
  /** The loudest while she stands still, and as she jumps and lands. */
  const compare = async (): Promise<{ still: number; jumping: number }> => {
    // What sounded before has died away.
    await wren.waitForTimeout(3500);
    let still = 0;
    // Long enough for a bar with notes in it.
    for (let i = 0; i < 5; i++) {
      still = Math.max(still, await heardIn(wren));
      await wren.waitForTimeout(500);
    }
    await wren.keyboard.press('KeyW');
    await wren.waitForTimeout(650);
    return { still, jumping: await heardIn(wren) };
  };
  await wren.keyboard.press('KeyW');
  await setVolumes(wren, { music: 0, effects: 0.8 });
  const effects = await compare();
  expect(effects.still).toBeLessThan(0.001);
  expect(effects.jumping).toBeGreaterThan(0.02);
  await setVolumes(wren, { music: 0.5, effects: 0 });
  const music = await compare();
  expect(music.still).toBeGreaterThan(0.005);
  expect(music.jumping).toBeLessThan(2 * music.still + 0.01);
  await setVolumes(wren, { music: 0, effects: 0 });
  expect((await compare()).jumping).toBeLessThan(0.001);
  expect(errors).toEqual([]);
});

test('without Web Audio the game plays on, silently', async ({ context }) => {
  const errors = watchErrors(context);
  await context.addInitScript(() => {
    for (const name of ['AudioContext', 'AudioNode', 'AudioBuffer', 'OfflineAudioContext']) delete (window as unknown as Record<string, unknown>)[name];
  });
  const windows = await openGame(context);
  await windows[0].keyboard.press('KeyW');
  await windows[0].keyboard.press('KeyM');
  await expect.poll(() => windows[0].evaluate(() => window.__grey!.view.tick)).toBeGreaterThan(120);
  expect(errors).toEqual([]);
});

test('the sound takes less than 0.3 ms of a frame', async ({ context }) => {
  const [wren] = await openGame(context);
  await wren.evaluate(async () => {
    const path = '/src/audio/sound.ts';
    const { Sound } = await import(/* @vite-ignore */ path);
    const spent = ((window as unknown as { __spent: number[] }).__spent = [] as number[]);
    let now = 0;
    for (const name of ['hear', 'frame']) {
      const real = Sound.prototype[name];
      Sound.prototype[name] = function (...args: unknown[]) {
        const from = performance.now();
        real.apply(this, args);
        now += performance.now() - from;
        if (name === 'frame') {
          spent.push(now);
          now = 0;
        }
      };
    }
  });
  for (const key of ['KeyD', 'KeyA', 'KeyD', 'KeyA'] as const) {
    await wren.keyboard.down(key);
    for (let i = 0; i < 3; i++) {
      await wren.keyboard.press('KeyW');
      await wren.waitForTimeout(500);
    }
    await wren.keyboard.up(key);
  }
  const spent = await wren.evaluate(() => (window as unknown as { __spent: number[] }).__spent);
  const mean = spent.reduce((a, b) => a + b, 0) / spent.length;
  const sorted = [...spent].sort((a, b) => a - b);
  console.log(`sound: ${mean.toFixed(3)} ms a frame, 99 in 100 under ${sorted[Math.floor(spent.length * 0.99)].toFixed(2)}, most ${sorted.at(-1)!.toFixed(2)}`);
  expect(spent.length).toBeGreaterThan(100);
  expect(mean).toBeLessThan(0.3);
});
