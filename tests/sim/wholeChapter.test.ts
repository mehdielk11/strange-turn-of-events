import { beforeAll, describe, expect, test } from 'vitest';
import { crookedSteeple } from '../../src/sim/levels';
import type { Room } from '../../src/sim/room';
import { initSim, SimWorld } from '../../src/sim/world';
import { ALL, randomButtons } from './helpers';
import { solved } from './rooms/solutions';
import { playTogether } from './rooms/together';
import { throughChapter } from './walk';

beforeAll(initSim);

/** Whatever rooms the chapter has: each is played by its recorded solution. */
const { rooms } = crookedSteeple;
const all = rooms.map((_, i) => i);

test('every room of the chapter has a recorded solution', () => {
  const missing = rooms.filter((room) => !Object.values(solved).some((s) => s.room === room));
  expect(missing.map((room) => room.name)).toEqual([]);
});

test('the whole chapter, played from one recording, finishes', () => {
  const world = new SimWorld(rooms);
  const seen = new Set<number>();
  const script = throughChapter();
  script.forEach((buttons, i) => {
    seen.add(world.view().room);
    if (world.view().finished) throw new Error(`finished already after ${i} of ${script.length} steps`);
    world.step(buttons);
  });
  expect([...seen]).toEqual(all);
  expect(world.view().finished).toBe(true);
  world.dispose();
});

test('the same over 100 ms ping and 2% loss: both worlds match at every room change', () => {
  const seen = [new Set<number>(), new Set<number>()];
  playTogether(rooms, throughChapter(), { oneWayMs: 50, loss: 0.02 }, 1, ({ sides }, p) => seen[p].add(sides[p].world.view().room));
  expect(seen.map((s) => [...s])).toEqual([all, all]);
}, 120_000);

/** Ten minutes at 60 steps a second, shared out among the rooms. */
const TEN_MINUTES = 36_000;
/** How far from the boxes of a room somebody may get who jumps, swings, or has fallen in this very step. */
const MARGIN = 1;

/** The buttons are pressed in every room for as long, each time from its start, whichever room it would lead to. */
describe('ten minutes of random buttons from both players: no crash, nobody outside the room', () => {
  test.concurrent.each(rooms.map((room, i) => [room.name, room, i] as const))('%s', (_, room, i) => {
    const world = new SimWorld([room]);
    const random = randomButtons(i + 1, ALL);
    const [left, right, top] = edges(room);
    for (let t = 0; t < Math.ceil(TEN_MINUTES / rooms.length); t++) {
      world.step(random());
      for (const { pos } of world.view().heroes) {
        const isInside = pos.x > left && pos.x < right && pos.y > room.fallY - MARGIN && pos.y < top + MARGIN;
        if (!isInside) throw new Error(`step ${t}: a hero is at ${pos.x.toFixed(2)}, ${pos.y.toFixed(2)}`);
      }
    }
    world.dispose();
  }, 60_000);
});

function edges({ boxes }: Room): [left: number, right: number, top: number] {
  return [Math.min(...boxes.map((b) => b.x - b.hw)), Math.max(...boxes.map((b) => b.x + b.hw)), Math.max(...boxes.map((b) => b.y + b.hh))];
}
