import { beforeAll, describe, expect, test } from 'vitest';
import { RoomChange, type Picture } from '../../src/render/roomChange';
import { Btn } from '../../src/sim/buttons';
import type { Vec } from '../../src/sim/math';
import { DT } from '../../src/sim/tuning';
import { initSim, type WorldView } from '../../src/sim/world';
import { start } from '../net/helpers';
import { block, roomOf } from '../sim/helpers';

beforeAll(initSim);

const floor = block(-20, 20, -1, 0);
const hall = roomOf([floor], [{ x: 0, y: 0.5 }, { x: 1, y: 0.5 }], { name: 'Hall', exit: block(-3, 3, 0, 1) });
const next = roomOf([floor], [{ x: 6, y: 0.5 }, { x: 8, y: 0.5 }], { name: 'Next' });
const rooms = [hall, next];

/** Wren at `x` and Bodkin beside her, `since` steps after they came into the room. */
const view = (room: number, tick: number, since: number, x = 0): WorldView => {
  const hero = (at: number) => ({ pos: { x: at, y: 0.5 }, vel: { x: 0, y: 0 }, grounded: true, bracing: false, heavy: false, grabbing: false, grip: 1, glowing: false, sinceJump: 30, tugWait: 0, climb: null, edge: null });
  return { tick, room, since, restarted: false, heroes: [hero(x), hero(x + 1)], bends: [], taut: false, chained: true, finished: false, finishedAt: null, ghosts: [], cracked: [], bell: null, fails: 0, failedAt: null, shaking: 0, way: 'lanterns', lantern: null, chimes: [], winds: [], turned: 1e6 };
};
const wrenAt = (p: Picture): number => p.view.heroes[0].pos.x;

/** One that has shown the first room for a second. */
function inHall(): RoomChange {
  const change = new RoomChange(rooms);
  for (let tick = 0; tick < 60; tick++) change.draw(view(0, tick, tick), 0, tick, DT);
  return change;
}

test('the first room comes up out of the dark, and is then in full light', () => {
  const change = new RoomChange(rooms);
  const seen = Array.from({ length: 20 }, (_, tick) => change.draw(view(0, tick, tick), 0, tick, DT));
  expect(seen.map((p) => p.isNew)).toEqual(seen.map((_, i) => i === 0));
  expect(seen[0].light).toBe(0);
  seen.slice(1).forEach((p, i) => expect(p.light - seen[i].light).toBeLessThan(0.2));
  expect(seen[19].light).toBe(1);
});

test('nothing is shown of a room as long as the partner may want to begin in an earlier one', () => {
  const change = new RoomChange(rooms);
  for (let i = 0; i < 30; i++) expect(change.draw(view(1, 0, 0), 0, -1, DT)).toMatchObject({ light: 0, isNew: i === 0 });
  expect(change.draw(view(0, 0, 0), 0, 1, DT)).toMatchObject({ view: { room: 0 }, light: 0, isNew: true });
  expect(change.draw(view(0, 1, 1), 0, 1, DT).light).toBeGreaterThan(0);
});

test('a certain change goes dark, changes the room while nothing can be seen, and gets light again', () => {
  const change = inHall();
  const seen = Array.from({ length: 40 }, (_, i) => change.draw(view(1, 60 + i, i, 6), 0, 60 + i, DT));
  const at = seen.findIndex((p) => p.view.room === 1);
  expect(at).toBeGreaterThan(5);
  expect(at).toBeLessThan(15);
  expect(seen[at]).toMatchObject({ light: 0, isNew: true });
  expect(seen.filter((p) => p.isNew)).toHaveLength(1);
  const lights = seen.map((p) => p.light);
  expect(lights.slice(0, at)).toEqual(lights.slice(0, at).toSorted((a, b) => b - a));
  expect(lights.slice(at)).toEqual(lights.slice(at).toSorted((a, b) => a - b));
  expect(lights.at(-1)).toBe(1);
  // What is shown then is the world of now, not of when it began.
  expect(seen.at(-1)!.view.since).toBe(39);
});

test('while a change is only a guess, the picture stands still in full light', () => {
  const change = inHall();
  const before = change.draw(view(0, 60, 60), 0, 58, DT);
  for (let i = 0; i < 10; i++) {
    const p = change.draw(view(1, 61 + i, i, 6), 0, 58, DT);
    expect(p).toMatchObject({ light: 1, isNew: false });
    expect(p.view).toEqual(before.view);
  }
});

