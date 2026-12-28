import { expect, test } from 'vitest';
import { Motion } from '../../src/render/motion';
import type { Vec } from '../../src/sim/math';
import { DT } from '../../src/sim/tuning';
import type { HeroView, WorldView } from '../../src/sim/world';
import { block } from '../sim/helpers';

const still = { x: 0, y: 0 };
const hero = (pos: Vec, vel: Vec = still): HeroView => ({ pos, vel, grounded: true, bracing: false, heavy: false, grabbing: false, grip: 1, glowing: false, sinceJump: 30, tugWait: 0, climb: null, edge: null });
const view = (tick: number, wren: HeroView, bodkin: HeroView): WorldView => ({
  tick,
  heroes: [wren, bodkin],
  bends: [],
  taut: false,
  chained: true,
  room: 0,
  since: tick,
  restarted: false,
  finished: false,
  finishedAt: null,
  fails: 0,
  failedAt: null,
  ghosts: [],
  cracked: [],
  bell: null, shaking: 0, way: 'lanterns', lantern: null, chimes: [], winds: [], turned: 1e6,
});

test('a frame between two ticks shows the heroes that much further on', () => {
  const motion = new Motion(() => []);
  const v = view(1, hero({ x: 0, y: 1 }, { x: 6, y: 0 }), { ...hero({ x: 3, y: 1 }), grounded: false });
  const drawn = motion.draw(v, 0.5, DT);
  expect(drawn.heroes[0].pos.x).toBeCloseTo(0.05);
  // In the air, gravity is part of the way to the next tick.
  expect(drawn.heroes[1].pos.y).toBeCloseTo(1 - (0.5 * 25) / 3600);
  expect(v.heroes[0].pos.x).toBe(0);
});

test('a hero about to land is not drawn inside the floor', () => {
  const motion = new Motion(() => [block(-5, 5, -1, 0)]);
  const falling = { ...hero({ x: 0, y: 0.55 }, { x: 0, y: -15 }), grounded: false };
  const drawn = motion.draw(view(1, falling, falling), 1, DT);
  for (const h of drawn.heroes) expect(h.pos.y).toBeCloseTo(0.5);
});

test('both heroes slide from where a correction finds them to the right place over 100 ms', () => {
  const motion = new Motion(() => []);
  const wrong = view(1, hero({ x: 0, y: 0 }), hero({ x: 3, y: 0 }));
  const right = view(1, hero({ x: -0.5, y: 0 }), hero({ x: 3.5, y: 0 }));
  motion.draw(wrong, 0, 0.02);
  motion.correct(wrong, right);
  const seen = Array.from({ length: 7 }, () => motion.draw(right, 0, 0.02).heroes);
  [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.5].forEach((moved, i) => {
    expect(seen[i][0].pos.x).toBeCloseTo(-moved);
    expect(seen[i][1].pos.x).toBeCloseTo(3 + moved);
  });
});

test('a correction between two ticks begins where the last frame showed the hero', () => {
  const motion = new Motion(() => []);
  const wrong = view(1, hero({ x: 0, y: 0 }), hero({ x: 3, y: 0 }));
  const right = view(1, hero({ x: 0.2, y: 0 }, { x: 4, y: 0 }), hero({ x: 3, y: 0 }));
  expect(motion.draw(wrong, 0.5, DT).heroes[0].pos.x).toBe(0);
  motion.correct(wrong, right);
  expect(motion.draw(right, 0.5, DT).heroes[0].pos.x).toBeCloseTo(0);
});

test('what happens after the corrected tick, such as an own press, is shown at once', () => {
  const motion = new Motion(() => []);
  const wrong = view(1, hero({ x: 0, y: 0 }), hero({ x: 3, y: 0 }));
  const right = view(1, hero({ x: -0.3, y: 0 }), hero({ x: 3, y: 0 }));
  motion.draw(wrong, 0, DT);
  motion.correct(wrong, right);
  const jumping = hero({ x: -0.3, y: 0.145 }, { x: 0, y: 8.7 });
  const { pos } = motion.draw(view(2, jumping, hero({ x: 3, y: 0 })), 0, DT).heroes[0];
  expect(pos.x).toBeCloseTo(0);
  expect(pos.y).toBeCloseTo(0.145);
});

