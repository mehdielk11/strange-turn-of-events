import { beforeAll, expect, test } from 'vitest';
import { Btn } from '../../src/sim/buttons';
import type { Vec } from '../../src/sim/math';
import { BROKEN } from '../../src/sim/props';
import type { Room } from '../../src/sim/room';
import { initSim } from '../../src/sim/world';
import { block, chainInside, chainLength, depth, roomOf } from './helpers';
import { BODKIN, copyOf, hero, make, pos, run, runUntil, WREN } from './play';

const { Left, Right, Jump, Brace, Skill, Reset } = Btn;

beforeAll(initSim);

/** A cracked floor from 0 to 2 between two solid ones, with its top at 0 and solid ground 5 m below. */
const crack = block(0, 2, -0.4, 0);
const cellar = (wren: Vec, bodkin: Vec, more: Partial<Room> = {}): Room =>
  roomOf([block(-8, 0, -5, 0), block(2, 10, -5, 0), block(-8, 10, -6, -4)], [wren, bodkin], { cracked: [crack], fallY: -8, ...more });

test('Heavy breaks a cracked floor; an ordinary jump does not', () => {
  const room = cellar({ x: -2, y: 0.5 }, { x: 1, y: 0.5 });
  const w = make(room);
  // Both jump about on it for a while.
  for (let i = 0; i < 200; i++) run(w, 1, (pos(w, WREN).x < 1 ? Right : 0) | (i % 50 < 40 ? Jump : 0), i % 50 < 40 ? Jump : 0);
  expect(w.view().cracked).toEqual([0]);
  runUntil(w, () => w.view().heroes.every((h) => h.grounded));
  // Now he turns Heavy in the air, and goes through it without stopping.
  run(w, 15, 0, Jump);
  let slowest = -Infinity;
  while (w.view().cracked[0] !== BROKEN && w.view().tick < 1000) run(w, 1, 0, Skill);
  expect(w.view().cracked).toEqual([BROKEN]);
  for (let i = 0; i < 8; i++) {
    run(w, 1, 0, Skill);
    slowest = Math.max(slowest, hero(w, BODKIN).vel.y);
  }
  expect(slowest).toBeLessThan(-5);
  expect(pos(w, BODKIN).y).toBeLessThan(0);
  // Wren, who stood on it too, falls as well.
  runUntil(w, () => w.view().heroes.every((h) => h.grounded));
  for (const h of w.view().heroes) expect(h.pos.y).toBeCloseTo(-3.5, 1);
});

test('it holds a standing Heavy for half a second, with cracks that grow, and starts afresh when he steps off', () => {
  const room = cellar({ x: -1, y: 0.5 }, { x: 1, y: 0.5 });
  const w = make(room);
  run(w, 20);
  let last = 0;
  for (let i = 1; i < 30; i++) {
    run(w, 1, 0, Skill);
    const [now] = w.view().cracked;
    expect(now).toBeGreaterThan(last);
    expect(now).toBeLessThan(1);
    last = now;
  }
  const off = copyOf(w, room);
  run(w, 1, 0, Skill);
  expect(w.view().cracked).toEqual([BROKEN]);

  // One step without Heavy, and he has another half second.
  expect(last).toBeGreaterThan(0.9);
  run(off, 1);
  expect(off.view().cracked).toEqual([0]);
  run(off, 29, 0, Skill);
  expect(off.view().cracked[0]).toBeLessThan(1);
  run(off, 1, 0, Skill);
  expect(off.view().cracked).toEqual([BROKEN]);
});

test('coming down an ordinary step does not break it at once, a fall does', () => {
  for (const [height, breaks] of [[0.3, false], [0.5, false], [1, true], [1.5, true]] as const) {
    const w = make(cellar({ x: -2, y: 0.5 }, { x: 1, y: 0.5 + height }));
    const ticks = runUntil(w, () => hero(w, BODKIN).grounded || w.view().cracked[0] !== 0, 0, Skill);
    run(w, 2, 0, Skill);
    expect(ticks).toBeGreaterThan(5);
    expect(w.view().cracked[0] === BROKEN, `${height} m`).toBe(breaks);
  }
});

test('Heavy beside it, or hanging over it, does not break it', () => {
  const w = make(cellar({ x: -2, y: 0.5 }, { x: -0.3, y: 0.5 }));
  run(w, 90, 0, Skill);
  expect(w.view().cracked).toEqual([0]);
  // Wren braces on a ledge above, and he hangs just over the floor.
  const over = make(cellar({ x: 0.5, y: 6 }, { x: 1.1, y: 6 }, { boxes: [block(-1, 1, 5, 5.5), block(-8, 10, -6, -4)] }));
  run(over, 5, Brace, Right | Skill);
  runUntil(over, () => pos(over, BODKIN).y < 1.5, Brace, Right | Skill);
  run(over, 200, Brace, Skill);
  expect(hero(over, BODKIN)).toMatchObject({ grounded: false, heavy: true });
  expect(over.view().cracked).toEqual([0]);
});

