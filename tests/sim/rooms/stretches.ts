import type { Box } from '../../../src/sim/room';
import { block } from '../helpers';
import { expectNoWay, type Search } from '../search';
import { canBegin } from '../steps';
import { isThorough, recordingOf } from './checks';
import { solved, type Solution } from './solutions';

/**
 * A part of a room that is searched by itself: from where the recording begins the part `leg`, which has to leave both on
 * safe ground, until a hero stands in `goal`. A search goes first where it gets nearer to the middle of the goal, so that
 * has to lie on the way.
 *
 * With each of the seeds a search of `steps` steps finds the way that is there. Only then does it say something if it finds
 * none: the light takes much longer to find than a swing.
 */
export type Stretch = { solution: Solution; leg: string; goal: Box; seeds: number[]; steps: number };

export const firstGap: Stretch = { solution: solved.firstSteps, leg: 'the first gap', goal: block(1.8, 3.9, -4, 2.5), seeds: [1, 2, 3, 4, 5], steps: 18_000 };
export const firstCracked: Stretch = { solution: solved.rottenFloors, leg: 'down into the cellar', goal: block(-1.6, 1, -4, -2.5), seeds: [1, 2, 3, 4, 5], steps: 18_000 };
export const pit: Stretch = { solution: solved.rottenFloors, leg: 'through the cellar floor', goal: block(5.8, 7.9, -8, -2), seeds: [1, 2, 3, 4, 5], steps: 18_000 };
export const firstStairs: Stretch = { solution: solved.ghostStairs, leg: 'the first stairs', goal: block(0, 2.6, 3.75, 5.25), seeds: [2, 5, 10], steps: 120_000 };
/** Onto the first wall, from the cells on either side of it. */
export const firstLift: Stretch = { solution: solved.bellLift, leg: 'the first lift: she goes up on the right', goal: block(-0.3, 0.3, 2.5, 4), seeds: [1, 2, 3, 4, 5], steps: 18_000 };
/** Through the floor over the second wall, the only way there is. */
export const hatch: Stretch = { solution: solved.bellLift, leg: 'down through the floor', goal: block(7.8, 10, 2.8, 4), seeds: [1, 2, 3, 4, 5], steps: 36_000 };

/**
 * `npm test` searches with the first seed only. `npm run test:rooms` takes all of them, and plays as many steps for each check
 * as 100 searches of half a minute, or more.
 */
const THOROUGH = 180_000;
/** For the time limit of a test. */
export const LONG = 300_000;

type Limits = Partial<Pick<Search, 'idle' | 'never' | 'reached'>>;

/**
 * Nobody passes under these limits, while the same search does find the way with the `control` ones, by default none. Or it
 * finds one in a room with some `boxes` more, still under the limits: a way round that was there once.
 */
export function cannotPass({ solution, leg: name, goal, seeds, steps }: Stretch, limits: Limits, control: Limits | { boxes: Box[] } = {}): void {
  const { script, legs } = recordingOf(solution);
  const found = legs.find((l) => l.leg.name === name);
  if (!found) throw new Error(`The solution of ${solution.room.name} has no "${name}", but ${legs.map((l) => l.leg.name).join(', ')}`);
  const { leg, at } = found;
  const after = { script: script.slice(0, at), ends: (view: Parameters<typeof canBegin>[0]) => canBegin(view, leg) };
  const { room } = solution;
  const changes = 'boxes' in control ? { room: { ...room, boxes: [...room.boxes, ...control.boxes], exit: goal } } : { idle: undefined, never: 0, ...control };
  expectNoWay({ ...room, exit: goal }, {
    seeds: isThorough ? seeds : seeds.slice(0, 1),
    steps: isThorough ? Math.max(steps, THOROUGH / seeds.length) : steps,
    after,
    ...limits,
  }, changes);
}
