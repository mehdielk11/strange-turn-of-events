import { expect, test } from '@playwright/test';
import { watchErrors } from './helpers';

test('leaving and playing again leaves nothing of the picture behind', async ({ context }) => {
  const errors = watchErrors(context);
  const page = await context.newPage();
  await page.goto('/');
  /** Draws the first rooms for a while and leaves. Returns which of what it made is still in use: graphics contexts and canvases. */
  const play = () =>
    page.evaluate(async () => {
      const load = (path: string) => import(/* @vite-ignore */ path);
      const [{ Scene }, { RoomChange }, { crookedSteeple }, { initSim, SimWorld }] = await Promise.all(['/src/render/scene.ts', '/src/render/roomChange.ts', '/src/sim/levels/index.ts', '/src/sim/world.ts'].map(load));
      await initSim();
      const stage = document.createElement('div');
      stage.style.cssText = 'position: fixed; inset: 0';
      document.body.append(stage);
      const scene = await Scene.create(stage, crookedSteeple.rooms);
      const world = new SimWorld(crookedSteeple.rooms);
      const change = new RoomChange(crookedSteeple.rooms);
      for (let i = 0; i < 30; i++) {
        world.step([0, 0]);
        const view = world.view();
        scene.draw(change.draw(view, 0, view.tick, 1 / 60), 1 / 60, { marks: [], count: '3', emotes: ['laugh', null], made: [1, 0], bubble: { who: 1, words: 'Hm.' }, crow: true, hint: { x: 1, y: 1 } });
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }
      const canvas = stage.querySelector('canvas')!;
      const gl = canvas.getContext('webgl2')!;
      const kept = ((window as unknown as { __kept: WeakRef<object>[] }).__kept ??= []);
      kept.push(new WeakRef(scene), new WeakRef(canvas));
      scene.destroy();
      world.dispose();
      stage.remove();
      return { canvases: document.querySelectorAll('canvas').length, isLost: gl.isContextLost() };
    });
  const chrome = await context.newCDPSession(page);
  for (let i = 0; i < 3; i++) expect(await play()).toEqual({ canvases: 0, isLost: true });
  await expect
    .poll(async () => {
      await chrome.send('HeapProfiler.collectGarbage');
      return page.evaluate(() => (window as unknown as { __kept: WeakRef<object>[] }).__kept.filter((ref) => ref.deref()).length);
    }, { timeout: 10_000 })
    .toBe(0);
  expect(errors).toEqual([]);
});
