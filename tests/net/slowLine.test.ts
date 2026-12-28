import { beforeAll, describe, expect, test } from 'vitest';
import { initSim } from '../../src/sim/world';
import { expectInStep, start } from './helpers';

beforeAll(initSim);

// Between a restart and the first answer to it there is time for more hellos than MAX_STRAYS.
describe.each([
  ['300 ms one way, 5% loss', { oneWayMs: 300, loss: 0.05 }, 1],
  ['150 ms one way, everything sent twice', { oneWayMs: 150, jitterMs: 30 }, 2],
])('a reload on a slow line restarts once and for all: %s', (_name, lag, copies) => {
  // A clock that is behind gives a lower run than the one played, so that the other side has to make up a new one.
  test.each([
    ['player 0 reloads, clock behind', [-1e6, null]],
    ['player 1 reloads, clock behind', [null, -1e6]],
    ['player 0 reloads, clock ahead', [1e6, null]],
    ['player 1 reloads, clock ahead', [null, 1e6]],
    ['both reload, clock of player 0 ahead', [1e6, 0]],
    ['both reload, clock of player 1 ahead', [0, 1e6]],
  ])('%s', (_who, clocks) => {
    for (let seed = 40; seed < 44; seed++) {
      const d = start(lag, seed);
      d.tap = (m) => Array(copies).fill(m);
      d.run(5000);
      for (const player of [0, 1] as const) {
        const clockAhead = clocks[player];
        if (clockAhead !== null) d.reload(player, clockAhead);
      }
      d.run(6000);
      const starts = () => d.sides.map((s) => s.world.restoredTo.filter((tick) => tick === 0).length);
      const before = starts();
      d.run(5000);
      expect(starts()).toEqual(before);
      expectInStep(d, 300);
    }
  }, 20_000);
});
