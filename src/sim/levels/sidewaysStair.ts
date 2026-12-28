import { box, type Room } from '../room';
import { rubble } from './shapes';

const DEEP = -14;
/** The other side of the stairwell: what were steps hang down from it. */
const CEILING = 7;

/**
 * The stairwell after the fall, lying on its side. The steps are a row of teeth, below and above, and the windows are pits.
 * In a broad one the chandelier has come down: a bridge, as long as Wren lights its candles. At the last window the other
 * side is there only in her light, so this time it is she who swings.
 */
export const sidewaysStair: Room = {
  name: 'The Sideways Stair',
  boxes: [
    box(-10, -9, DEEP, CEILING), // left wall
    box(-9, -3.5, DEEP, 0), // the wall that is a floor now
    box(-3.5, -1.5, -0.5, 0), // the same, with room to swing under it
    // Steps on their side.
    box(-9, -7.6, 5.8, CEILING),
    box(-6.2, -4.8, 5, CEILING),
    box(-3.4, -2, 4.2, CEILING),
    box(-1.3, 0, 0.7, 1.2), // block at the first window
    box(1, 1.4, 0.4, CEILING), // hanging step
    ...rubble(2, -4, 1, 9, DEEP),
    box(3.8, 5.9, DEEP, 0.5), // between the windows
    box(4.6, 5.8, 4.4, CEILING),
    box(5.9, 6.5, DEEP, -0.4), // the broad window, which has a floor, and steps back up
    box(6.5, 9.4, DEEP, -1.3),
    box(9.4, 11.2, DEEP, 0.5), // chandelier
    box(11.2, 11.9, DEEP, -0.4), // and a piece of it, to get up again
    box(11.9, 15.4, DEEP, -1.3),
    box(7.4, 8.6, 4.9, CEILING),
    box(12.2, 13.4, 4.9, CEILING),
    box(15.4, 17, DEEP, 0.5), // after it
    box(17, 19.2, 0, 0.5), // the same, with room to swing under it
    box(19.2, 20.5, 1.2, 1.7), // block at the last window
    box(21.5, 21.9, 0.9, CEILING), // hanging step
    // Stairs to the way out: so far off that nobody swings right onto them, not even from who holds on to the hanging step.
    box(26.8, 28.2, DEEP, 1),
    box(28.2, 29.6, DEEP, 2.1),
    box(29.6, 33.2, DEEP, 3.2),
    box(33.2, 34.2, DEEP, CEILING), // right wall
  ],
  ghosts: [
    box(6.6, 8.7, 0.2, 0.5), // candles on both sides of the chandelier
    box(11.9, 14.7, 0.2, 0.5),
    // The slope beyond the last window.
    ...rubble(22.5, -3.5, 1, 9, -5),
    box(24.3, 26.8, 0, 0.5),
  ],
  cracked: [],
  spawns: [
    { x: -6.4, y: 0.5 },
    { x: -5.4, y: 0.5 },
  ],
  exit: box(30.8, 32.8, 3.2, 4.7),
  fallY: -10,
  bubbles: [
    { who: 1, words: 'sidewaysStart', when: 'start' },
    { who: 0, words: 'sidewaysWindow', when: { inside: box(3.8, 5.9, 0.5, 2.5) } },
    { who: 1, words: 'sidewaysChandelier', when: { inside: box(9.4, 11.2, 0.5, 2.5) } },
    { who: 1, words: 'sidewaysEnd', when: { inside: box(28.2, 30.8, 2.1, 5) } },
  ],
  hint: { x: 10.3, y: 0.5 },
  hints: [{ inside: box(15.4, 20.8, 0.5, 4), at: { x: 19.9, y: 1.7 } }],
};
