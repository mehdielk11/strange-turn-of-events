import { beforeAll, describe, test } from 'vitest';
import { Btn } from '../../../src/sim/buttons';
import { initSim } from '../../../src/sim/world';
import { finishes, forgives, hasNoDeadEnds, keepsItsShape, recordingOf } from './checks';
import { solved } from './solutions';
import { cannotPass, firstLift, hatch, LONG } from './stretches';
import { playTogether } from './together';

beforeAll(initSim);

const room = solved.bellLift;

describe('The Bell Lift', () => {
  test('a recorded solution finishes the room', () => finishes(room));
  test('the same solution started 10 ticks later still finishes, or can be retried within 10 s', () => forgives(room));
  test('chain at most 5.10 m and nobody inside a box', () => keepsItsShape(room));
  test('no dead ends: letting go is enough, without Reset', () => hasNoDeadEnds(room), 60_000);
  test.each([0, 1] as const)('neither hero gets up the first wall alone: hero %i does nothing', (idle) => cannotPass(firstLift, { idle }), LONG);
  test('nobody gets down to the second lift without Heavy', () => cannotPass(hatch, { never: Btn.Skill }), LONG);
  test('both worlds match at 100 ms ping and 2% loss', () => void playTogether([room.room], recordingOf(room).script, { oneWayMs: 50, loss: 0.02 }, 1), 60_000);
});
