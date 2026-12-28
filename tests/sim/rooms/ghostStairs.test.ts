import { beforeAll, describe, test } from 'vitest';
import { Btn } from '../../../src/sim/buttons';
import { initSim, type WorldView } from '../../../src/sim/world';
import { expectNoWay, stands } from '../search';
import { brace, canBegin, on, Pair, runOff, stay, wait, where, type Leg } from '../steps';
import { make } from '../play';
import { block } from '../helpers';
import { finishes, forgives, hasNoDeadEnds, isThorough, keepsItsShape, recordingOf } from './checks';
import { solved } from './solutions';
import { cannotPass, firstStairs, LONG } from './stretches';
import { playTogether } from './together';

beforeAll(initSim);

const room = solved.ghostStairs;

/** Both have gone up the first stairs, and he has come down again: she stands on the landing, and he below. */
const heIsBelow: Leg = { name: 'he is below', from: [on(-0.2, 2.8, 3.75), on(-6, 0, 0)], steps: [[stay, stay]] };
function withHerUp() {
  const { script, legs } = recordingOf(room);
  const up = script.slice(0, legs.find(({ leg }) => leg.name === 'over the pit')!.at);
  const world = make(room.room);
  for (const buttons of up) world.step(buttons);
  const comeDown: Leg = { name: 'he goes down again', from: [on(-0.2, 2.8, 3.75), on(-0.2, 2.8, 3.75)], steps: [[wait, runOff(-1)], [brace, wait]] };
  const pair = new Pair([comeDown, heIsBelow], world.view().tick);
  while (!canBegin(world.view(), heIsBelow)) {
    if (up.length > 1800) throw new Error(`He does not get down: ${where(world.view())}`);
    up.push(pair.press(world.view()));
    world.step(up.at(-1)!);
  }
  return { script: up, ends: (view: WorldView) => canBegin(view, heIsBelow) };
}

describe('Ghost Stairs', () => {
  test('a recorded solution finishes the room', () => finishes(room));
  test('the same solution started 10 ticks later still finishes, or can be retried within 10 s', () => forgives(room));
  test('chain at most 5.10 m and nobody inside a box', () => keepsItsShape(room));
  test('no dead ends: letting go is enough, without Reset', () => hasNoDeadEnds(room), LONG);
  test('Bodkin does not get up the first stairs alone', () => cannotPass(firstStairs, { idle: 0 }), LONG);
  test('Wren does not get Bodkin up to the first landing if he does nothing', () => {
    const landing = { ...room.room, exit: block(0, 2.6, 3.75, 5.25) };
    const reached = ({ heroes: [, bodkin] }: WorldView): boolean => bodkin.grounded && stands(bodkin.pos, landing);
    const seeds = isThorough ? [2, 3, 5, 8] : [3];
    expectNoWay(landing, { seeds, steps: 120_000, after: withHerUp(), who: 1, reached, idle: 1 }, { idle: undefined });
  }, LONG);
  test('nobody gets up the first stairs without Glow', () => cannotPass(firstStairs, { never: Btn.Skill }), LONG);
  test('both worlds match at 100 ms ping and 2% loss', () => void playTogether([room.room], recordingOf(room).script, { oneWayMs: 50, loss: 0.02 }, 1), 60_000);
});
