import { box, FLOOR_DEPTH, type Room } from '../room';

/** The right wall is the floor once the tower lies on its side, and everything is laid out for both. */
const RIGHT = 5.2;
const LEFT = -9;
const ROOF = 10.5;
/** Beyond the roof is the way out, later. */
const END = 16;

/**
 * The belfry. One jumps over the clapper, the other steps off the ledge: so both hang from it, one on either side, and
 * swing together until the bell has rung five times. Then the tower falls over.
 */
export const greatBell: Room = {
  name: 'The Great Bell',
  boxes: [
    box(LEFT, RIGHT, -FLOOR_DEPTH, 0), // floor: too low for who hangs from the clapper, however uneven the chain
    box(LEFT - FLOOR_DEPTH, LEFT, -FLOOR_DEPTH, END), // left wall
    box(RIGHT, RIGHT + FLOOR_DEPTH, -FLOOR_DEPTH, END + 1), // right wall
    box(LEFT, -7.7, 0, 3), // stairs back up, in a gap beside the wall
    box(-7.7, -6.5, 0, 2),
    box(-6.5, -5.2, 0, 1),
    box(-6.4, -1.2, 3.7, 4.1), // ledge beside the clapper
    box(LEFT, 2.6, ROOF, ROOF + 1), // roof, with a skylight
    box(LEFT, RIGHT, END, END + 1), // the end of the world, once that has turned
  ],
  bell: { at: { x: 0, y: 8.1 }, clapper: box(-0.2, 0.2, 4.5, 5.1), swings: 5 },
  topples: true,
  spawns: [
    { x: -3.3, y: 4.6 },
    { x: -4.3, y: 4.6 },
  ],
  exit: box(RIGHT - 1.6, RIGHT, 8.4, 10.4),
  fallY: -9,
  ghosts: [],
  cracked: [],
  bubbles: [
    { who: 1, words: 'bellSign', when: 'start' },
    { who: 0, words: 'bellJump', when: { inside: box(-2.4, 0, 4.1, 6.5) } },
    { who: 1, words: 'bellFell', when: { inside: box(-5, RIGHT, 0, 0.8) } },
  ],
  hint: { x: 0, y: 5.1 },
};
