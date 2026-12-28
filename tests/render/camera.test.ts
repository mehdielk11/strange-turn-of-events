import { expect, test } from 'vitest';
import { Camera, rollOf } from '../../src/render/camera';
import { greyRoom } from '../../src/sim/levels/grey';
import { quarterTurn, turned } from '../../src/sim/room';
import { DT, LONG_AGO, SHAKE_TICKS } from '../../src/sim/tuning';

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

test('when the tower falls the picture is turned back by a quarter, and rolls until it is level', () => {
  const angles = Array.from({ length: 100 }, (_, steps) => rollOf({ turned: steps, shaking: 0 }, false).angle);
  expect(angles[0]).toBeCloseTo(Math.PI / 2);
  angles.slice(1).forEach((angle, i) => {
    expect(angle).toBeLessThanOrEqual(angles[i]);
    expect(angles[i] - angle).toBeLessThan(0.03);
  });
  expect(angles[90]).toBeCloseTo(0);
  expect(rollOf({ turned: LONG_AGO, shaking: 0 }, false)).toEqual({ angle: 0, x: 0, y: expect.closeTo(0), light: 1 });
});

test('who wants no camera movement sees no shaking and no roll, but a short moment in the dark', () => {
  const before = Array.from({ length: SHAKE_TICKS }, (_, i) => rollOf({ turned: LONG_AGO, shaking: i + 1 }, true));
  const after = Array.from({ length: 60 }, (_, steps) => rollOf({ turned: steps, shaking: 0 }, true));
  for (const roll of [...before, ...after]) expect(roll).toMatchObject({ angle: 0, x: 0, y: 0 });
  expect(before[0].light).toBe(1);
  expect(before.at(-1)!.light).toBeLessThan(0.1);
  expect(after[0].light).toBe(0);
  expect(after.at(-1)!.light).toBe(1);
});

test('the camera of the fallen room goes on from where the one before it looked', () => {
  const pair = [{ x: 0, y: 3 }, { x: 1, y: 3 }];
  const before = new Camera(greyRoom);
  const shot = before.follow(pair, 1920, 900, DT);
  const after = new Camera(quarterTurn(greyRoom));
  after.turnFrom(before);
  // No time has passed.
  const next = after.follow(pair.map(turned), 1920, 900, 0);
  expect(next.x).toBeCloseTo(turned(shot).x);
  expect(next.y).toBeCloseTo(turned(shot).y);
  expect(next.zoom).toBeCloseTo(shot.zoom);
});
