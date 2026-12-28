import { box, type Room } from '../room';
import { rubble } from './shapes';

const DEEP = -13;
const CEILING = 10.4;

/** Steps that are there only in Wren's light. So is the last door: she has to stand back from it. */
export const ghostStairs: Room = {
  name: 'Ghost Stairs',
  boxes: [
    box(-7, -6, DEEP, CEILING), // left wall
    box(-6, 0, DEEP, 0), // floor
    box(0, 2.6, DEEP, 3.75), // first landing: higher than any climb without a light
    box(6, 6.4, 2.95, CEILING), // hanging wall
    ...rubble(6.9, -1.55, 1, 7, DEEP), // beyond the pit
    box(8.3, 16, DEEP, 1.95), // second landing
    box(6.4, 10.2, 5, 5.4), // top landing
    box(16, 17, DEEP, CEILING), // right wall
  ],
  ghosts: [
    box(-3.6, -2, 1.05, 1.25), // stairs, with just enough room to walk below them
    box(-1.7, -0.4, 2.2, 2.5),
    box(3.4, 5, 2.55, 3.75), // over the pit, and thick enough to stay in the light of who hangs from it
    box(13.4, 14.8, 3, 3.2), // stairs
    box(11.1, 12.4, 4.1, 4.3),
    box(9.6, 9.9, 6.2, CEILING), // door
  ],
  cracked: [],
  spawns: [
    { x: -4, y: 0.5 },
    { x: -5, y: 0.5 },
  ],
  exit: box(7, 9, 5.4, 6.9),
  fallY: -7,
  bubbles: [
    { who: 1, words: 'ghostsStart', when: 'start' },
    { who: 1, words: 'ghostsLanding', when: { inside: box(0, 2.6, 3.75, 5.5) } },
    { who: 0, words: 'ghostsDoor', when: { inside: box(10, 12.4, 4.3, 7) } },
  ],
  hint: { x: -2.8, y: 1.2 },
};
