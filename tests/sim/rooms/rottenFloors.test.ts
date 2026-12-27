import { beforeAll, describe, test } from 'vitest';
import { initSim } from '../../../src/sim/world';
import { finishes, forgives, hasNoDeadEnds, keepsItsShape } from './checks';
import { solved } from './solutions';

beforeAll(initSim);

const room = solved.rottenFloors;

describe('Rotten Floors', () => {
  test('a recorded solution finishes the room', () => finishes(room));
  test('the same solution started 10 ticks later still finishes, or can be retried within 10 s', () => forgives(room));
  test('chain at most 5.10 m and nobody inside a box', () => keepsItsShape(room));
  test('no dead ends: letting go is enough, without Reset', () => hasNoDeadEnds(room), 60_000);
  test.todo('neither hero finishes alone: the searches with a positive control are missing');
  test.todo('cannot be finished without the skill it teaches: the searches without Heavy are missing');
  test.todo('both worlds match at 100 ms ping and 2% loss');
});
