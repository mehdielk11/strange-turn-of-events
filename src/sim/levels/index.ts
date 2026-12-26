import type { Room } from '../room';
import { bell } from './bell';
import { firstSteps } from './firstSteps';
import { ghostStairs } from './ghostStairs';
import { rottenFloors } from './rottenFloors';
import { snap } from './snap';

/** Rooms played one after another. The browser remembers under `id` how far a player has come. */
export type Chapter = { id: string; rooms: Room[] };

/** The first chapter. A new order of its rooms needs a new `id`, or saved progress leads into the wrong one. */
export const crookedSteeple: Chapter = { id: 'crooked-steeple-1', rooms: [snap, firstSteps, rottenFloors, ghostStairs, bell] };
