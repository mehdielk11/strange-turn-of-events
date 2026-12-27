import { box, FLOOR_DEPTH, type Room } from '../room';

/** The entrance hall. Wren goes to her cauldron, Bodkin comes down from the gallery, and the chain snaps on. */
export const snap: Room = {
  name: 'The Snap',
  boxes: [
    box(-8, 3.4, -FLOOR_DEPTH, 0), // floor
    box(-9, -8, -FLOOR_DEPTH, 8), // left wall
    box(-8, -4.1, 2.2, 2.6), // gallery
    box(-0.6, 0.6, 0, 0.7), // cauldron
    box(3.4, 5.2, -FLOOR_DEPTH, 0.9), // stair
    box(5.2, 8.6, -FLOOR_DEPTH, 1.8), // landing
    box(8.6, 9.6, -FLOOR_DEPTH, 8), // right wall
  ],
  spawns: [
    { x: -5.2, y: 0.5 },
    { x: -6.3, y: 3.1 },
  ],
  chainFrom: box(-2.2, 8.6, 0, 6),
  exit: box(6.2, 8.2, 1.8, 3.3),
  fallY: -8,
  ghosts: [],
  cracked: [],
  bubbles: [
    { who: 0, words: 'snapStart', when: 'start' },
    { who: 1, words: 'snapGallery', when: { inside: box(-5, -3.6, 2.6, 4.6) } },
    { who: 0, words: 'snapChained', when: { inside: box(3.4, 5.2, 0.9, 3) } },
    { who: 1, words: 'snapStairs', when: { inside: box(5.2, 8.6, 1.8, 4) } },
  ],
  hint: { x: 0, y: 0.9 },
};
