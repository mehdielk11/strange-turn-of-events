import { box, FLOOR_DEPTH, type Room } from '../room';

// TRY-OUT ROOMS, not rooms of the story: one for each part, to feel out how it plays. They go when the real ones come.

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

/** Up the stairs, over the clapper with a jump, and swing. The way out is open all the time. */
const bell: Room = {
  ...plain,
  name: 'Try-out 4: the bell',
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
  hint: { x: 0, y: 4.3 },
};

export const tryouts: Room[] = [grab, glow, cracked, bell];
