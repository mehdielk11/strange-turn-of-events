import { beforeAll, expect, test } from 'vitest';
import { Btn } from '../../src/sim/buttons';
import { greyRoom } from '../../src/sim/levels/grey';
import { initSim } from '../../src/sim/world';
import { block, roomOf } from './helpers';
import { make } from './play';
import { both, one, search, type Script } from './search';
import { solutions } from './solutions';

beforeAll(initSim);

const { Skill, Grab, Tug, Brace } = Btn;

/** Where a script leads. */
function after(script: Script, room = greyRoom) {
  const w = make(room);
  for (const buttons of script) w.step(buttons);
  return w.view();
}

/**
 * The shortcut that was found when the grey room was made: they drop on either side of the beam, equal weights hold still,
 * and a jump gives the slack to step in. No hoist, so no Skill. A search that doesn't find this would prove nothing about
 * other rooms.
 */
test('finds the known way past the hoist of the grey room', () => {
  const script = search(greyRoom, { seed: 7, steps: 600_000, after: solutions.crossGap, never: Skill | Grab });
  expect(script).not.toBeNull();
  expect(script!.slice(0, solutions.crossGap.length)).toEqual(solutions.crossGap);
  expect(script!.length).toBeLessThanOrEqual(solutions.crossGap.length + 1800);
  for (const pressed of script!.slice(solutions.crossGap.length)) expect((pressed[0] | pressed[1]) & (Skill | Grab)).toBe(0);
  expect(one(after(script!), greyRoom)).toBe(true);
}, 60_000);

/** A step that anyone can jump on, and the exit on top. */
const step = roomOf([block(-6, 6, -1, 0), block(2, 6, 0, 1.2)], [{ x: -1, y: 0.5 }, { x: 0, y: 0.5 }], { exit: block(3, 5, 1.2, 2.7) });

test('a seed always gives the same script, and nobody presses what they may not', () => {
  const options = { seed: 3, steps: 100_000, never: [Tug, Brace] as [number, number], reached: both };
  const script = search(step, options)!;
  expect(search(step, options)).toEqual(script);
  expect(script.some(([wren]) => wren & Tug)).toBe(false);
  expect(script.some(([, bodkin]) => bodkin & Brace)).toBe(false);
  expect(script.some(([wren]) => wren & Brace)).toBe(true);
  expect(both(after(script, step), step)).toBe(true);
});

test('with one hero idle the other is on their own', () => {
  for (const idle of [0, 1] as const) {
    const script = search(step, { seed: 5, steps: 200_000, idle })!;
    expect(script.every((pressed) => pressed[idle] === 0)).toBe(true);
    expect(one(after(script, step), step)).toBe(true);
    expect(search(step, { seed: 5, steps: 20_000, idle, reached: both })).toBeNull();
  }
});

test('gives up after so many steps where there is no way', () => {
  expect(search({ ...step, exit: block(3, 5, 8, 9) }, { seed: 1, steps: 20_000 })).toBeNull();
});
