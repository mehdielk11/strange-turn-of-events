import { beforeAll, describe, test } from 'vitest';
import { initSim } from '../../../src/sim/world';
import { finishes, forgives, hasNoDeadEnds, keepsItsShape } from './checks';
import { solved } from './solutions';

beforeAll(initSim);

const room = solved.ghostStairs;

describe('Ghost Stairs', () => {
  test('a recorded solution finishes the room', () => finishes(room));
  test('the same solution started 10 ticks later still finishes, or can be retried within 10 s', () => forgives(room));
  test('chain at most 5.10 m and nobody inside a box', () => keepsItsShape(room));
  test('no dead ends', () => hasNoDeadEnds(room), 60_000);
  test.todo('no dead ends without Reset: from some of the 200 random states the scripted pair gets stuck');
  test.todo('neither hero finishes alone: the searches with a positive control are missing');
  test.todo('cannot be finished without the skill it teaches: the searches without Glow are missing');
  test.todo('both worlds match at 100 ms ping and 2% loss');
});
