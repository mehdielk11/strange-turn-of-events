import type { Room } from '../room';
import { bellLift } from './bellLift';
import { bellLoft, cellar, fallenClimb, ghostClimb, rottenClimb, stormClimb } from './climbs';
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

/** The rooms that began it all, by themselves. A new order of its rooms needs a new `id`, or saved progress leads into the wrong one. */
export const crookedSteeple: Chapter = { id: 'crooked-steeple-2', rooms: [snap, firstSteps, rottenFloors, ghostStairs, bellLift, greatBell, topple, sidewaysStair, lastBeam] };

const at = (up: number, ...rooms: Room[]): Room[] => rooms.map((room) => ({ ...room, up }));

/**
 * The whole tower, 300 m. Rooms where a fall is nothing show what each climb after them asks for, where a fall is one. The bell
 * is followed by the same room on its side.
 */
export const tower: Chapter = {
  id: 'long-climb-1',
  rooms: [
    ...at(0, snap, firstSteps),
    cellar.room,
    ...at(50, rottenFloors),
    rottenClimb.room,
    ...at(100, ghostStairs),
    ghostClimb.room,
    ...at(150, bellLift),
    bellLoft.room,
    ...at(200, greatBell, topple),
    fallenClimb.room,
    ...at(250, sidewaysStair, lastBeam),
    stormClimb.room,
  ],
};
