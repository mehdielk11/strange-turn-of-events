import type { Room } from '../room';
import { bellLift } from './bellLift';
import { firstSteps } from './firstSteps';
import { greatBell } from './greatBell';
import { ghostStairs } from './ghostStairs';
import { lastBeam } from './lastBeam';
import { rottenFloors } from './rottenFloors';
import { sidewaysStair } from './sidewaysStair';
import { snap } from './snap';
import { topple } from './topple';

/** Rooms played one after another. The browser remembers under `id` how far a player has come. */
export type Chapter = { id: string; rooms: Room[] };

/** The first chapter. A new order of its rooms needs a new `id`, or saved progress leads into the wrong one. */
export const crookedSteeple: Chapter = { id: 'crooked-steeple-2', rooms: [snap, firstSteps, rottenFloors, ghostStairs, bellLift, greatBell, topple, sidewaysStair, lastBeam] };
