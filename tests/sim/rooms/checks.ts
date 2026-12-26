import { expect } from 'vitest';
import type { Buttons } from '../../../src/sim/buttons';
import { solidBoxes, solidIn } from '../../../src/sim/props';
import type { Room } from '../../../src/sim/room';
import { SimWorld, type WorldView } from '../../../src/sim/world';
import { ALL, chainInside, chainLength, depth, randomButtons } from '../helpers';
import { copyOf, make } from '../play';
import { search, type Script, type Search } from '../search';
import { follow, legAt, record, reset, SETTLED, type Played } from '../steps';
import type { Solution } from './solutions';

/** What every room of the chapter has to pass. A test file for each room calls these. */

/** `npm run test:rooms` makes all searches, `npm test` one in ten. The first shares them out between its processes. */
const IS_THOROUGH = import.meta.env.MODE === 'rooms';
const [PART, PARTS] = IS_THOROUGH ? [Number(process.env.PART), Number(process.env.PARTS)] : [0, 1];
const SEARCHES = IS_THOROUGH ? 500 : 50;
/** Steps that a script may have, and that one search plays in all. */
const LONGEST = 1800;
const PLAYED = 7200;
/** Time for a test that searches. */
export const LONG = IS_THOROUGH ? 1_800_000 : 120_000;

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

/** Checks that two who let go now, and hold Reset if that is not enough, can soon go on, and that this ends the room. */
function goesOn(world: SimWorld, { legs }: Solution, from: string): void {
  const all = legs();
  let steps = 0;
  const press = (buttons: Buttons): void => {
    world.step([buttons, buttons]);
    steps++;
  };
  while (steps < REST && !legAt(world.view(), all)) press(0);
  if (!legAt(world.view(), all) && !world.view().finished) {
    for (const [buttons] of reset) press(buttons);
    while (steps < RETRY && !legAt(world.view(), all)) press(0);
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

/** Plays at random from 200 moments of the recording. */
export function hasNoDeadEnds(solution: Solution): void {
  const { script } = recordingOf(solution);
  const world = make(solution.room);
  let next = 0;
  for (let n = 0; n < 200; n++) {
    const at = Math.floor((script.length * n) / 200);
    play(world, script.slice(next, at));
    next = at;
    const strayed = copyOf(world, solution.room);
    const buttons = randomButtons(n + 1, ALL);
    for (let i = 60 + ((n * 97) % 400); i > 0; i--) strayed.step(buttons());
    goesOn(strayed, solution, `state ${n}, from step ${at}`);
    strayed.dispose();
  }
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

/**
 * Moments from which the searches begin: the start, and along the recorded way up to where only the last leg is left. From
 * the start alone a search hardly ever gets to the second half of a room.
 */
export function moments(solution: Solution, until: string): number[] {
  const { legs } = recordingOf(solution);
  const end = legs.find(({ leg }) => leg.name === until);
  if (!end) throw new Error(`no leg "${until}"`);
  const begun = legs.filter(({ at }) => at <= end.at).map(({ at }) => at);
  return [0, ...begun.slice(1)];
}

export type Quest = Pick<Search, 'never' | 'idle' | 'reached'> & { from: number[]; room?: Room };

/** How many of the searches found a way. They share the moments between them. */
export function ways(solution: Solution, { from, room = solution.room, ...rules }: Quest, searches = SEARCHES): number {
  const { script } = recordingOf(solution);
  let found = 0;
  for (let seed = 1 + PART; seed <= searches; seed += PARTS) {
    const after = script.slice(0, from[seed % from.length]);
    if (search(room, { seed, steps: PLAYED, longest: LONGEST, after, ...rules })) found++;
  }
  return found;
}
export type { WorldView };
export { SETTLED };
