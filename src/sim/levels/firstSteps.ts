import { box, FLOOR_DEPTH, type Room } from '../room';

const DEEP = -FLOOR_DEPTH - 5;
const CEILING = 7;

/** A stair with two pieces missing. Walls hang down into the gaps, so nobody jumps over: one braces, the other swings. */
export const firstSteps: Room = {
  name: 'First Steps',
  boxes: [
    box(-7, -6, DEEP, CEILING), // left wall
    box(-6, -5, DEEP, 0), // floor
    box(-5, 0, -0.5, 0), // first edge: room to swing under it
    box(1, 1.4, -0.8, CEILING), // first hanging wall
    // Whoever hangs on a long chain comes up on the lowest step, on a short one further up.
    box(2.4, 3.1, DEEP, -4.2),
    box(3.1, 3.8, DEEP, -3),
    box(3.8, 5, DEEP, -1.8),
    box(5, 6.2, DEEP, -0.6),
    box(6.2, 7.2, DEEP, 0.6), // floor
    box(7.2, 11.8, 0.1, 0.6), // second edge
    box(12.8, 13.2, -0.2, CEILING), // second hanging wall
    // Higher up than the first stairs: from right at the edge the chain is too long.
    box(14.4, 15.1, DEEP, -2.8),
    box(15.1, 15.8, DEEP, -1.6),
    box(15.8, 17, DEEP, -0.4),
    box(17, 18.2, DEEP, 0.8),
    box(18.2, 21, DEEP, 2),
    box(21, 22, DEEP, CEILING), // right wall
  ],
  spawns: [
    { x: -4, y: 0.5 },
    { x: -3, y: 0.5 },
  ],
  exit: box(19, 20.8, 2, 3.5),
  fallY: -10.5,
  ghosts: [],
  cracked: [],
  bubbles: [],
  hint: { x: 0, y: 0.4 },
};
