import { box, type Room } from '../room';
import { rubble } from './shapes';

const DEEP = -17;
const CEILING = 4.4;

/** Floors over nothing. Bodkin breaks them, Wren holds him from a block beside them, and he swings to the side. */
export const rottenFloors: Room = {
  name: 'Rotten Floors',
  boxes: [
    box(-7, -6, DEEP, CEILING), // left wall
    box(-6, -1.6, DEEP, 0), // floor
    box(-1.6, 1, DEEP, -4), // cellar
    box(1, 2.4, -4.5, -4), // the same, with room to swing under it
    box(2.4, 4, -3.3, -2.8), // block beside the second floor
    box(0.8, 6.4, -0.6, CEILING), // roof of the cellar
    box(6, 6.4, -3.3, -0.6), // its end
    ...rubble(6, -8, 1, 9, DEEP),
    box(7.8, 8.8, DEEP, -3.5), // up again
    box(8.8, 12.3, -2.7, -2.3), // upper floor
    box(12.3, 13.6, -2.7, -1.1), // block beside the shaft
    box(15.6, 18, -2.7, CEILING), // other side of the shaft
    ...rubble(12.3, -5.6, -1, 3, DEEP), // back under the upper floor
    box(8.8, 11.7, DEEP, -4.1), // to the way out
    box(18, 19, DEEP, CEILING), // right wall
  ],
  cracked: [
    box(-1.6, 0.8, -0.4, 0), // over the cellar
    box(4, 6, -3.2, -2.8), // over a pit
    box(13.6, 15.6, -1.5, -1.1), // two in the shaft, over another
    box(13.6, 15.6, -2.7, -2.3),
  ],
  spawns: [
    { x: -4.2, y: 0.5 },
    { x: -3.2, y: 0.5 },
  ],
  exit: box(9.1, 10.9, -4.1, -2.7),
  fallY: -13.5,
  ghosts: [],
  bubbles: [
    { who: 1, words: 'floorsStart', when: 'start' },
    { who: 0, words: 'floorsCellar', when: { inside: box(-1.6, 2.4, -4, -2) } },
    { who: 1, words: 'floorsBlock', when: { inside: box(2.4, 4, -2.8, -1) } },
    { who: 0, words: 'floorsShaft', when: { inside: box(12.3, 13.6, -1.1, 1) } },
  ],
  hint: { x: 3.2, y: -2.8 },
};
