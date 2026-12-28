import { beforeAll, describe, expect, test } from 'vitest';
import { Btn, type Buttons } from '../../../src/sim/buttons';
import { initSim } from '../../../src/sim/world';
import { block } from '../helpers';
import { make } from '../play';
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
const secondBeam: Stretch = { solution: room, leg: 'over the ghost', goal: block(13.4, 19.5, -4.6, -3), seeds: [1, 3, 4, 7, 10], steps: 60_000 };
const endOfTower: Stretch = { solution: room, leg: 'the end of the tower', goal: block(24.8, 26.9, -8.6, -2.5), seeds: [1, 2, 4, 5, 7], steps: 18_000 };

describe('The Last Beam', () => {
  test('a recorded solution finishes the room', () => finishes(room));
  test('the same solution started 10 ticks later still finishes, or can be retried within 10 s', () => forgives(room));
  test('chain at most 5.10 m and nobody inside a box', () => keepsItsShape(room), 30_000);
  test('no dead ends: letting go is enough, without Reset', () => hasNoDeadEnds(room), LONG);
  test.each([0, 1] as const)('neither hero gets out of the tower alone: hero %i does nothing', (idle) => cannotPass(endOfTower, { idle }), LONG);
  test('nobody gets on through the floor after the first beam without Heavy', () => cannotPass(throughFloor, { never: [0, Btn.Skill] }), LONG);
  test.each(['first', 'second'] as const)('nobody gets beyond the %s beam without Heavy', (beam) => cannotPass(wholeFloor(beam), { never: [0, Btn.Skill] }), LONG);
  test.each([0, 1] as const)('hero %i does not get over the pit from its highest step, by holding on to the other side', (who) => {
    // The other waits on the ledge. Every moment for the jump, and every one to hop up again.
    for (let runUp = 0; runUp <= 16; runUp++) {
      for (let hold = 1; hold <= 25; hold += 6) {
        const world = make({ ...room.room, chainOver: { x: 13.2, y: -4 }, spawns: who === 0 ? [{ x: 13.35, y: -5.3 }, { x: 12.4, y: -4.1 }] : [{ x: 12.4, y: -4.1 }, { x: 13.35, y: -5.3 }] });
        const step = (mine: Buttons): void => world.step(who === 0 ? [mine, 0] : [0, mine]);
        for (let i = 0; i < 20; i++) step(0);
        for (let i = 0; i < runUp; i++) step(Btn.Right);
        let held = 0;
        for (let i = 0; i < 110; i++) {
          const me = world.view().heroes[who];
          if (me.grabbing) held++;
          step(Btn.Right | (i < 25 || held >= hold ? Btn.Jump : 0) | (held < hold ? Btn.Grab : 0));
          const { grounded, pos } = world.view().heroes[who];
          expect(grounded && pos.x > 16 && pos.y > -4.7, `${runUp} steps of run-up, held on for ${hold}`).toBe(false);
        }
        world.dispose();
      }
    }
  }, 30_000);
  test('nobody gets on after the second beam without Glow', () => cannotPass(secondBeam, { never: [Btn.Skill, 0] }), LONG);
  test('both worlds match at 100 ms ping and 2% loss', () => void playTogether([room.room], recordingOf(room).script, { oneWayMs: 50, loss: 0.02 }, 1), 60_000);
});
