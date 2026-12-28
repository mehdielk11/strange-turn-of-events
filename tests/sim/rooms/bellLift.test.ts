import { beforeAll, describe, expect, test } from 'vitest';
import { Btn, type Buttons } from '../../../src/sim/buttons';
import { bellLift } from '../../../src/sim/levels/bellLift';
import { initSim, SimWorld } from '../../../src/sim/world';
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
  test('no dead ends: letting go is enough, without Reset', () => hasNoDeadEnds(room), LONG);
  test.each([0, 1] as const)('neither hero gets up the first wall alone: hero %i does nothing', (idle) => cannotPass(firstLift, { idle }), LONG);
  test('nobody gets down to the second lift without Heavy', () => cannotPass(hatch, { never: Btn.Skill }), LONG);
  test('both worlds match at 100 ms ping and 2% loss', () => void playTogether([room.room], recordingOf(room).script, { oneWayMs: 50, loss: 0.02 }, 1), 60_000);

  test('then he steps off his ledge and climbs up to her', () => {
    const world = new SimWorld([bellLift]);
    const hold = (steps: number, hers: Buttons, theirs: Buttons): void => {
      for (let i = 0; i < steps; i++) world.step([hers, theirs]);
    };
    hold(60, 0, 0);
    hold(120, 0, Btn.Skill);
    hold(6, Btn.Jump, 0);
    hold(60, 0, 0);
    hold(40, Btn.Brace, Btn.Left);
    hold(300, Btn.Brace, Btn.Tug);
    for (const { grounded, pos } of world.view().heroes) expect(grounded && pos.y > 2.95).toBe(true);
    world.dispose();
  });
  describe('she hangs below the edge of the first wall', () => {
    const { Left, Jump, Grab, Skill, Brace } = Btn;
    const his: [string, Buttons][] = [['only hangs there', 0], ['is heavy', Skill], ['braces', Brace]];
    test.each(his)('one jump gets her onto it, however tired her hands, while he %s', (_, his) => {
      for (const isTired of [false, true]) {
        for (const wait of [0, 7, 30]) {
          for (const [name, held] of [['left held', Left], ['nothing else', 0], ['holding on', Left | Grab]] as const) {
            const world = new SimWorld([bellLift]);
            const hold = (steps: number, hers: Buttons, theirs: Buttons): void => {
              for (let i = 0; i < steps; i++) world.step([hers, theirs]);
            };
            hold(60, 0, 0);
            hold(120, 0, Skill);
            if (isTired) hold(260, Left | Grab, 0);
            expect(world.view().heroes[0].grip === 0).toBe(isTired);
            hold(wait, 0, his);
            const isUp = (): boolean => world.view().heroes[0].grounded && world.view().heroes[0].pos.y > 2.95;
            // Left stays held for more than a second: the wall is thin, and she does not run down its other side.
            for (let i = 0; i < 75; i++) world.step([held | (i < 6 ? Jump : 0), his]);
            expect(isUp(), `tired: ${isTired}, after ${wait}, ${name}`).toBe(true);
            // A new press is meant.
            hold(5, 0, his);
            hold(40, Left, his);
            expect(isUp(), 'walks on').toBe(false);
            world.dispose();
          }
        }
      }
    });
  });
});
