import type { Room } from '../room';
import { greyRoom } from './grey';
import { placeholders } from './placeholders';

/** Rooms played one after another. The browser remembers under `id` how far a player has come. */
export type Chapter = { id: string; rooms: Room[] };

/** Until its real rooms are built, a few placeholders and the practice room, to have something to go through. */
export const crookedSteeple: Chapter = { id: 'crooked-steeple', rooms: [...placeholders, greyRoom] };
