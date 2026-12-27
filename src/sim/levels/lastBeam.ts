import { box, type Box, type Room } from '../room';
import { rubble } from './shapes';

const DEEP = -21;
/** Top of the walls that hang down. */
const ROOF = 5;

/**
 * A beam on a pier, on a floor at the height `y`. On its left lies a cracked floor over a hole with a step in it, on its right
 * a chimney goes down, and under the wall that hangs beyond is the way on, 2.25 m below the floor. Who jumps falls past that:
 * one hangs in the chimney, and the other breaks the floor, sinks, and hoists the partner up to it.
 */
const hoist = (x: number, y: number): Box[] => [
  box(x - 1.6, x - 0.9, DEEP, y - 0.5), // step in the hole
  box(x - 0.9, x, DEEP, y - 1.4), // hole
  box(x, x + 0.6, DEEP, y + 0.3), // pier
  box(x, x + 0.6, y + 0.3, y + 0.7), // beam
  box(x + 1.4, x + 2.2, y - 1, ROOF), // hanging wall
];
const overHole = (x: number, y: number): Box => box(x - 1.6, x, y - 0.4, y);
const WAY_ON = -2.25;

/** The second beam, and its floor. */
const X = 10.7;
const Y = -2.35;
/** Where the tower ends, and its last floor. */
const MOUTH = 23;
const END = Y + WAY_ON;

/** The top of the fallen tower, and the way out of it. */
export const lastBeam: Room = {
  name: 'The Last Beam',
  boxes: [
    box(-8.6, -7.6, DEEP, ROOF), // left wall
    box(-7.6, -1.6, DEEP, 0), // floor
    ...hoist(0, 0),
    box(1.6, 2.8, DEEP, WAY_ON), // the way on ends at a wall
    box(4.4, 5, -3.15, ROOF), // the wall
    box(2.8, 3.5, DEEP, -3.5), // step below the hole, so that one can come back
    box(3.5, 5.6, DEEP, -4.75), // the way under the wall
    box(5.6, 6.5, DEEP, -3.55), // step up
    box(6.5, X - 1.6, DEEP, Y), // second floor
    ...hoist(X, Y),
    box(X + 2.2, X + 6.2, Y - 1, ROOF), // the same wall, over all of the ghost
    box(X + 6.4, MOUTH - 3.5, DEEP, END), // last floor
    box(MOUTH - 3.5, MOUTH - 1.5, END - 0.5, END), // the same, with room to swing under it
    box(MOUTH - 1.5, MOUTH, END + 0.7, END + 1.2), // the last block
    box(MOUTH + 1, MOUTH + 1.4, END + 0.4, ROOF), // the edge of the tower
    ...rubble(MOUTH + 2, END - 4, 1, 9, DEEP), // the hill outside
    box(MOUTH + 3.8, MOUTH + 5.4, DEEP, END + 0.5),
    box(MOUTH + 5.4, MOUTH + 7, DEEP, END + 1.5),
    box(MOUTH + 7, MOUTH + 11, DEEP, END + 2.5),
    box(MOUTH + 11, MOUTH + 12, DEEP, END + 6),
  ],
  cracked: [overHole(0, 0), box(2.8, 4.4, WAY_ON - 0.4, WAY_ON), overHole(X, Y)],
  ghosts: [box(X + 1.6, X + 6.4, END - 0.4, END)],
  spawns: [
    { x: -4.6, y: 0.5 },
    { x: -5.6, y: 0.5 },
  ],
  exit: box(MOUTH + 8, MOUTH + 10.6, END + 2.5, END + 4),
  fallY: -16,
  bubbles: [
    { who: 0, words: 'beamStart', when: 'start' },
    { who: 1, words: 'beamLedge', when: { inside: box(1.8, 4.4, WAY_ON, 0) } },
    { who: 0, words: 'beamSecond', when: { inside: box(X, X + 0.6, Y + 0.7, Y + 2.7) } },
    { who: 0, words: 'beamOutside', when: { inside: box(MOUTH + 7, MOUTH + 11, END + 2.5, END + 5) } },
  ],
  hint: { x: 0.3, y: 0.7 },
};