test('a broken floor is back after returning to safety', () => {
  // Beside the crack is a pit that they can fall into.
  const boxes = [block(-8, 0, -10, 0), block(2, 4, -3, 0), block(0, 2, -4, -3)];
  const room = roomOf(boxes, [{ x: -1.5, y: 0.5 }, { x: 1, y: 0.5 }], { cracked: [crack], fallY: -8 });
  const w = make(room);
  run(w, 30);
  run(w, 31, Brace, Skill);
  expect(w.view().cracked).toEqual([BROKEN]);
  run(w, 3, Brace);
  // Over the edge on the far side.
  const fall = copyOf(w, room);
  fall['body'](1).setTranslation({ x: 6, y: -7.9 }, true);
  fall['body'](0).setTranslation({ x: 6, y: -7 }, true);
  run(fall, 2);
  runUntil(fall, () => pos(fall, BODKIN).y > 0);
  expect(fall.view().cracked).toEqual([0]);
  run(fall, 60);
  expect(hero(fall, BODKIN)).toMatchObject({ grounded: true });
  expect(pos(fall, BODKIN).y).toBeCloseTo(0.5, 1);

  // Both holding Reset bring it back too.
  run(w, 40, Reset, Reset);
  expect(w.view().cracked).toEqual([0]);
  expect(pos(w, BODKIN).y).toBeCloseTo(0.5, 1);
});

test('a floor that comes back does not close on heroes who stood safely in the hole', () => {
  // The hole is shallow: Bodkin stands with his head in it.
  const room = roomOf(
    [block(-8, 0, -10, 0), block(2, 6, -10, 0), block(0, 2, -10, -0.9)],
    [{ x: -1.5, y: 0.5 }, { x: 1, y: 0.5 }],
    { cracked: [crack], fallY: -8 },
  );
  const w = make(room);
  run(w, 45, Brace, Skill);
  run(w, 60);
  expect(pos(w, BODKIN).y).toBeCloseTo(-0.4, 1);
  // Bodkin is put far below, as if he had fallen.
  w['body'](1).setTranslation({ x: 1, y: -9 }, true);
  run(w, 1);
  expect(pos(w, BODKIN).y).toBeCloseTo(-0.4, 1);
  run(w, 60);
  expect(w.view().cracked).toEqual([BROKEN]);
  expect(depth(pos(w, BODKIN), room.boxes)).toBeLessThan(0.02);
  // He gets out, and then it is whole.
  run(w, 5);
  run(w, 30, 0, Left | Jump);
  runUntil(w, () => pos(w, BODKIN).x < -1, 0, Left);
  run(w, 5);
  expect(w.view().cracked).toEqual([0]);
});

test('a chain bent round a floor that breaks falls free, and never passes through a solid box', () => {
  // Bodkin stands at the right edge of the cracked floor. Wren hangs from it, down in a gap, with the chain over the edge.
  let freed = 0;
  for (const peg of [false, true]) {
    for (let x = 0.3; x < 1.7; x += 0.1) {
      const pegs = peg ? [block(1.5, 1.7, -1.3, -1)] : [];
      const room = roomOf(
        [block(-8, 0, -9, 0), ...pegs, block(-8, 8, -10, -9)],
        [{ x: 2.3, y: 0.5 }, { x, y: 0.5 }],
        { cracked: [crack], fallY: -20 },
      );
      const w = make(room);
      run(w, 40, 0, Brace);
      run(w, 10, Left, Brace);
      const bent = w.view().bends;
      if (w.view().cracked[0] !== BROKEN) expect(bent.length).toBeGreaterThan(0);
      runUntil(w, () => w.view().cracked[0] === BROKEN, 0, Brace | Skill);
      for (let i = 0; i < 120; i++) {
        // No bend is left on what is not there.
        for (const b of w.view().bends) expect(Math.abs(b.x - 1) < 1.1 && Math.abs(b.y + 0.2) < 0.25).toBe(false);
        expect(chainInside(w, room.boxes), `from ${x}, step ${i}`).toBeLessThan(0.01);
        expect(chainLength(w)).toBeLessThan(5.1);
        for (const h of w.view().heroes) expect(depth(h.pos, room.boxes)).toBeLessThan(0.05);
        run(w, 1);
      }
      if (w.view().bends.length < bent.length) freed++;
    }
  }
  expect(freed).toBeGreaterThan(5);
});

test('a peg between the floor and the heroes catches the chain when the floor breaks', () => {
  // The chain leads over the right edge of the cracked floor and down. Under the floor is a peg.
  const boxes = [block(0.9, 1.3, -1.1, -0.6), block(-1, 0, 1, 1.4)];
  const room = roomOf(boxes, [{ x: 2.3, y: 0.5 }, { x: -0.5, y: 1.9 }], { cracked: [crack], fallY: -30 });
  const w = make(room);
  run(w, 60, 0, Brace);
  expect(w.view().bends.some((b) => b.y > 0 && b.x > 2)).toBe(true);
  // As if Heavy had stood there: only he can, and he is needed as the anchor.
  w['state'].cracks[0] = 30;
  run(w, 1, 0, Brace);
  expect(w.view().cracked).toEqual([BROKEN]);
  expect(chainInside(w, boxes)).toBeLessThan(0.01);
  expect(w.view().bends.some((b) => b.y < -0.5 && b.x < 1.4)).toBe(true);
});
