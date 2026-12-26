import { box, type Room } from '../room';

const DEEP = -13;
const CEILING = 10.4;

/** Steps that are there only in Wren's light. So is the last door: she has to stand back from it. */
export const ghostStairs: Room = {
  name: 'Ghost Stairs',
  boxes: [
    box(-7, -6, DEEP, CEILING), // left wall
    box(-6, 0, DEEP, 0), // floor
    box(0, 2.6, DEEP, 3.75), // first landing: higher than any climb without a light
    box(6.6, 7, 2.95, CEILING), // hanging wall
    box(8, 8.7, DEEP, -0.05), // stairs beyond the pit
    box(8.7, 9.4, DEEP, 0.95),
    box(9.4, 16, DEEP, 1.95), // second landing
    box(7, 10.2, 5, 5.4), // top landing
    box(16, 17, DEEP, CEILING), // right wall
  ],
  ghosts: [
    box(-3.6, -2, 0.95, 1.25), // stairs
    box(-1.7, -0.4, 2.2, 2.5),
    box(3.4, 5.6, 2.55, 3.75), // over the pit, and thick enough to stay in the light of who hangs from it
    box(13.4, 14.8, 2.8, 3.1), // stairs
    box(11.1, 12.4, 3.95, 4.25),
    box(9.6, 9.9, 6.2, CEILING), // door
  ],
  cracked: [],
  spawns: [
    { x: -4, y: 0.5 },
    { x: -5, y: 0.5 },
  ],
  exit: box(7.5, 9.1, 5.4, 6.9),
  fallY: -7,
  bubbles: [],
  hint: { x: -2.8, y: 1.2 },
};
