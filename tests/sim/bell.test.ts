import { beforeAll, expect, test } from 'vitest';
import { Btn, type Buttons } from '../../src/sim/buttons';
import type { Room } from '../../src/sim/room';
import * as T from '../../src/sim/tuning';
import { initSim, SimWorld } from '../../src/sim/world';
import { block, chainLength, randomButtons, roomOf } from './helpers';
import { BODKIN, copyOf, hero, make, run, WREN } from './play';

const { Left, Right, Brace, Grab } = Btn;

beforeAll(initSim);

const SECOND = 60;
const clapper = block(-0.15, 0.15, 5, 5.5);
/** Both start on top of the clapper, and step off on either side. */
const room: Room = roomOf(
  [block(-9, 9, -3, -2), block(-9, -8, -2, 9), block(8, 9, -2, 9)],
  [{ x: -0.1, y: 6 }, { x: 0.1, y: 6 }],
  { bell: { at: { x: 0, y: 8 }, clapper, swings: 5 } },
);

/** Both hang at rest, one on either side. */
function hanging(): SimWorld {
  const w = make(room);
  run(w, 12, Left, Right);
  run(w, 240);
  expect(w.view()).toMatchObject({ taut: true, bell: { rung: 0 } });
  expect(w.view().heroes.map((h) => h.grounded)).toEqual([false, false]);
  expect(w.view().bends).toHaveLength(2);
  return w;
}

const bell = (w: SimWorld): { angle: number; rung: number } => w.view().bell!;

/**
 * Pushes the way the clapper is going, like one who watches it, but as it was `late` ticks ago, and off by up to
 * `sloppy` ticks more, anew for each swing.
 */
function listener(late: number, sloppy: number, seed: number): (w: SimWorld) => Buttons {
  const angles: number[] = [];
  const random = randomButtons(seed, 127);
  let extra = 0;
  let way: Buttons = Right;
  return (w) => {
    angles.push(bell(w).angle);
    const [x, y] = random();
    const at = angles.length - 1 - late - extra;
    const going = (angles[at] ?? 0) - (angles[at - 1] ?? 0);
    const next = going > 0 ? Right : going < 0 ? Left : way;
    if (next !== way) extra = sloppy === 0 ? 0 : (x * 128 + y) % (sloppy + 1);
    way = next;
    return way;
  };
}

/** Seconds until the bell has rung in full; null if it has not after `seconds`. */
function rings(seconds: number, wren: (w: SimWorld) => Buttons, bodkin: (w: SimWorld) => Buttons): number | null {
  const w = hanging();
  for (let i = 1; i <= seconds * SECOND; i++) {
    w.step([wren(w), bodkin(w)]);
    if (bell(w).rung === 5) return i / SECOND;
  }
  return null;
}

test('two heroes pushing in rhythm ring the bell; one alone never does in 60 s', () => {
  const both = rings(60, listener(0, 0, 1), listener(0, 0, 2));
  expect(both).toBeGreaterThan(6);
  expect(both).toBeLessThan(12);

  const nobody = (): Buttons => 0;
  for (const other of [nobody, () => Right, () => Left, () => Brace, () => Grab]) {
    expect(rings(60, listener(0, 0, 1), other)).toBeNull();
    expect(rings(60, other, listener(0, 0, 1))).toBeNull();
  }
}, 30_000);

test('a pair that listens but is late and uneven rings it in 10 to 20 s, mostly', () => {
  const times: number[] = [];
  for (let seed = 1; seed <= 24; seed++) times.push(rings(40, listener(10, 8, seed), listener(14, 8, 100 + seed)) ?? 40);
  times.sort((a, b) => a - b);
  // For whoever designs a room with a bell.
  console.log(`bell, late and uneven pairs: ${times.map((t) => t.toFixed(0)).join(' ')} s`);
  expect(times[12]).toBeGreaterThan(9);
  expect(times[12]).toBeLessThan(20);
  expect(times[21]).toBeLessThan(30);
}, 30_000);

test('pushing at random, against each other or each in their own rhythm does not ring it', () => {
  for (let seed = 1; seed <= 25; seed++) {
    const random = randomButtons(seed, Left | Right);
    const pressed: [Buttons, Buttons] = [0, 0];
    // Somebody who really tries things out: holds a direction for a third of a second on average.
    const slow = randomButtons(300 + seed, Left | Right);
    let tick = 0;
    const press = (i: 0 | 1) => (): Buttons => {
      if (i === 0 && tick++ % 2 === 0) [pressed[0], pressed[1]] = seed % 2 ? random() : slow();
      return pressed[i];
    };
    expect(rings(60, press(0), press(1)), `seed ${seed}`).toBeNull();
  }
  const good = listener(0, 0, 1);
  const against = (w: SimWorld): Buttons => (good(w) === Right ? Left : Right);
  expect(rings(60, listener(0, 0, 1), against)).toBeNull();
}, 30_000);

