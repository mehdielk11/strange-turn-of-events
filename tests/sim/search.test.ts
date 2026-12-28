import { beforeAll, describe, expect, test } from 'vitest';
import { Btn } from '../../src/sim/buttons';
import { greyRoom } from '../../src/sim/levels/grey';
import { initSim, type WorldView } from '../../src/sim/world';
import { block, roomOf } from './helpers';
import { make } from './play';
import { both, expectNoWay, one, search, type Script } from './search';
import { solutions } from './solutions';

beforeAll(initSim);

const { Right, Jump, Skill, Grab, Tug, Brace } = Btn;

/** Where a script leads. */
function after(script: Script, room = greyRoom) {
  const w = make(room);
  for (const buttons of script) w.step(buttons);
  return w.view();
}

/** To where both are on the right floor. */
const acrossGap = {
  script: solutions.crossGap,
  ends: ({ heroes }: WorldView): boolean => heroes.every(({ pos }) => pos.x > 2.5 && pos.y > 0.4),
};

/**
 * The shortcut that was found when the grey room was made: they drop on either side of the beam, equal weights hold still,
 * and a jump gives the slack to step in. No hoist, so no Skill. A search that doesn't find this would prove nothing about
 * other rooms.
 */
test('finds the known way past the hoist of the grey room', () => {
  const script = search(greyRoom, { seed: 8, steps: 600_000, after: acrossGap, never: Skill | Grab });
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
}, 30_000);

test('gives up after so many steps where there is no way', () => {
  expect(search({ ...step, exit: block(3, 5, 8, 9) }, { seed: 1, steps: 20_000 })).toBeNull();
});

test('a script to begin with has to lead where it should', () => {
  const upOnStep: Script = Array.from({ length: 90 }, (_, i) => [Right | (i > 10 && i < 40 ? Jump : 0), 0]);
  const ends = ({ heroes: [wren] }: WorldView): boolean => wren.grounded && wren.pos.y > 1.6;
  const options = { seed: 1, steps: 50_000 };
  expect(search(step, { ...options, after: { script: upOnStep, ends } })!.slice(0, 90)).toEqual(upOnStep);
  // As it is when somebody changes the room, or how heroes move, and forgets the script.
  expect(() => search(step, { ...options, after: { script: upOnStep.slice(0, 20), ends } })).toThrow(/does not lead to where/);
});

describe('expectNoWay', () => {
  const effort = { seeds: [1, 2], steps: 20_000 };
  const tooHigh = { ...step, boxes: [step.boxes[0], block(2, 6, 0, 4)], exit: block(3, 5, 4, 5.5) };

  test('is content if there is no way, and the same search finds the one of the control', () => {
    expect(() => expectNoWay(tooHigh, effort, { room: step })).not.toThrow();
    expect(() => expectNoWay(step, { ...effort, never: Jump | Grab | Tug }, { never: 0 })).not.toThrow();
  }, 30_000);

  test('tells the way that it has found', () => {
    expect(() => expectNoWay(step, { ...effort, never: Tug }, { never: 0 })).toThrow(/^There is a way into the exit of Test \(seed 1, \d+ steps\): \d+x/);
  });

  test('fails if the search does not find the way of the control: it would prove nothing', () => {
    expect(() => expectNoWay(tooHigh, effort, { never: 0 })).toThrow(/^The search proves nothing.*seed 1/);
    expect(() => expectNoWay(tooHigh, { ...effort, seeds: [] }, { room: step })).toThrow(/no seeds/);
  }, 30_000);
});
