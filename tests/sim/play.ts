import { afterEach, expect } from 'vitest';
import type { Buttons } from '../../src/sim/buttons';
import type { Vec } from '../../src/sim/math';
import type { Room } from '../../src/sim/room';
import { SimWorld, type HeroView } from '../../src/sim/world';

/** What tests of the simulation do with a world. Those that are made here are disposed of after each test. */

export const WREN = 0;
export const BODKIN = 1;

const worlds: SimWorld[] = [];
afterEach(() => {
  for (const w of worlds.splice(0)) w.dispose();
});

export function make(room: Room): SimWorld {
  const w = new SimWorld([room]);
  worlds.push(w);
  return w;
}

/** Another world in the same state. */
export function copyOf(w: SimWorld, room: Room): SimWorld {
  const copy = make(room);
  copy.restore(w.save());
  return copy;
}

export function run(w: SimWorld, ticks: number, wren: Buttons = 0, bodkin: Buttons = 0): void {
  for (let i = 0; i < ticks; i++) w.step([wren, bodkin]);
}

/** Steps until `done`, which must happen within 600 steps. Returns how many it took. */
export function runUntil(w: SimWorld, done: () => boolean, wren: Buttons = 0, bodkin: Buttons = 0): number {
  let ticks = 0;
  for (; ticks < 600 && !done(); ticks++) run(w, 1, wren, bodkin);
  expect(done()).toBe(true);
  return ticks;
}

export const hero = (w: SimWorld, i: 0 | 1): HeroView => w.view().heroes[i];
export const pos = (w: SimWorld, i: 0 | 1): Vec => hero(w, i).pos;
export const apart = (a: Vec, b: Vec): number => Math.hypot(a.x - b.x, a.y - b.y);
