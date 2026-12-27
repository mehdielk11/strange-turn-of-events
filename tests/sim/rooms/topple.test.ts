import { beforeAll, describe, test } from 'vitest';
import { initSim } from '../../../src/sim/world';
import { finishes, forgives, hasNoDeadEnds, keepsItsShape } from './checks';
import { solved } from './solutions';

beforeAll(initSim);

const room = solved.topple;

/** After a reset, that is. How they tumble into it is in `topple.test.ts`. */
describe('The Topple', () => {
  test('a recorded solution finishes the room', () => finishes(room));
  test('the same solution started 10 ticks later still finishes, or can be retried within 10 s', () => forgives(room));
  test('chain at most 5.10 m and nobody inside a box', () => keepsItsShape(room));
  test('no dead ends: letting go is enough, without Reset', () => hasNoDeadEnds(room), 60_000);
});