test('several corrections before one frame add up', () => {
  const motion = new Motion(() => []);
  const at = (tick: number, x: number) => view(tick, hero({ x, y: 0 }), hero({ x: 3, y: 0 }));
  motion.draw(at(1, 0), 0, DT);
  motion.correct(at(1, 0), at(1, 0.2));
  motion.correct(at(2, 0.2), at(2, 0.5));
  expect(motion.draw(at(2, 0.5), 0, DT).heroes[0].pos.x).toBeCloseTo(0);
});

test('a hero on its way to the right place is not drawn inside a wall', () => {
  // The hero was shown on top of the block, but was really pulled off it and stands beside it.
  const wall = block(-2, 0, -5, 0);
  const motion = new Motion(() => [wall]);
  const wrong = view(1, hero({ x: -0.4, y: 0.5 }), hero({ x: 3, y: 0.5 }));
  const right = view(1, hero({ x: 0.26, y: -0.6 }), hero({ x: 3, y: 0.5 }));
  motion.draw(wrong, 0, 0.01);
  motion.correct(wrong, right);
  const seen = Array.from({ length: 11 }, () => motion.draw(right, 0, 0.01).heroes[0].pos);
  expect(seen[0].x).toBeCloseTo(-0.4);
  expect(seen[0].y).toBeCloseTo(0.5);
  // The straight way leads through the block: down the side of it instead.
  for (const { x, y } of seen) expect(Math.hypot(Math.max(0, x), Math.max(0, y - 0.25))).toBeGreaterThan(0.249);
  seen.slice(1).forEach(({ y }, i) => expect(y).toBeLessThanOrEqual(seen[i].y));
  expect(seen[10].x).toBeCloseTo(0.26);
  expect(seen[10].y).toBeCloseTo(-0.6);
});

test('a partner that changes course without a correction is drawn where it is', () => {
  const motion = new Motion(() => []);
  motion.draw(view(1, hero({ x: 3, y: 0 }, { x: 5, y: 0 }), hero(still)), 0, DT);
  expect(motion.draw(view(2, hero({ x: 3, y: 0 }), hero(still)), 0, DT).heroes[0].pos.x).toBe(3);
});

test('a return to a safe place or a restart is a jump, also in the middle of a correction', () => {
  const sliding = () => {
    const motion = new Motion(() => []);
    const wrong = view(51, hero({ x: 0.5, y: -7 }), hero({ x: 3, y: 0 }));
    const right = view(51, hero({ x: 0, y: -7 }), hero({ x: 3.5, y: 0 }));
    motion.draw(wrong, 0, DT);
    motion.correct(wrong, right);
    const { heroes } = motion.draw(right, 0, DT);
    expect(heroes[0].pos.x).toBeCloseTo(0.5);
    expect(heroes[1].pos.x).toBeCloseTo(3);
    return { motion, right };
  };
  const xs = (v: WorldView) => v.heroes.map((h) => h.pos.x);

  // Only Wren was put back far, but both were put back: in a new tick,
  const back = (tick: number) => view(tick, hero({ x: 0.1, y: 0 }), hero({ x: 3.2, y: 0 }));
  expect(xs(sliding().motion.draw(back(52), 0, DT))).toEqual([0.1, 3.2]);
  // or as a correction shows, also when more ticks follow in the same frame.
  for (const tick of [51, 52]) {
    const { motion, right } = sliding();
    motion.correct(right, back(51));
    expect(xs(motion.draw(back(tick), 0, DT))).toEqual([0.1, 3.2]);
  }
  expect(xs(sliding().motion.draw(view(0, hero({ x: 0, y: -7 }), hero({ x: 3, y: 0 })), 0, DT))).toEqual([0, 3]);
});

test('a hero who holds on to a wall is not drawn sinking, and only what is solid in that world is in the way', () => {
  const platform = block(-1, 1, -0.3, 0);
  const motion = new Motion((v) => (v.ghosts[0] ? [platform] : []));
  const falling = { ...hero({ x: 0, y: 0.52 }, { x: 0, y: -9 }), grounded: false };
  const holding = { ...hero({ x: 3, y: 5 }), grounded: false, grabbing: true };
  const at = (tick: number, solid: boolean) => motion.draw({ ...view(tick, falling, holding), ghosts: [solid] }, 1, DT).heroes;
  expect(at(1, true)[0].pos.y).toBeCloseTo(0.5);
  expect(at(1, true)[1].pos).toEqual({ x: 3, y: 5 });
  expect(at(1, false)[0].pos.y).toBeLessThan(0.4);
});
