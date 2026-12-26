import { expect, test } from 'vitest';
import { Motion } from '../../src/render/motion';
import type { Vec } from '../../src/sim/math';
import { DT } from '../../src/sim/tuning';
import type { HeroView, WorldView } from '../../src/sim/world';
import { block } from '../sim/helpers';

const still = { x: 0, y: 0 };
const hero = (pos: Vec, vel: Vec = still): HeroView => ({ pos, vel, grounded: true, bracing: false, heavy: false });
const view = (tick: number, wren: HeroView, bodkin: HeroView): WorldView => ({
  tick,
  heroes: [wren, bodkin],
  bends: [],
  taut: false,
  won: false,
});

test('a frame between two ticks shows the heroes that much further on', () => {
  const motion = new Motion([], 1);
  const v = view(1, hero({ x: 0, y: 1 }, { x: 6, y: 0 }), { ...hero({ x: 3, y: 1 }), grounded: false });
  const drawn = motion.draw(v, 0.5, false, DT);
  expect(drawn.heroes[0].pos.x).toBeCloseTo(0.05);
  // In the air, gravity is part of the way to the next tick.
  expect(drawn.heroes[1].pos.y).toBeCloseTo(1 - (0.5 * 25) / 3600);
  expect(v.heroes[0].pos.x).toBe(0);
});

test('a hero about to land is not drawn inside the floor', () => {
  const motion = new Motion([block(-5, 5, -1, 0)], 1);
  const falling = { ...hero({ x: 0, y: 0.55 }, { x: 0, y: -15 }), grounded: false };
  const drawn = motion.draw(view(1, falling, falling), 1, false, DT);
  for (const h of drawn.heroes) expect(h.pos.y).toBeCloseTo(0.5);
});

test('a corrected partner slides to the right place over 100 ms; the own hero is there at once', () => {
  const motion = new Motion([], 1);
  motion.draw(view(1, hero({ x: 0, y: 0 }), hero({ x: 3, y: 0 })), 0, false, 0.02);
  const right = view(2, hero({ x: 0.4, y: 0 }), hero({ x: 3.5, y: 0 }));
  const seen = [motion.draw(right, 0, true, 0.02)];
  for (let i = 0; i < 5; i++) seen.push(motion.draw(right, 0, false, 0.02));
  expect(seen.map((v) => v.heroes[0].pos.x)).toEqual([0.4, 0.4, 0.4, 0.4, 0.4, 0.4]);
  const partner = seen.map((v) => v.heroes[1].pos.x);
  [3, 3.1, 3.2, 3.3, 3.4, 3.5].forEach((x, i) => expect(partner[i]).toBeCloseTo(x));
});

test('a partner that changes course without a correction is drawn where it is', () => {
  const motion = new Motion([], 0);
  motion.draw(view(1, hero({ x: 3, y: 0 }, { x: 5, y: 0 }), hero(still)), 0, false, DT);
  expect(motion.draw(view(2, hero({ x: 3, y: 0 }), hero(still)), 0, false, DT).heroes[0].pos.x).toBe(3);
});

test('a return to a safe place or a restart is a jump, also in the middle of a correction', () => {
  const motion = new Motion([], 1);
  const start = () => {
    motion.draw(view(50, hero({ x: 0, y: -7 }), hero({ x: 3, y: 0 })), 0, false, DT);
    const sliding = motion.draw(view(51, hero({ x: 0, y: -7 }), hero({ x: 3.5, y: 0 })), 0, true, DT);
    expect(sliding.heroes[1].pos.x).toBeCloseTo(3);
  };
  start();
  // Only Wren was put back far, but both were put back.
  expect(motion.draw(view(52, hero({ x: 0, y: 0 }), hero({ x: 3.2, y: 0 })), 0, true, DT).heroes[1].pos.x).toBe(3.2);
  start();
  expect(motion.draw(view(0, hero({ x: 0, y: -7 }), hero({ x: 3, y: 0 })), 0, true, DT).heroes[1].pos.x).toBe(3);
});
