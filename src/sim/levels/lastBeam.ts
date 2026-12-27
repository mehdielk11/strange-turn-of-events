import { box, type Box, type Room } from '../room';
import { rubble } from './shapes';

const DEEP = -16;
/** Top of the walls that hang down. */
const ROOF = 6;

/**
 * A beam on a pier. On its left lies a cracked floor over a hole with a step in it, on its right a chimney goes down, and
 * under the hanging wall beyond that is a way on, at 2.25 m below the floor. Nobody falls into that: one hangs in the chimney
 * and is hoisted up to it by the other, who breaks the floor and sinks.
 */
const hoist = (x: number): Box[] => [
  box(x - 1.6, x - 0.9, DEEP, -0.5), // step in the hole
  box(x - 0.9, x, DEEP, -1.6), // hole
  box(x, x + 0.6, DEEP, 0.3), // pier
  box(x, x + 0.6, 0.3, 0.7), // beam
  box(x + 1.4, x + 2.2, -1, ROOF), // hanging wall
];
const crackedAt = (x: number): Box => box(x - 1.6, x, -0.4, 0);

const FIRST = 0;
const SECOND = 8.6;
/** Where the tower ends. */
const MOUTH = 20.4;

/** The top of the fallen tower, and the way out of it. */
export const lastBeam: Room = {
  name: 'The Last Beam',
  boxes: [
    box(-8.6, -7.6, DEEP, ROOF), // left wall
    box(-7.6, FIRST - 1.6, DEEP, 0), // floor
    ...hoist(FIRST),
    box(FIRST + 1.4, 3.6, DEEP, -2.25), // way on
    box(3.6, 4.4, DEEP, -1.1), // steps up
    box(4.4, SECOND - 1.6, DEEP, 0), // second floor
    ...hoist(SECOND),
    box(SECOND + 4.2, MOUTH - 3.5, DEEP, -2.25), // third floor
    box(MOUTH - 3.5, MOUTH - 1.5, -1.9, -1.4), // the same, with room to swing under it
    box(MOUTH - 1.5, MOUTH, -0.7, -0.2), // the last block
    box(MOUTH + 1, MOUTH + 1.4, -1, ROOF), // the edge of the tower
    ...rubble(MOUTH + 2, -5.4, 1, 9, DEEP), // the hill outside
    box(MOUTH + 3.8, MOUTH + 5.4, DEEP, -0.9),
    box(MOUTH + 5.4, MOUTH + 7, DEEP, 0.1),
    box(MOUTH + 7, MOUTH + 11, DEEP, 1.1),
    box(MOUTH + 11, MOUTH + 12, DEEP, 4.6),
  ],
  cracked: [crackedAt(FIRST), crackedAt(SECOND)],
  ghosts: [box(SECOND + 1.4, SECOND + 4.2, -2.65, -2.25)],
  spawns: [
    { x: -4.6, y: 0.5 },
    { x: -5.6, y: 0.5 },
  ],
  exit: box(MOUTH + 8, MOUTH + 10.6, 1.1, 2.6),
  fallY: -12,
  bubbles: [],
  hint: { x: 0.3, y: 1 },
};
