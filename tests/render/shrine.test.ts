import { expect, test } from 'vitest';
import { bookAt, fallsIn } from '../../src/render/books';
import { shrineOf } from '../../src/render/shrine';
import { crookedSteeple } from '../../src/sim/levels';
import { topple } from '../../src/sim/levels/topple';

test.each(crookedSteeple.rooms.filter((r) => !r.bell?.loose).map((room) => [room.name, room] as const))('%s has a shrine on solid ground, near where both start', (_, room) => {
  const at = shrineOf(room)!;
  expect(at).not.toBeNull();
  const under = room.boxes.filter((b) => Math.abs(b.x - at.x) < b.hw && Math.abs(b.y + b.hh - at.y) < 1e-6);
  expect(under.length).toBeGreaterThan(0);
  // As near as it takes to light it, without a step.
  for (const spawn of room.spawns) expect(Math.hypot(spawn.x - at.x, spawn.y - at.y - 0.5)).toBeLessThan(5);
});

test('every book of the fallen tower begins in the ceiling, never rises, and ends up lying on the floor', () => {
  const falls = fallsIn(topple);
  expect(falls.length).toBeGreaterThan(40);
  for (const fall of falls) {
    expect(topple.boxes.some((b) => Math.abs(b.x - fall.x) < b.hw && Math.abs(b.y + b.hh - fall.rest) < 1e-6)).toBe(true);
    let last = Infinity;
    for (let t = 0; t < 15; t += 0.05) {
      const { y } = bookAt(fall, t);
      expect(y).toBeLessThanOrEqual(last);
      last = y;
    }
    // Also for who comes back to it later, or wants less to move.
    for (const t of [15, 1e6, Infinity]) expect(bookAt(fall, t)).toEqual({ x: fall.x, y: fall.rest, angle: fall.lies });
  }
});
