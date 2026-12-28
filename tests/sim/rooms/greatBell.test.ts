import { beforeAll, describe, expect, test } from 'vitest';
import { Btn, type Buttons } from '../../../src/sim/buttons';
import { initSim, type WorldView } from '../../../src/sim/world';
import { ALL, randomButtons } from '../helpers';
import { make } from '../play';
import { search } from '../search';
import { follow, record } from '../steps';
import { finishes, forgives, hasNoDeadEnds, keepsItsShape } from './checks';
import { solved } from './solutions';

beforeAll(initSim);

const bell = solved.greatBell;
const { room } = bell;
const hasRung = ({ bell }: WorldView): boolean => bell!.rung === 5;

describe('The Great Bell', () => {
  test('a recorded solution finishes the room', () => finishes(bell));
  test('the same solution started 10 ticks later still finishes, or can be retried within 10 s', () => forgives(bell), 30_000);
  test('chain at most 5.10 m and nobody inside a box', () => keepsItsShape(bell), 30_000);
  test('no dead ends: letting go is enough, without Reset', () => hasNoDeadEnds(bell), 60_000);

  test('from anywhere on the floor both hang on the bell again within 10 s', () => {
    for (const [x, floor] of [[-8.4, 3], [-7.1, 2], [-4, 0], [-1, 0], [2, 0], [4.8, 0]]) {
      const world = make({ ...room, spawns: [{ x, y: floor + 0.5 }, { x: x - 0.1, y: floor + 0.5 }] });
      for (let i = 0; i < 20; i++) world.step([0, 0]);
      let hung = 0;
      const { step } = world;
      world.step = (b: [Buttons, Buttons]) => {
        step.call(world, b);
        const { bends, heroes, tick } = world.view();
        if (!hung && bends.length > 1 && heroes.every((h) => !h.grounded)) hung = tick;
      };
      follow(world, bell.legs());
      expect(hung, `from ${x}`).toBeGreaterThan(0);
      expect(hung, `from ${x}`).toBeLessThan(600);
    }
  });

  test('a real pair, 10 to 20 steps late and uneven, rings it in 10 to 20 s once they hang', () => {
    const { script, legs } = record(room, bell.legs());
    const from = legs.at(-1)!.at + 90;
    const times: number[] = [];
    for (let seed = 1; seed <= 12; seed++) {
      const world = make(room);
      for (const b of script.slice(0, from)) world.step(b);
      const ears = [listener(10, seed), listener(14, seed + 50)];
      let steps = 0;
      for (; steps < 2400 && !hasRung(world.view()); steps++) {
        const { bell } = world.view();
        world.step([ears[0](bell!.way), ears[1](bell!.way)]);
      }
      times.push(steps / 60);
    }
    times.sort((a, b) => a - b);
    console.log(`The Great Bell, late and uneven pairs: ${times.map((t) => t.toFixed(0)).join(' ')} s`);
    expect(times[6]).toBeLessThan(20);
    expect(times[10]).toBeLessThan(30);
  }, 30_000);

  test('neither rings it alone, and hanging there without swinging does not either', () => {
    const { script, legs } = record(room, bell.legs());
    const from = legs.at(-1)!.at + 90;
    for (const alone of [0, 1] as const) {
      for (const other of [() => 0, () => Btn.Right, () => Btn.Brace | Btn.Grab]) {
        const world = make(room);
        for (const b of script.slice(0, from)) world.step(b);
        const ear = listener(0, 1);
        for (let i = 0; i < 3600; i++) {
          const mine = ear(world.view().bell!.way);
          world.step(alone === 0 ? [mine, other()] : [other(), mine]);
          if (world.view().bell!.rung > 0) throw new Error(`hero ${alone} rings it alone after ${i} steps`);
        }
      }
    }
    for (const idle of [0, 1] as const) {
      expect(search(room, { seed: 3, steps: 60_000, idle, reached: hasRung }), `hero ${idle} does nothing`).toBeNull();
    }
  }, 60_000);

  test('nobody gets out before it has rung, whatever they press', () => {
    for (let seed = 1; seed <= 5; seed++) {
      const world = make(room);
      const buttons = randomButtons(seed, ALL);
      for (let i = 0; i < 3000 && !hasRung(world.view()); i++) {
        world.step(buttons());
        const { finished, heroes } = world.view();
        if (finished || heroes.some(({ pos }) => pos.y > 8)) throw new Error(`seed ${seed}, step ${i}`);
      }
    }
  });
});

/** Pushes the way that the clapper goes, but `late` steps after it turned round, and up to 8 more. */
function listener(late: number, seed: number): (way: number) => Buttons {
  const random = randomButtons(seed, 127);
  let press: Buttons = Btn.Right;
  let was = 0;
  let wait = 0;
  return (way) => {
    if (way !== was) wait = late + (late > 0 ? random()[0] % 9 : 0);
    was = way;
    if (wait-- <= 0 && way !== 0) press = way > 0 ? Btn.Right : Btn.Left;
    return press;
  };
}
