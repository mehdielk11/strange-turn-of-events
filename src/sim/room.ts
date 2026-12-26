import type { Vec } from './math';

/** Centre and half sizes. */
export type Box = { x: number; y: number; hw: number; hh: number };
export type Room = { boxes: Box[]; spawns: [Vec, Vec]; flag: Box; fallY: number };

const FLOOR_DEPTH = 10;
const THIN = 0.4;

function box(x0: number, x1: number, bottom: number, top: number): Box {
  return { x: (x0 + x1) / 2, y: (bottom + top) / 2, hw: (x1 - x0) / 2, hh: (top - bottom) / 2 };
}

export const greyRoom: Room = {
  boxes: [
    box(-12, -3, -FLOOR_DEPTH, 0), // left floor
    box(-7, -6, 0, 1.3), // step up
    box(-4, -3, 2.6 - THIN, 2.6), // floating step
    box(-1, 0, 4 - THIN, 4), // hanging platform
    box(0, 0.4, 3.6, 9), // wall: no simply jumping down to the right
    box(2.5, 14, -FLOOR_DEPTH, 0), // right floor
    box(4, 5, 0, 1.2), // step
    box(5, 7, 0, 2.5), // hoist ledge
    box(7.8, 8.6, 3.6 - THIN, 3.6), // beam
    box(9.3, 12, 0, 1.6), // exit ledge
  ],
  spawns: [
    { x: -10, y: 0.5 },
    { x: -9, y: 0.5 },
  ],
  flag: box(11, 11.5, 1.6, 3.1),
  fallY: -8,
};

/** One long floor with its top at y = 0, for tests. */
export const flatRoom: Room = {
  boxes: [box(-500, 500, -FLOOR_DEPTH, 0)],
  spawns: [
    { x: -1, y: 0.5 },
    { x: 1, y: 0.5 },
  ],
  flag: box(400, 401, 0, 1.5),
  fallY: -8,
};
