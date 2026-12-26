import { beforeAll, expect, test } from 'vitest';
import { Btn } from '../../src/sim/buttons';
import { checkRoom } from '../../src/sim/levels/check';
import { quarterTurn, type Room } from '../../src/sim/room';
import { EXIT_TICKS, RESET_TICKS } from '../../src/sim/tuning';
import { initSim, SimWorld } from '../../src/sim/world';
import { block, chainLength, randomButtons, roomOf } from './helpers';
import { apart, BODKIN, copyOf, hero, make, pos, run, runUntil, WREN } from './play';

beforeAll(initSim);

const { Left, Right, Jump, Brace, Tug, Grab, Reset } = Btn;

/** They begin 8 m apart, with a wall between them that can be jumped over. The chain is waiting in the middle. */
const apartAtFirst: Room = roomOf(
  [block(-12, 12, -10, 0), block(-3.2, -3, 0, 1)],
  [{ x: -4.5, y: 0.5 }, { x: 3.5, y: 0.5 }],
  { chainFrom: block(-2.4, 9, 0, 6), exit: block(6, 8, 0, 1.5) },
);

const chained = (room: Room = apartAtFirst): ReturnType<typeof make> => {
  const w = make({ ...room, spawns: [{ x: -0.5, y: 0.5 }, { x: 1, y: 0.5 }] });
  runUntil(w, () => w.view().chained);
  return w;
};

test('without the chain nothing pulls: they go as far apart as they like, and Tug does nothing', () => {
  const w = make(apartAtFirst);
  expect(w.view()).toMatchObject({ chained: false, taut: false, bends: [] });
  run(w, 60, Left, Right);
  // As fast as somebody without a partner.
  expect(pos(w, WREN).x).toBeLessThan(-8.5);
  expect(pos(w, BODKIN).x).toBeGreaterThan(7.5);
  run(w, 60);
  const [wren, bodkin] = [pos(w, WREN), pos(w, BODKIN)];
  run(w, 30, Tug, 0);
  run(w, 30, 0, Tug);
  run(w, 30, Jump | Tug, Tug);
  run(w, 60);
  expect(apart(pos(w, WREN), wren)).toBeLessThan(0.01);
  expect(apart(pos(w, BODKIN), bodkin)).toBeLessThan(0.01);
  expect(w.view()).toMatchObject({ chained: false, taut: false, bends: [] });
});

test('without the chain a hero far from the other can hold on to a wall', () => {
  const room = roomOf([block(-12, 12, -10, 0), block(-12, -11, 0, 5)], [{ x: -10, y: 0.5 }, { x: 5, y: 0.5 }], { chainFrom: block(7, 9, 0, 2) });
  const w = make(room);
  run(w, 10, Left | Jump, 0);
  runUntil(w, () => hero(w, WREN).grabbing, Left | Grab, 0);
  const { y } = pos(w, WREN);
  run(w, 60, Grab, 0);
  expect(pos(w, WREN).y).toBe(y);
});

test('it snaps on once both are inside, not one alone, and tugs them towards each other', () => {
  const w = make(apartAtFirst);
  run(w, 300, 0, Left);
  expect(pos(w, BODKIN).x).toBeLessThan(-2.4);
  run(w, 24, 0, Right);
  run(w, 30);
  expect(Math.abs(pos(w, BODKIN).x)).toBeLessThan(2.3);
  expect(w.view().chained).toBe(false);
  runUntil(w, () => w.view().chained, Right | (pos(w, WREN).x < -3 ? Jump : 0), 0);
  const [wren, bodkin] = w.view().heroes;
  expect(wren.pos.x).toBeGreaterThan(-2.4);
  expect(wren.vel.x).toBeGreaterThan(3);
  expect(bodkin.vel.x).toBeLessThan(-3);
  const before = apart(wren.pos, bodkin.pos);
  run(w, 60);
  expect(apart(pos(w, WREN), pos(w, BODKIN))).toBeLessThan(before - 0.8);
  // And from now on it holds.
  run(w, 300, Brace, Right);
  expect(chainLength(w)).toBeLessThan(5.1);
  expect(w.view()).toMatchObject({ chained: true, taut: true });
});

test('it does not snap on through a wall, nor further than it is long', () => {
  const walled = { ...apartAtFirst, chainFrom: block(-8, 9, 0, 6) };
  const w = make({ ...walled, spawns: [{ x: -4, y: 0.5 }, { x: -2, y: 0.5 }] });
  run(w, 60);
  expect(w.view().chained).toBe(false);
  // Over the wall, both can see each other.
  runUntil(w, () => w.view().chained, Jump, Jump);
  expect(pos(w, WREN).y).toBeGreaterThan(1);
  expect(w.view().bends).toEqual([]);

  const far = make({ ...walled, spawns: [{ x: -2, y: 0.5 }, { x: 6, y: 0.5 }] });
  run(far, 60);
  expect(far.view().chained).toBe(false);
  runUntil(far, () => far.view().chained, 0, Left);
  expect(apart(pos(far, WREN), pos(far, BODKIN))).toBeLessThanOrEqual(5);
  expect(apart(pos(far, WREN), pos(far, BODKIN))).toBeGreaterThan(4.8);
});