test('only heroes who hang from the chain over the clapper drive it', () => {
  const w = hanging();
  const [a, b] = [listener(0, 0, 1), listener(0, 0, 2)];
  // The same presses in a world where both stand on the floor.
  const standing = make({ ...room, spawns: [{ x: -1, y: -1.5 }, { x: 1, y: -1.5 }] });
  for (let i = 0; i < 300; i++) {
    const pressed: [Buttons, Buttons] = [a(w), b(w)];
    w.step(pressed);
    standing.step(pressed);
  }
  expect(Math.abs(bell(w).angle)).toBeGreaterThan(0.05);
  expect(bell(standing).angle).toBe(0);
});

test('it keeps swinging for a while by itself, comes to rest, and what was rung is lost again little by little', () => {
  const w = hanging();
  const [a, b] = [listener(0, 0, 1), listener(0, 0, 2)];
  while (bell(w).rung < 3) w.step([a(w), b(w)]);
  let widest = 0;
  for (let i = 0; i < 2 * SECOND; i++) {
    run(w, 1);
    if (i > SECOND) widest = Math.max(widest, Math.abs(bell(w).angle));
  }
  expect(widest).toBeGreaterThan(0.1);
  expect(bell(w).rung).toBe(3);
  // A good while without a stroke takes one back.
  run(w, 3 * SECOND);
  expect(bell(w).rung).toBe(2);
  run(w, 60 * SECOND);
  expect(bell(w)).toEqual({ angle: 0, rung: 0, way: 0, push: 0 });
});

test('once it has rung in full it stays so', () => {
  const w = hanging();
  const [a, b] = [listener(0, 0, 1), listener(0, 0, 2)];
  while (bell(w).rung < 5) w.step([a(w), b(w)]);
  run(w, 5 * SECOND, Left, Left);
  run(w, 20 * SECOND);
  expect(bell(w).rung).toBe(5);
});

test('the chain runs over the clapper as over a beam, wherever that swings', () => {
  const w = hanging();
  const [a, b] = [listener(0, 0, 1), listener(0, 0, 2)];
  const { bends } = w.view();
  for (let i = 0; i < 900; i++) {
    w.step([a(w), b(w)]);
    expect(chainLength(w)).toBeLessThan(5.1);
    for (const bend of w.view().bends) {
      expect(Math.abs(Math.abs(bend.x) - 0.17)).toBeLessThan(1e-9);
      expect(bend.y === bends[0].y || bend.y < 5).toBe(true);
    }
    expect(w.view().heroes.every((h) => !h.grounded)).toBe(true);
  }
  // Neither has slid down to the end of the chain.
  for (const i of [WREN, BODKIN] as const) expect(hero(w, i).pos.y).toBeLessThan(4.6);
});

test('the numbers of the pendulum are those of its period', () => {
  const step = (2 * Math.PI) / (2 * T.BELL_HALF_SWING_TICKS);
  expect(T.BELL_COS).toBeCloseTo(Math.cos(step), 12);
  expect(T.BELL_SIN).toBeCloseTo(Math.sin(step), 12);
  expect(T.BELL_KEEP).toBeCloseTo(0.85 ** (1 / T.BELL_HALF_SWING_TICKS), 12);
});

test('a bell that swings is saved with the rest', () => {
  const w = hanging();
  const [a, b] = [listener(0, 0, 1), listener(0, 0, 2)];
  for (let i = 0; i < 300; i++) w.step([a(w), b(w)]);
  const copy = copyOf(w, room);
  expect(copy.view()).toEqual(w.view());
  run(w, 300, Left, Left);
  run(copy, 300, Left, Left);
  expect(copy.fingerprint()).toBe(w.fingerprint());
  // One that is damaged is refused.
  for (const bad of [null, {}, { ...w['state'].bell, angle: null }, 'bell']) {
    const broken = copyOf(w, room);
    broken['state'].bell = bad as never;
    expect(() => copy.restore(broken.save())).toThrow();
  }
  // A room without a bell has none.
  const { bell: _, ...plain } = room;
  expect(make(plain).view().bell).toBeNull();
});
