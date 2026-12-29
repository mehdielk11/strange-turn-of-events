import { expect, test } from 'vitest';
import { Camera, rollOf, type Roll, type Shot } from '../../src/render/camera';
import { crookedSteeple } from '../../src/sim/levels';
import { greyRoom } from '../../src/sim/levels/grey';
import type { Vec } from '../../src/sim/math';
import { turned } from '../../src/sim/room';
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

/** Pixels from the middle of the screen, to the right and up, as `Scene.draw` has it. */
const seenAt = (p: Vec, shot: Shot, roll: Roll): Vec => {
  const [x, y] = [p.x - shot.x + roll.x, p.y - shot.y + roll.y];
  const [cos, sin] = [Math.cos(roll.angle), Math.sin(roll.angle)];
  return { x: (x * cos - y * sin) * shot.zoom, y: (x * sin + y * cos) * shot.zoom };
};

const standing = crookedSteeple.rooms.findIndex((r) => r.topples);
const [before, after] = crookedSteeple.rooms.slice(standing, standing + 2);
const hanging: [Vec, Vec] = [{ x: 1.2, y: 1.4 }, { x: -0.8, y: 4 }];

test.each([
  [1920, 960],
  [1280, 600],
  [400, 700],
])('as the tower falls nothing jumps on a screen of %i by %i, and both stay in view until the picture is level', (width, height) => {
  const [camera, next] = [new Camera(before), new Camera(after)];
  let shot = camera.follow(hanging, width, height, DT);
  for (let i = 0; i < 120; i++) shot = camera.follow(hanging, width, height, DT);
  const last = hanging.map((p) => seenAt(p, shot, rollOf({ turned: LONG_AGO, shaking: 1 }, false)));
  next.turnFrom(camera);
  // They come down on what was the right wall.
  const heroes = hanging.map(turned);
  for (let since = 0; since < 180; since++) {
    const roll = rollOf({ turned: since, shaking: 0 }, false);
    shot = next.follow(heroes, width, height, DT);
    heroes.forEach((p, i) => {
      const at = seenAt(p, shot, roll);
      if (since === 0) expect(Math.hypot(at.x - last[i].x, at.y - last[i].y) / shot.zoom).toBeLessThan(0.25);
      expect(Math.abs(at.x), `after ${since}`).toBeLessThan(width / 2);
      expect(Math.abs(at.y), `after ${since}`).toBeLessThan(height / 2);
      p.y = Math.max(-4.7, p.y - 6 * DT);
    });
  }
  expect(rollOf({ turned: 180, shaking: 0 }, false)).toMatchObject({ angle: 0, light: 1 });
});

test('who wants less movement sees neither shaking nor rolling, but the fall in the dark', () => {
  for (let shaking = SHAKE_TICKS; shaking > 0; shaking--) expect(rollOf({ turned: LONG_AGO, shaking }, true)).toMatchObject({ angle: 0, x: 0, y: 0 });
  expect(rollOf({ turned: LONG_AGO, shaking: SHAKE_TICKS }, true).light).toBe(0);
  const lights = Array.from({ length: 60 }, (_, since) => rollOf({ turned: since, shaking: 0 }, true));
  expect(lights[0]).toMatchObject({ angle: 0, x: 0, y: 0, light: 0 });
  expect(lights.at(-1)).toMatchObject({ angle: 0, light: 1 });
});

test('who wants less movement gets no looking ahead, and no zoom but what it takes to see both', () => {
  const [calm, lively] = [new Camera(greyRoom), new Camera(greyRoom)];
  const pair = (apart: number) => [{ x: 0, y: 0.5 }, { x: apart, y: 0.5 }];
  const first = calm.follow(pair(1), 800, 880, DT, 0, true);
  lively.follow(pair(1), 800, 880, DT);
  for (let i = 0; i < 120; i++) {
    const shot = calm.follow(pair(1), 800, 880, DT, 5, true);
    expect(shot.x).toBeCloseTo(first.x);
    expect(lively.follow(pair(1), 800, 880, DT, 5).x).toBeGreaterThanOrEqual(first.x - 1e-6);
  }
  expect(lively.follow(pair(1), 800, 880, DT, 5).x).toBeGreaterThan(first.x + 0.5);
  for (let apart = 1; apart < 4; apart += 0.1) expect(calm.follow(pair(apart), 800, 880, DT, 0, true).zoom).toBeCloseTo(first.zoom);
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

test('the picture is close while both stand, goes slowly wide while somebody swings, and comes back', () => {
  const camera = new Camera(greyRoom);
  const pair = [{ x: 0, y: 0.5 }, { x: 1, y: 0.5 }];
  const near = camera.follow(pair, 1280, 700, DT).zoom;
  const wide = Array.from({ length: 240 }, () => camera.follow(pair, 1280, 700, DT, 0, false, true).zoom);
  wide.forEach((zoom, i) => expect((wide[i - 1] ?? near) - zoom).toBeLessThan(near / 100));
  expect(wide.at(-1)!).toBeLessThan(near * 0.75);
  for (let i = 0; i < 240; i++) camera.follow(pair, 1280, 700, DT);
  expect(camera.follow(pair, 1280, 700, DT).zoom).toBeCloseTo(near, 0);
});
