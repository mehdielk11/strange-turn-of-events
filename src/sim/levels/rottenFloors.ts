import { box, type Room } from '../room';

const DEEP = -18;
const CEILING = 4.4;

/** Floors over nothing. Bodkin breaks them, Wren holds him, and he swings to the stairs at the side. */
export const rottenFloors: Room = {
  name: 'Rotten Floors',
  boxes: [
    box(-7, -6, DEEP, CEILING), // left wall
    box(-6, -1.6, DEEP, 0), // floor
    box(-1.6, 1.6, DEEP, -2.8), // cellar
    box(0.8, 9.2, -0.6, CEILING), // wall over the cellar
    box(1.6, 3.2, -3.2, -2.8), // edge on this side
    box(5.6, 8.2, -3.2, -2.8), // edge on the other side
    box(8.2, 9.2, -3.2, -0.6), // end of the cellar
    box(8, 8.7, DEEP, -7), // stairs under it
    box(8.7, 9.4, DEEP, -5.8),
    box(9.4, 10.4, DEEP, -4.6),
    box(10.4, 16.2, -4, -3.6), // upper floor
    box(10.4, 12.4, DEEP, -5.4), // the way out below it, and the stairs to it
    box(12.4, 13.1, DEEP, -6.6),
    box(13.1, 13.8, DEEP, -7.8),
    box(20, 21, DEEP, CEILING), // right wall
  ],
  cracked: [
    box(-1.6, 0.8, -0.4, 0), //
    box(3.2, 5.6, -3.2, -2.8),
    box(16.2, 20, -4, -3.6),
    box(16.2, 20, -5.2, -4.8),
  ],
  spawns: [
    { x: -4.2, y: 0.5 },
    { x: -3.2, y: 0.5 },
  ],
  exit: box(10.6, 12.2, -5.4, -4.1),
  fallY: -13.5,
  ghosts: [],
  bubbles: [],
  hint: { x: 4.4, y: -2.8 },
};
