/// <reference types="vite/client" />
import { expect } from 'vitest';
import { Btn, type Buttons } from '../../../src/sim/buttons';
import { solidBoxes, solidIn } from '../../../src/sim/props';
import type { SimWorld } from '../../../src/sim/world';
import { ALL, chainInside, chainLength, depth, randomButtons } from '../helpers';
import { copyOf, make } from '../play';
import type { Script } from '../search';
import { follow, legAt, Pair, record, reset, where, type Leg, type Played } from '../steps';
import type { Solution } from './solutions';

/** What every room of the chapter has to pass. A test file for each room calls these. */

/** `npm run test:rooms` checks everything, `npm test` about a tenth. */
export const isThorough = import.meta.env.MODE === 'rooms';

/** Steps within which two who made a mistake can try again, and those that they are given to come to rest. */
const RETRY = 600;
const REST = 180;

const recordings = new Map<Solution, Played>();
export function recordingOf(solution: Solution): Played {
  let played = recordings.get(solution);
  if (!played) recordings.set(solution, (played = record(solution.room, solution.legs())));
  return played;
}

const play = (world: SimWorld, script: Script): void => script.forEach((buttons) => world.step(buttons));

/** The recording ends the room at its last step and not before. */
export function finishes(solution: Solution): void {
  const { script } = recordingOf(solution);
  const world = make(solution.room);
  play(world, script.slice(0, -1));
  expect(world.view().finished).toBe(false);
  play(world, script.slice(-1));
  expect(world.view().finished).toBe(true);
}

/** Whether both are where a part of the way begins, and at rest. Who swings goes on swinging, and can begin from that if there is a part for it. */
function canGoOn(world: SimWorld, legs: Leg[]): boolean {
  const view = world.view();
  const leg = legAt(view, legs);
  return leg !== undefined && (leg.when !== undefined || view.heroes.every(({ vel }) => Math.abs(vel.x) < 0.3));
}

/** Checks that two who let go now, and hold Reset if that is not enough, can soon go on, and that this ends the room. */
function goesOn(world: SimWorld, { legs }: Solution, from: string): void {
  const all = legs();
  let steps = 0;
  const press = (buttons: Buttons): void => {
    world.step([buttons, buttons]);
    steps++;
  };
  while (steps < REST && !canGoOn(world, all)) press(0);
  if (!canGoOn(world, all) && !world.view().finished) {
    for (const [buttons] of reset) press(buttons);
    while (steps < RETRY && !canGoOn(world, all)) press(0);
  }
  if (world.view().finished) return;
  try {
    follow(world, all);
  } catch (e) {
    throw new Error(`${from}, after ${steps} steps: ${(e as Error).message}`);
  }
  expect(world.view().finished).toBe(true);
}

/** Both, or only one of the two, begin 10 ticks late. */
export function forgives(solution: Solution): void {
  const { script } = recordingOf(solution);
  for (const late of [[0, 1], [0], [1]]) {
    const world = make(solution.room);
    for (let i = 0; i < script.length + 10 && !world.view().finished; i++) {
      world.step([0, 1].map((hero) => script[late.includes(hero) ? i - 10 : i]?.[hero] ?? 0) as [Buttons, Buttons]);
    }
    if (!world.view().finished) goesOn(world, solution, `hero ${late} late`);
  }
}

/**
 * Plays at random from 200 moments of the recording, or a tenth of them. Both then let go, and nothing else: within 6 s they must have come to
 * rest where a part of the way begins, and get from there to the end, without ever holding Reset.
 */
export function hasNoDeadEnds(solution: Solution): void {
  const { room, legs } = solution;
  const { script } = recordingOf(solution);
  const world = make(room);
  const stuck: string[] = [];
  let next = 0;
  for (let n = 0; n < 200; n += isThorough ? 1 : 10) {
    const at = Math.floor((script.length * n) / 200);
    play(world, script.slice(next, at));
    next = at;
    const strayed = copyOf(world, room);
    const buttons = randomButtons(n + 1, ALL);
    for (let i = 60 + ((n * 97) % 400); i > 0; i--) strayed.step(buttons());
    const why = strandedAt(strayed, legs());
    if (why) stuck.push(`state ${n}, from step ${at}: ${why}`);
    strayed.dispose();
  }
  expect(stuck).toEqual([]);
}

const LET_GO = 360;
const TO_THE_END = 5400;
function strandedAt(world: SimWorld, legs: Leg[]): string | undefined {
  for (let t = 0; !world.view().finished && !canGoOn(world, legs); t++) {
    if (t === LET_GO) return `no way on from ${where(world.view())}`;
    world.step([0, 0]);
  }
  const pair = new Pair(legs, world.view().tick);
  for (let t = 0; !world.view().finished; t++) {
    const buttons = pair.press(world.view());
    if (t === TO_THE_END || (buttons[0] & buttons[1] & Btn.Reset) !== 0) return `not to the end: ${pair.trouble.join('; ')}`;
    world.step(buttons);
  }
  return undefined;
}

/** On the recorded way and in random play from it. */
export function keepsItsShape(solution: Solution): void {
  const { room } = solution;
  const { script } = recordingOf(solution);
  const world = make(room);
  const check = (w: SimWorld, when: string): void => {
    const view = w.view();
    const solid = solidBoxes(room, solidIn(room, view));
    // In plain comparisons: `expect` takes longer than the step.
    if (view.chained && chainLength(w) > 5.1) throw new Error(`${when}: the chain is ${chainLength(w)} m long`);
    if (view.chained && chainInside(w, solid) > 0.02) throw new Error(`${when}: ${chainInside(w, solid)} m of the chain are inside a box`);
    for (const { pos } of view.heroes) if (depth(pos, solid) > 0.05) throw new Error(`${when}: a hero is ${depth(pos, solid)} m inside a box`);
  };
  script.forEach((buttons, i) => {
    if (i % 60 === 0) {
      const strayed = copyOf(world, room);
      const random = randomButtons(i + 1, ALL);
      for (let j = 0; j < 300; j++) {
        strayed.step(random());
        check(strayed, `${j} random steps after step ${i}`);
      }
      strayed.dispose();
    }
    world.step(buttons);
    check(world, `step ${i}`);
  });
}
