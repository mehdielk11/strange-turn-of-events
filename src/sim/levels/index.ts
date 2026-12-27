import type { Room } from '../room';
import { firstSteps } from './firstSteps';
import { ghostStairs } from './ghostStairs';
import { lastBeam } from './lastBeam';
import { rottenFloors } from './rottenFloors';
import { sidewaysStair } from './sidewaysStair';
import { snap } from './snap';

/** Rooms played one after another. The browser remembers under `id` how far a player has come. */
export type Chapter = { id: string; rooms: Room[] };

/** The first chapter. A new order of its rooms needs a new `id`, or saved progress leads into the wrong one. */
export const crookedSteeple: Chapter = { id: 'crooked-steeple-2', rooms: [snap, firstSteps, rottenFloors, ghostStairs, sidewaysStair, lastBeam] };