test('a change that is taken back goes on from where the picture stood, without a jump', () => {
  for (const isTold of [true, false]) {
    const change = inHall();
    change.draw(view(0, 60, 60), 0, 58, DT);
    for (let i = 0; i < 6; i++) change.draw(view(1, 61 + i, i, 6), 0, 58, DT);
    // Really Wren was on her way out.
    const real = view(0, 66, 66, 0.4);
    if (isTold) change.correct(view(1, 66, 5, 6), real);
    const seen = Array.from({ length: 10 }, () => change.draw(real, 0, 66, DT));
    expect(wrenAt(seen[0])).toBeCloseTo(0);
    seen.slice(1).forEach((p, i) => expect(Math.abs(wrenAt(p) - wrenAt(seen[i]))).toBeLessThan(0.08));
    expect(wrenAt(seen[9])).toBeCloseTo(0.4);
    for (const p of seen) expect(p).toMatchObject({ light: 1, isNew: false });
  }
});

test('beginning the same room again after the end is a change as well', () => {
  const change = new RoomChange([hall]);
  for (let tick = 0; tick < 60; tick++) change.draw(view(0, tick, tick), 0, tick, DT);
  const seen = Array.from({ length: 30 }, (_, i) => change.draw(view(0, 60 + i, i, 3), 0, 60 + i, DT));
  expect(seen.filter((p) => p.isNew)).toHaveLength(1);
  expect(seen.find((p) => p.isNew)!.light).toBe(0);
});

test('as the tower falls the picture goes on in full light, with the next room at once', () => {
  const change = inHall();
  const fallen = change.draw({ ...view(1, 60, 0), turned: 0 }, 0, 60, DT);
  expect(fallen).toMatchObject({ view: { room: 1 }, light: 1, isNew: true });
  expect(change.draw({ ...view(1, 61, 1), turned: 1 }, 0, 61, DT)).toMatchObject({ view: { room: 1 }, light: 1, isNew: false });
});

describe('in two windows', () => {
  test.each([50, 75, 100])('a wrong guess at the change is never seen: %i ms one way', (oneWayMs) => {
    /** Changes that a window's world took back. */
    let undone = 0;
    for (const jumper of [0, 1] as const) {
      for (let jumpAt = 18; jumpAt < 34; jumpAt++) {
        const d = start({ oneWayMs }, 1, rooms);
        d.sides[1 - jumper].holds(() => 0);
        // Jumps out of the exit and walks on.
        d.sides[jumper].holds((tick) => (tick >= jumpAt && tick < jumpAt + 12 ? (jumper ? Btn.Right : Btn.Left) | Btn.Jump : 0));
        const pictures = d.sides.map((s) => {
          const change = new RoomChange(rooms);
          s.onCorrected = (was, is) => change.correct(was, is);
          return change;
        });
        const seen: Picture[][] = [[], []];
        const real = [0, 0];
        d.run(2500, (p) => {
          const { world, session } = d.sides[p];
          const now = world.view();
          if (now.room < real[p]) undone++;
          real[p] = now.room;
          seen[p].push(pictures[p].draw(now, session.ahead, session.certain, 1 / 60));
        });
        for (const frames of seen) {
          const name = `hero ${jumper} jumps at ${jumpAt}`;
          // One change of the picture, in the dark. Before it, the light went down once.
          expect(frames.filter((f) => f.isNew), name).toHaveLength(2);
          frames.slice(1).forEach((f, i) => {
            const last = frames[i];
            if (f.isNew) return expect(f.light, name).toBe(0);
            expect(f.view.room, name).toBe(last.view.room);
            expect(Math.abs(f.light - last.light), name).toBeLessThan(0.2);
            // 5 m/s along and 8.7 m/s up are 0.17 m a frame. What was missed comes on top, spread over 100 ms.
            f.view.heroes.forEach(({ pos }, h) => expect(apart(pos, last.view.heroes[h].pos), name).toBeLessThan(0.45));
          });
          const change = frames.findIndex((f, i) => i > 0 && f.isNew);
          const dims = frames.slice(1, change).filter((f, i) => f.light < frames[i].light).length;
          const lightAgain = frames.slice(20, change).filter((f, i) => f.light > frames[19 + i].light).length;
          expect(dims, name).toBeLessThan(12);
          expect(lightAgain, name).toBe(0);
        }
      }
    }
    // At 50 ms a guess is seldom wrong for more than a tick or two. Without any this would prove nothing.
    expect(undone).toBeGreaterThan(0);
  });
});

const apart = (a: Vec, b: Vec): number => Math.hypot(a.x - b.x, a.y - b.y);
