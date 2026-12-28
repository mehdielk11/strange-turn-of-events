import { beforeAll, expect, test } from 'vitest';
import { Win } from '../../src/app/win';
import { Btn } from '../../src/sim/buttons';
import { greyRoom } from '../../src/sim/levels/grey';
import { type Room } from '../../src/sim/room';
import { EXIT_TICKS } from '../../src/sim/tuning';
import { initSim, type WorldView } from '../../src/sim/world';
import { start } from '../net/helpers';

beforeAll(initSim);

/** Both stand in the exit, until Bodkin walks out of it from tick `leaveAt` on. */
function leave(oneWayMs: number, leaveAt: number) {
  const room: Room = { ...greyRoom, spawns: [{ x: 11.3, y: 2.3 }, { x: 11.05, y: 2.3 }] };
  const d = start({ oneWayMs }, 3, [room]);
  d.sides[0].holds(() => 0);
  d.sides[1].holds((tick) => (tick >= leaveAt ? Btn.Left : 0));
  const wins = d.sides.map(() => new Win());
  /** Whether each window's world ever was finished, and whether the window ever said so. */
  const seen = [false, false];
  const said = [false, false];
  d.run(2000, (p) => {
    const { world, session } = d.sides[p];
    const view = world.view();
    seen[p] ||= view.finished;
    wins[p].see(view, session.certain);
    said[p] ||= wins[p].reached;
  });
  return { said, seen, finished: d.sides.map((s) => s.world.view().finished) };
}

test.each([75, 100, 150])('a partner who leaves the exit too early is no win in either window: %i ms one way', (oneWayMs) => {
  let guessedWrong = 0;
  let wins = 0;
  for (let leaveAt = EXIT_TICKS - 14; leaveAt < EXIT_TICKS + 4; leaveAt++) {
    const { said, seen, finished } = leave(oneWayMs, leaveAt);
    expect(finished[0]).toBe(finished[1]);
    expect(said, `leaves at ${leaveAt}`).toEqual(finished);
    if (finished[0]) wins++;
    // Bodkin's own window is never wrong about him.
    else expect(seen[1]).toBe(false);
    if (seen[0] && !finished[0]) guessedWrong++;
  }
  // Otherwise this would prove nothing.
  expect(guessedWrong).toBeGreaterThan(0);
  expect(wins).toBeGreaterThan(0);
});

test.each([0, 50, 100, 150])('both in the exit is a win in both windows, also if they leave it then: %i ms one way', (oneWayMs) => {
  expect(leave(oneWayMs, EXIT_TICKS + 20)).toEqual({ said: [true, true], seen: [true, true], finished: [true, true] });
});

const at = (tick: number, since: number, finishedAt: number | null): WorldView => {
  const hero = { pos: { x: 11, y: 2.3 }, vel: { x: 0, y: 0 }, grounded: true, bracing: false, heavy: false, grabbing: false, grip: 1, glowing: false, sinceJump: 30, tugWait: 0, climb: null, edge: null };
  return { tick, heroes: [hero, hero], bends: [], taut: false, chained: true, room: 0, since, restarted: false, finished: finishedAt !== null, finishedAt, ghosts: [], cracked: [], bell: null, fails: 0, failedAt: null, shaking: 0, way: 'lanterns', lantern: null, chimes: [], winds: [], turned: 1e6 };
};

test('a win counts once nothing can take it back, and so does the new start', () => {
  const win = new Win();
  const see = (...[view, certain]: Parameters<Win['see']>): boolean => {
    win.see(view, certain);
    return win.reached;
  };
  expect(see(at(100, 100, 98), 97)).toBe(false);
  expect(see(at(101, 101, null), 98)).toBe(false);
  expect(see(at(104, 104, 103), 102)).toBe(false);
  expect(see(at(105, 105, 103), 103)).toBe(true);
  // Both seem to have asked for a new start: at tick 190.
  expect(see(at(195, 5, null), 189)).toBe(true);
  expect(see(at(196, 196, 103), 192)).toBe(true);
  expect(see(at(205, 5, null), 200)).toBe(false);
});
