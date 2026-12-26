import { box, FLOOR_DEPTH, type Room } from '../room';

const WALL_TOP = 9;

/** A TRY-OUT ROOM, not a room of the story, until that is built. Up the stairs, over the clapper with a jump, and swing. The way out is open all the time. */
export const bell: Room = {
  name: 'Try-out: the bell',
  boxes: [
    box(-9, 7, -FLOOR_DEPTH, 0), // floor
    box(-10, -9, -FLOOR_DEPTH, WALL_TOP), // left wall
    box(-9, -7, 0, 2.4), // upper stair
    box(-7, -5, 0, 1.2), // lower stair
    box(-6, -1.2, 3.2, 3.6), // ledge beside the clapper
    box(7, 8, -FLOOR_DEPTH, WALL_TOP), // right wall
  ],
  bell: { at: { x: 0, y: 7.6 }, clapper: box(-0.2, 0.2, 4, 4.6), swings: 5 },
  spawns: [
    { x: -2.5, y: 0.5 },
    { x: -1.5, y: 0.5 },
  ],
  exit: box(4.5, 6.5, 0, 1.5),
  fallY: -8,
  ghosts: [],
  cracked: [],
  bubbles: [],
  hint: { x: 0, y: 4.3 },
};
