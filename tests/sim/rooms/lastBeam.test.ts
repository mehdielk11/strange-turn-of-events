import { beforeAll, describe, test } from 'vitest';
import { Btn } from '../../../src/sim/buttons';
import { initSim } from '../../../src/sim/world';
import { block } from '../helpers';
import { finishes, forgives, hasNoDeadEnds, keepsItsShape, recordingOf } from './checks';
import { solved } from './solutions';
import { cannotPass, LONG, type Stretch } from './stretches';
import { playTogether } from './together';

beforeAll(initSim);

const room = solved.lastBeam;
const throughFloor: Stretch = { solution: room, leg: 'through the floor', goal: block(2.8, 5.4, -4.75, -3), seeds: [1, 2], steps: 90_000 };
/** The way on beyond each beam. The cracked floor stops it up. */
const beyond = { first: block(1.4, 2.8, -2.25, -0.75), second: block(12.1, 14.5, -4.6, -3.1) };
const wholeFloor = (beam: 'first' | 'second'): Stretch => ({ solution: room, leg: `the ${beam} beam: he breaks the floor below both`, goal: beyond[beam], seeds: [1, 2, 3], steps: 60_000 });
/** From the ledge beyond the second beam, over the ghost or onto it. */
const secondBeam: Stretch = { solution: room, leg: 'over the ghost', goal: block(13.4, 19.5, -4.6, -3), seeds: [1, 2, 3], steps: 60_000 };
const endOfTower: Stretch = { solution: room, leg: 'the end of the tower', goal: block(24.8, 26.9, -8.6, -2.5), seeds: [1, 2, 3, 4, 5], steps: 18_000 };

describe('The Last Beam', () => {
  test('a recorded solution finishes the room', () => finishes(room));
  test('the same solution started 10 ticks later still finishes, or can be retried within 10 s', () => forgives(room));
  test('chain at most 5.10 m and nobody inside a box', () => keepsItsShape(room), 30_000);
  test('no dead ends: letting go is enough, without Reset', () => hasNoDeadEnds(room), LONG);
  test.each([0, 1] as const)('neither hero gets out of the tower alone: hero %i does nothing', (idle) => cannotPass(endOfTower, { idle }), LONG);
  test('nobody gets on through the floor after the first beam without Heavy', () => cannotPass(throughFloor, { never: [0, Btn.Skill] }), LONG);
  test.each(['first', 'second'] as const)('nobody gets beyond the %s beam without Heavy', (beam) => cannotPass(wholeFloor(beam), { never: [0, Btn.Skill] }), LONG);
  test('nobody gets on after the second beam without Glow', () => cannotPass(secondBeam, { never: [Btn.Skill, 0] }), LONG);
  test('both worlds match at 100 ms ping and 2% loss', () => void playTogether([room.room], recordingOf(room).script, { oneWayMs: 50, loss: 0.02 }, 1), 60_000);
});
