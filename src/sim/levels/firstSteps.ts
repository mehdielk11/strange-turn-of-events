import { box, type Room } from '../room';
import { rubble } from './shapes';

const DEEP = -14;
const CEILING = 7;

/**
 * A stair with two pieces missing. At each gap a block shows where to stand: from all of it the chain is long enough. Walls
 * hang down into the gaps, so nobody jumps over: one braces, the other swings.
 */
export const firstSteps: Room = {
  name: 'First Steps',
  boxes: [
    box(-7.5, -6.5, DEEP, CEILING), // left wall
    box(-6.5, -3.5, DEEP, 0), // floor
    box(-3.5, -1.5, -0.5, 0), // the same, with room to swing under it
    // Both jump up on it. A partner who does nothing stays below, and there the chain is too short.
    box(-1.5, 0, 0.7, 1.2), // first block
    box(1, 1.4, 0.4, CEILING), // first hanging wall
    ...rubble(2, -4, 1, 9, DEEP),
    box(3.8, 3.9, DEEP, 0.5), // island in the middle
    box(3.9, 5.4, 0, 0.5),
    box(5.4, 6.9, 1.2, 1.7), // second block
    box(7.9, 8.3, 0.9, CEILING), // second hanging wall
    ...rubble(8.9, -3.5, 1, 9, DEEP),
    box(10.7, 11.9, DEEP, 1), // stairs to the way out
    box(11.9, 13.1, DEEP, 2.1),
    box(13.1, 16.6, DEEP, 3.2),
    box(16.6, 17.6, DEEP, CEILING), // right wall
  ],
  spawns: [
    { x: -5, y: 0.5 },
    { x: -4, y: 0.5 },
  ],
  exit: box(14.3, 16.3, 3.2, 4.7),
  fallY: -10,
  ghosts: [],
  cracked: [],
  bubbles: [
    { who: 1, words: 'stepsStart', when: 'start' },
    { who: 1, words: 'stepsBlock', when: { inside: box(-1.5, 0, 1.2, 3) } },
    { who: 0, words: 'stepsIsland', when: { inside: box(3.8, 5.4, 0.5, 2.5) } },
    { who: 0, words: 'stepsEnd', when: { inside: box(11.9, 14, 2.1, 5) } },
  ],
  hint: { x: -0.7, y: 1.2 },
};
