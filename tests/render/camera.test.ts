import { expect, test } from 'vitest';
import { Camera } from '../../src/render/camera';
import { greyRoom } from '../../src/sim/levels/grey';
import { DT } from '../../src/sim/tuning';

test.each([
  [1920, 900],
  [960, 880],
  [500, 700],
])('both heroes stay in a view of %i by %i, however they move', (width, height) => {
  const camera = new Camera(greyRoom);
  let y = 3;
  let vy = 0;
  for (let i = 0; i < 400; i++) {
    vy = i % 100 === 0 ? 8 : vy - 25 * DT;
    y = i % 100 === 0 ? 3 : Math.max(-8, y + vy * DT);
    const wren = { x: Math.sin(i / 20) * 10, y };
    const bodkin = { x: wren.x + Math.cos(i / 13) * 4, y: Math.max(0.5, y + Math.sin(i / 13) * 3) };
    const { x, y: middle, zoom } = camera.follow([wren, bodkin], width, height, DT);
    for (const hero of [wren, bodkin]) {
      // Half a hero's size, and a little room.
      expect(Math.abs(hero.x - x) + 0.3).toBeLessThan(width / 2 / zoom);
      expect(Math.abs(hero.y - middle) + 0.6).toBeLessThan(height / 2 / zoom);
    }
  }
});

test('the camera glides after small moves and jumps after big ones', () => {
  const camera = new Camera(greyRoom);
  const pair = (x: number) => [{ x, y: 0.5 }, { x: x + 1, y: 0.5 }];
  const from = camera.follow(pair(0), 1920, 900, DT).x;
  const glide = camera.follow(pair(0.5), 1920, 900, DT).x - from;
  expect(glide).toBeGreaterThan(0);
  expect(glide).toBeLessThan(0.25);
  camera.follow(pair(-6), 1920, 900, DT);
  const settled = new Camera(greyRoom).follow(pair(-6), 1920, 900, DT).x;
  expect(camera.follow(pair(-6), 1920, 900, DT).x).toBeCloseTo(settled);
});
