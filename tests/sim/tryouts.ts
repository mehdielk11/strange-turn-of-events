import { bell } from '../../src/sim/levels/bell';
import { greyRoom } from '../../src/sim/levels/grey';
import { box, FLOOR_DEPTH, type Room } from '../../src/sim/room';

// Small rooms, one for each part. The game had them until its real rooms were built.

const WALL_TOP = 9;
const plain = { fallY: -8, ghosts: [], cracked: [], bubbles: [] };

/** A ledge that no jump reaches: jump at it, hold on, and hop up. */
const grab: Room = {
  ...plain,
  name: 'Try-out 1: grab',
  boxes: [
    box(-7, 9, -FLOOR_DEPTH, 0), // floor
    box(-8, -7, -FLOOR_DEPTH, WALL_TOP), // left wall
    box(0, 4, 0, 1.9), // ledge
    box(9, 10, -FLOOR_DEPTH, WALL_TOP), // right wall
  ],
  spawns: [
    { x: -4.5, y: 0.5 },
    { x: -3.5, y: 0.5 },
  ],
  exit: box(6, 8, 0, 1.5),
  hint: { x: 0, y: 1.9 },
};

/** Two platforms over a pit, and one to grab, which Wren has to light from below for Bodkin. */
const glow: Room = {
  ...plain,
  name: 'Try-out 2: glow',
  boxes: [
    box(-6, 0, -FLOOR_DEPTH, 0), // left floor
    box(7, 13, -FLOOR_DEPTH, 0), // right floor
    box(-7, -6, -FLOOR_DEPTH, WALL_TOP), // left wall
    box(13, 14, -FLOOR_DEPTH, WALL_TOP), // right wall
  ],
  ghosts: [
    box(0.7, 3.2, -0.3, 0), // first
    box(4, 6.5, -0.3, 0), // second
    box(-5.6, -4.2, 1.6, 1.9), // over the left floor
  ],
  spawns: [
    { x: -3.5, y: 0.5 },
    { x: -2.5, y: 0.5 },
  ],
  exit: box(10.5, 12.5, 0, 1.5),
  hint: { x: 1.9, y: 0 },
};

/** The way on leads down through the floor. */
const cracked: Room = {
  ...plain,
  name: 'Try-out 3: a cracked floor',
  boxes: [
    box(-6, 1, -FLOOR_DEPTH, 0), // left floor
    box(1, 9, -FLOOR_DEPTH, -3), // cellar
    box(3.4, 9, -0.6, WALL_TOP), // wall over the cellar
    box(-7, -6, -FLOOR_DEPTH, WALL_TOP), // left wall
    box(9, 10, -FLOOR_DEPTH, WALL_TOP), // right wall
  ],
  cracked: [box(1, 3.4, -0.4, 0)],
  spawns: [
    { x: -3, y: 0.5 },
    { x: -2, y: 0.5 },
  ],
  exit: box(6, 8, -3, -1.5),
  hint: { x: 2.2, y: 0 },
};

export const tryouts: Room[] = [grab, glow, cracked, bell];

/** A chapter that anyone gets through with `towardsExit`, up to the last room. */
export const practice: Room[] = [...tryouts, greyRoom];
