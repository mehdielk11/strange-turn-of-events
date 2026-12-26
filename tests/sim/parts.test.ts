import { beforeAll, expect, test } from 'vitest';
import { Btn, type Buttons } from '../../src/sim/buttons';
import { greyRoom } from '../../src/sim/levels/grey';
import { tryouts } from '../../src/sim/levels/tryouts';
import { solidBoxes, solidIn } from '../../src/sim/props';
import type { Room } from '../../src/sim/room';
import { initSim, SimWorld } from '../../src/sim/world';
import { ALL, block, chainInside, chainLength, depth, randomButtons, roomOf } from './helpers';
import { apart, copyOf, make, run } from './play';

const { Left, Right, Jump, Tug, Skill, Reset } = Btn;

beforeAll(initSim);

/** All parts close together, so that random play meets them all the time. */
const crowded: Room = roomOf(
  [
    block(-6, -5, -4, 8), // left wall
    block(5, 6, -4, 8), // right wall
    block(-5, -2, -4, 0), // floor on the left
    block(1.5, 5, -4, 0), // floor on the right
    block(-5, 5, -5, -4), // cellar
    block(-5, -3.6, 1.6, 2), // ledge
    block(3.5, 5, 3, 3.4), // high ledge
    block(-0.2, 0.2, -2.4, -2), // peg in the cellar
  ],
  [{ x: -2.5, y: 0.5 }, { x: 2.5, y: 0.5 }],
  {
    ghosts: [block(-1.8, 0.6, 1.2, 1.5), block(1, 1.3, 1, 3.5), block(-4.5, -1.5, 3.6, 3.9)],
    cracked: [block(-2, 1.5, -0.4, 0), block(1.6, 3.5, 3, 3.4)],
    bell: { at: { x: 0, y: 7 }, clapper: block(-0.2, 0.2, 3.4, 4), swings: 5 },
  },
);

const rooms = [...tryouts, greyRoom, crowded];

/** Checks what must always be so: nobody and no chain inside of anything solid, and the chain not longer than it is. */
function check(w: SimWorld, room: Room, name: string): void {
  const view = w.view();
  const solid = solidBoxes(room, solidIn(room, view));
  // In plain comparisons: `expect` takes longer than the step.
  if (chainLength(w) > 5.1) throw new Error(`${name}: the chain is ${chainLength(w)} m long`);
  for (const [i, h] of view.heroes.entries()) {
    if (depth(h.pos, solid) > 0.05) throw new Error(`${name}: hero ${i} is ${depth(h.pos, solid)} m inside a box at ${h.pos.x}, ${h.pos.y}`);
  }
  if (chainInside(w, solid) > 0.02) throw new Error(`${name}: ${chainInside(w, solid)} m of the chain are inside a box`);
}

test('in random play with all buttons, nobody and no chain gets into anything solid', () => {
  const seen = { lit: 0, broken: 0, grabbed: 0, bentOnGhost: 0 };
  for (const room of rooms) {
    for (let seed = 1; seed <= 14; seed++) {
      const w = make(room);
      const buttons = randomButtons(seed, ALL);
      for (let i = 0; i < 900; i++) {
        w.step(buttons());
        check(w, room, `${room.name}, seed ${seed}, step ${i}`);
        const { ghosts, cracked, heroes, bends } = w.view();
        if (ghosts.includes(true)) seen.lit++;
        if (cracked.includes(2)) seen.broken++;
        if (heroes.some((h) => h.grabbing)) seen.grabbed++;
        const lit = room.ghosts.filter((_, g) => ghosts[g]);
        if (bends.some((b) => lit.some((g) => Math.abs(Math.abs(b.x - g.x) - g.hw - 0.02) < 1e-9))) seen.bentOnGhost++;
      }
    }
  }
  // Otherwise it proves nothing.
  expect(seen.lit).toBeGreaterThan(2000);
  expect(seen.broken).toBeGreaterThan(1000);
  expect(seen.grabbed).toBeGreaterThan(2000);
  expect(seen.bentOnGhost).toBeGreaterThan(50);
}, 60_000);

test('save and restore in the middle of each of these matches an unrestored world', () => {
  for (const room of rooms) {
    for (let seed = 1; seed <= 4; seed++) {
      const steady = make(room);
      let other = make(room);
      const buttons = randomButtons(40 + seed, ALL);
      const wrong = randomButtons(90 + seed, ALL);
      for (let i = 0; i < 500; i++) {
        const pressed = buttons();
        if (i % 3 === 0) {
          // A look ahead on a wrong guess, as in a game over the internet.
          const saved = other.save();
          for (let n = 0; n < 6; n++) other.step(wrong());
          other.restore(saved);
        } else if (i % 100 === 50) {
          other = copyOf(other, room);
        }
        steady.step(pressed);
        other.step(pressed);
        if (steady.fingerprint() !== other.fingerprint()) throw new Error(`${room.name}, seed ${seed}, differs at step ${i}`);
      }
      expect(other.view()).toEqual(steady.view());
      // JSON keeps every number as it is: no -0, NaN or Infinity.
      const state = steady['state'];
      expect(JSON.parse(JSON.stringify(state))).toEqual(state);
    }
  }
}, 60_000);

test('whatever happened, heroes are not stuck: each can still move, or both can begin again', () => {
  let tried = 0;
  for (const room of rooms) {
    for (let seed = 1; seed <= 10; seed++) {
      const w = make(room);
      const buttons = randomButtons(200 + seed, ALL & ~Reset);
      for (let i = 0; i < 400; i++) w.step(buttons());
      run(w, 60);
      for (const i of [0, 1] as const) {
        const from = w.view().heroes[i].pos;
        const save = w.save();
        const furthest = Math.max(
          ...[Left, Right, Left | Jump, Right | Jump, Tug, Skill].map((b: Buttons) => {
            w.restore(save);
            run(w, 40, i === 0 ? b : 0, i === 1 ? b : 0);
            return apart(w.view().heroes[i].pos, from);
          }),
        );
        w.restore(save);
        expect(furthest, `${room.name}, seed ${seed}, hero ${i}`).toBeGreaterThan(0.2);
        tried++;
      }
      run(w, 40, Reset, Reset);
      w.view().heroes.forEach((h, i) => expect(apart(h.pos, room.spawns[i])).toBeLessThan(0.1));
    }
  }
  expect(tried).toBe(rooms.length * 20);
}, 60_000);
