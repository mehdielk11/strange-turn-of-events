import { beforeAll, describe, test } from 'vitest';
import { Btn } from '../../../src/sim/buttons';
import { initSim } from '../../../src/sim/world';
import { block } from '../helpers';
import { finishes, forgives, hasNoDeadEnds, keepsItsShape, recordingOf } from './checks';
import { solved } from './solutions';
import { cannotPass, LONG, type Stretch } from './stretches';
import { playTogether } from './together';

beforeAll(initSim);

const room = solved.sidewaysStair;
const firstWindow: Stretch = { solution: room, leg: 'the first window', goal: block(1.8, 3.9, -4, 2.5), seeds: [1, 2, 3, 4, 5], steps: 18_000 };
const lastWindow: Stretch = { solution: room, leg: 'the last window', goal: block(24.2, 29.6, 1, 3.5), seeds: [4, 8], steps: 120_000 };
/** The stairs a little nearer than they once were: then one holds on to the hanging step, and the other swings onto them from there. */
const nearerStairs = [block(24.9, 27, -14, 1)];

describe('The Sideways Stair', () => {
  test('a recorded solution finishes the room', () => finishes(room));
  test('the same solution started 10 ticks later still finishes, or can be retried within 10 s', () => forgives(room));
  test('chain at most 5.10 m and nobody inside a box', () => keepsItsShape(room), 30_000);
  test('no dead ends: letting go is enough, without Reset', () => hasNoDeadEnds(room), 60_000);
  test.each([0, 1] as const)('neither hero gets over the first window alone: hero %i does nothing', (idle) => cannotPass(firstWindow, { idle }), LONG);
  test('nobody gets over the last window without Glow', () => cannotPass(lastWindow, { never: Btn.Skill }, { boxes: nearerStairs }), LONG);
  test('both worlds match at 100 ms ping and 2% loss', () => void playTogether([room.room], recordingOf(room).script, { oneWayMs: 50, loss: 0.02 }, 1), 60_000);
});
