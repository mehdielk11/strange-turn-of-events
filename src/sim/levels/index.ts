import type { Room } from '../room';
import { greyRoom } from './grey';
import { tryouts } from './tryouts';

/** Rooms played one after another. The browser remembers under `id` how far a player has come. */
export type Chapter = { id: string; rooms: Room[] };

/** Until its real rooms are built, one to try out each part, and the practice room, to have something to go through. */
export const crookedSteeple: Chapter = { id: 'crooked-steeple', rooms: [...tryouts, greyRoom] };