test('nobody leaves without it', () => {
  const next = roomOf([block(-9, 9, -1, 0)], [{ x: 0, y: 0.5 }, { x: 1, y: 0.5 }]);
  const inExit = { ...apartAtFirst, spawns: [{ x: 6.5, y: 0.5 }, { x: 7.5, y: 0.5 }] satisfies Room['spawns'] };
  const without = new SimWorld([{ ...inExit, chainFrom: block(-9, -7, 0, 2) }, next]);
  run(without, 10 * EXIT_TICKS);
  expect(without.view().room).toBe(0);
  without.dispose();
  const withIt = new SimWorld([inExit, next]);
  run(withIt, 3 * EXIT_TICKS);
  // In the next room they have it from the start.
  expect(withIt.view()).toMatchObject({ room: 1, chained: true });
  withIt.dispose();
});

test('beginning again takes it off, and falling brings back whatever there was in the safe place', () => {
  const w = chained();
  run(w, RESET_TICKS, Reset, Reset);
  expect(w.view().chained).toBe(true);
  run(w, 1);
  // These start inside, so it snaps on again at once. Where they do not, it is gone.
  const outside = make(apartAtFirst);
  runUntil(outside, () => pos(outside, BODKIN).x < 0, Right, Left);
  runUntil(outside, () => outside.view().chained, Right | Jump, 0);
  run(outside, RESET_TICKS, Reset, Reset);
  expect(outside.view().chained).toBe(false);
  expect(pos(outside, BODKIN).x).toBeCloseTo(3.5, 1);

  const pit = { ...apartAtFirst, boxes: [block(-12, 4, -10, 0)], fallY: -5, chainFrom: block(3, 9, -4, 6), exit: block(3, 4, 0, 1) };
  const falls = make(pit);
  // She jumps, it snaps on in the air, and both go over the edge.
  runUntil(falls, () => pos(falls, WREN).x > 2, Right, 0);
  runUntil(falls, () => falls.view().chained, Right | Jump, Jump);
  expect(falls.view().heroes.map((h) => h.grounded)).toEqual([false, false]);
  runUntil(falls, () => !falls.view().chained, Right, Right);
  expect(pos(falls, WREN).x).toBeLessThan(2.5);
  expect(pos(falls, BODKIN)).toMatchObject({ x: expect.closeTo(3.5, 1), y: expect.closeTo(0.5, 1) });
});

test('whether it is on is part of what is saved', () => {
  const w = make(apartAtFirst);
  const buttons = randomButtons(11);
  let copy = copyOf(w, apartAtFirst);
  const seen = new Set<boolean>();
  for (let i = 0; i < 1500; i++) {
    // Both keep to the middle, so that they meet.
    const pressed = buttons().map((b, h) => (i % 50 < 25 ? (pos(w, h as 0 | 1).x < 0 ? Right : Left) | (b & Jump) : b)) as [number, number];
    const saved = copy.save();
    copy.step([Left, Right]);
    copy.restore(saved);
    if (i % 100 === 50) copy = copyOf(copy, apartAtFirst);
    w.step(pressed);
    copy.step(pressed);
    if (w.fingerprint() !== copy.fingerprint()) throw new Error(`differs at step ${i}`);
    seen.add(w.view().chained);
  }
  expect([...seen]).toEqual([false, true]);
});

test('checkRoom: the exit must be inside, as nobody could leave otherwise; the starts may be anywhere', () => {
  expect(checkRoom(apartAtFirst, {})).toEqual([]);
  expect(checkRoom({ ...apartAtFirst, chainFrom: undefined }, {})).toEqual([
    'the heroes start 8 m apart, and the chain is only 5 m long',
    'there is a box between the heroes where they start, and the chain would run through it',
  ]);
  expect(checkRoom({ ...apartAtFirst, chainFrom: block(-2, 7, 0, 6) }, {})).toEqual(['the exit is not inside chainFrom, so they could get there without the chain']);
  expect(checkRoom({ ...apartAtFirst, chainFrom: block(-2, -2, 0, 6) }, {})).toEqual(['chainFrom has no size']);
  expect(checkRoom({ ...apartAtFirst, chainFrom: {} as Room['exit'] }, {})).toContain('chainFrom.x is not a number');
});

test('it turns with the room', () => {
  expect(quarterTurn(apartAtFirst).chainFrom).toEqual({ x: 3, y: -3.3, hw: 3, hh: 5.7 });
  expect('chainFrom' in quarterTurn(roomOf([block(0, 1, 0, 1)], [{ x: 0, y: 0 }, { x: 0, y: 0 }]))).toBe(false);
});
