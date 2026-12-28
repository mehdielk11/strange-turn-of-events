import type { Renderer } from 'pixi.js';
import { afterEach, expect, test, vi } from 'vitest';
import { Paintings } from '../../src/render/backdrop';
import { moodOf } from '../../src/render/palette';

afterEach(() => void vi.unstubAllGlobals());

/** The paintings of a scene, and a line on which each comes only when it is let through. */
function start() {
  const bitmaps: { width: number; height: number; close: () => void }[] = [];
  const line = { arrive: () => {}, decoded: () => {} };
  vi.stubGlobal('fetch', () => new Promise((resolve) => (line.arrive = () => resolve({ ok: true, blob: async () => ({}) }))));
  vi.stubGlobal('createImageBitmap', () => new Promise((resolve) => {
    bitmaps.push({ width: 4, height: 4, close: vi.fn() });
    line.decoded = () => resolve(bitmaps.at(-1));
  }));
  const initSource = vi.fn();
  return { bitmaps, line, initSource, paintings: new Paintings({ texture: { initSource } } as unknown as Renderer) };
}
const mood = moodOf('The Snap');

test('a painting that is ready only after its scene has gone is given to nobody, and is freed', async () => {
  const { bitmaps, line, initSource, paintings } = start();
  const loading = paintings.load(mood);
  line.arrive();
  await vi.waitFor(() => expect(bitmaps).toHaveLength(1));
  paintings.destroy();
  line.decoded();
  await loading;
  expect(initSource).not.toHaveBeenCalled();
  expect(paintings.get(mood)).toBeNull();
  expect(bitmaps[0].close).toHaveBeenCalledTimes(1);
});

test('those that are there are freed with their scene, and none is loaded after it', async () => {
  const { bitmaps, line, initSource, paintings } = start();
  const loading = paintings.load(mood);
  line.arrive();
  await vi.waitFor(() => expect(bitmaps).toHaveLength(1));
  line.decoded();
  await loading;
  expect(initSource).toHaveBeenCalledTimes(1);
  const texture = paintings.get(mood)!;
  paintings.destroy();
  expect(texture.destroyed).toBe(true);
  expect(bitmaps[0].close).toHaveBeenCalledTimes(1);
  await paintings.load(moodOf('Rotten Floors'));
  expect(bitmaps).toHaveLength(1);
});
