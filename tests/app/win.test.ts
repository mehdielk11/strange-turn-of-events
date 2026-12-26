import { beforeAll, expect, test } from 'vitest';
import { Win } from '../../src/app/win';
import { Btn } from '../../src/sim/buttons';
import { greyRoom, type Room } from '../../src/sim/room';
import { initSim, type WorldView } from '../../src/sim/world';
import { start } from '../net/helpers';

beforeAll(initSim);

/** Wren stands at the flag and Bodkin runs up to it, until he sees himself at `stopAt`. */
function runUp(oneWayMs: number, stopAt: number) {
  const room: Room = { ...greyRoom, spawns: [{ x: 11.25, y: 2.3 }, { x: 9.5, y: 2.3 }] };
  const d = start({ oneWayMs }, 3, room);
  const [a, b] = d.sides;
  let go = false;
  a.holds(() => 0);
  b.holds(() => (go && b.world.view().heroes[1].pos.x < stopAt ? Btn.Right : 0));
  d.run(1500);
  go = true;
  const wins = d.sides.map(() => new Win(room.spawns));
  /** Whether each window ever saw both heroes at the flag. */
  const seen = [false, false];
  d.run(2000, (p) => {
    const { world, session } = d.sides[p];
    const view = world.view();
    seen[p] ||= view.won;
    wins[p].see(view, session.status !== 'playing');
  });
  return { reached: wins.map((w) => w.reached), seen, won: b.world.view().won };
}

test.each([75, 100, 150])('a partner who stops short of the flag is no win in either window: %i ms one way', (oneWayMs) => {
  let guessedWrong = 0;
  for (let stopAt = 9.6; stopAt < 11; stopAt += 0.1) {
    const { reached, seen, won } = runUp(oneWayMs, stopAt);
    // Bodkin's own window is never wrong about him.
    if (seen[1]) continue;
    expect(won).toBe(false);
    if (seen[0]) guessedWrong++;
    expect(reached, `stops at ${stopAt.toFixed(1)}`).toEqual([false, false]);
  }
  // Otherwise this would prove nothing.
  expect(guessedWrong).toBeGreaterThan(0);
});

test.each([0, 50, 100, 150])('both at the flag is a win in both windows: %i ms one way', (oneWayMs) => {
  expect(runUp(oneWayMs, 11.1)).toMatchObject({ reached: [true, true], won: true });
});

const at = (tick: number, won: boolean, x = 11): WorldView => {
  const hero = { pos: { x, y: 2.3 }, vel: { x: 0, y: 0 }, grounded: true, bracing: false, heavy: false };
  return { tick, heroes: [hero, hero], bends: [], taut: false, won };
};

test('a win is counted in ticks in a row, not in frames, and never while stalled', () => {
  const win = new Win(greyRoom.spawns);
  for (let frame = 0; frame < 100; frame++) expect(win.see(at(5, true), false)).toBe(false);
  expect(win.see(at(15, true), false)).toBe(false);
  expect(win.see(at(16, true), true)).toBe(false);
  // Put right: the guess was wrong.
  expect(win.see(at(17, false), false)).toBe(false);
  expect(win.see(at(18, true), false)).toBe(false);
  expect(win.see(at(28, true), false)).toBe(false);
  expect(win.reached).toBe(false);
  expect(win.see(at(29, true), false)).toBe(true);
  expect(win.reached).toBe(true);
  // Only the first time.
  expect(win.see(at(30, true), false)).toBe(false);
});

test('a win lasts until both heroes are back at the start, and a new run counts afresh', () => {
  const win = new Win([{ x: 0, y: 2.3 }, { x: 0, y: 2.3 }]);
  win.see(at(100, true), false);
  // The partner was reloaded: ticks start again.
  expect(win.see(at(3, true), false)).toBe(false);
  expect(win.see(at(13, true), false)).toBe(false);
  expect(win.see(at(14, true), false)).toBe(true);
  win.see(at(15, false), false);
  expect(win.reached).toBe(true);
  win.see(at(16, false, 0), false);
  expect(win.reached).toBe(false);
});
