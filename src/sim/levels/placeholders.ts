import { box, FLOOR_DEPTH, type Room } from '../room';

// PLACEHOLDERS, not rooms of the story: small and plain, only for trying out how one room follows another. They go when
// the real ones come.

const WALL_TOP = 6;
const plain = { fallY: -8, ghosts: [], cracked: [], bubbles: [] };

const step: Room = {
  ...plain,
  name: 'Placeholder 1: a step',
  boxes: [
    box(-6, 6, -FLOOR_DEPTH, 0), // floor
    box(-7, -6, -FLOOR_DEPTH, WALL_TOP), // left wall
    box(6, 7, -FLOOR_DEPTH, WALL_TOP), // right wall
    box(-0.5, 1, 0, 1), // step
  ],
  spawns: [
    { x: -4.5, y: 0.5 },
    { x: -3.5, y: 0.5 },
  ],
  exit: box(3.5, 5.5, 0, 1.5),
  hint: { x: 4.5, y: 0.5 },
};

/** From right to left. */
const gap: Room = {
  ...plain,
  name: 'Placeholder 2: a gap',
  boxes: [
    box(1, 6, -FLOOR_DEPTH, 0), // right floor
    box(-6, -1, -FLOOR_DEPTH, 0), // left floor
    box(-7, -6, -FLOOR_DEPTH, WALL_TOP), // left wall
    box(6, 7, -FLOOR_DEPTH, WALL_TOP), // right wall
  ],
  spawns: [
    { x: 3.5, y: 0.5 },
    { x: 4.5, y: 0.5 },
  ],
  exit: box(-5.5, -3.5, 0, 1.5),
  hint: { x: -4.5, y: 0.5 },
};

const stairs: Room = {
  ...plain,
  name: 'Placeholder 3: stairs',
  boxes: [
    box(-6, 7, -FLOOR_DEPTH, 0), // floor
    box(-7, -6, -FLOOR_DEPTH, WALL_TOP), // left wall
    box(-1.5, 0.5, 0, 1.2), // first stair
    box(0.5, 7, 0, 2.4), // second stair
    box(7, 8, -FLOOR_DEPTH, WALL_TOP), // right wall
  ],
  spawns: [
    { x: -4.5, y: 0.5 },
    { x: -3.5, y: 0.5 },
  ],
  exit: box(4.5, 6.5, 2.4, 3.9),
  hint: { x: 5.5, y: 2.9 },
};

export const placeholders: Room[] = [step, gap, stairs];
