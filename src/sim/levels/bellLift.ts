import { box, type Room } from '../room';

const DEEP = -12;
const CEILING = 9.5;

/**
 * A lift for bells that goes by weight, twice. The chain hangs over a wall that nobody gets over, with one of them in the
 * cell on either side. Bodkin breaks the floor of his and sinks: up goes Wren, climbs onto the wall, holds fast, and he comes
 * up the chain.
 *
 * For the second they drop through a floor, one on each side of the next wall if they stand well. From the top of that the
 * way on is there only in Wren's light. Who ends up in a cell together breaks its floor as well, and both begin again above.
 */
export const bellLift: Room = {
  name: 'The Bell Lift',
  boxes: [
    box(-4.2, -3.2, DEEP, CEILING), // left wall
    // To stand on, on either side of the wall: so far down that he does when she is up at the edge. Hanging there, he would
    // pull her back.
    box(-1, -0.3, DEEP, -2.05),
    box(0.3, 1, DEEP, -2.05),
    box(-0.3, 0.3, DEEP, 2.5), // first wall
    box(2.2, 4.8, DEEP, 2.3), // up from there
    box(4.8, 6.2, DEEP, 3.6),
    box(6.2, 6.9, DEEP, 4.8),
    box(6.9, 7.8, 4.4, 4.8),
    box(7.9, 8.6, DEEP, -1.75), // the same again
    box(8.6, 9.2, DEEP, 2.8), // second wall
    box(9.2, 9.9, DEEP, -1.75),
    // Roof over it: high enough for a jump from the wall, too low over the floor above for anyone to pass.
    box(10, 18, 5.4, CEILING),
    box(14.1, 17, DEEP, 2.6), // to the way out
    box(17, 18, DEEP, 5.4), // right wall
  ],
  cracked: [
    box(-3.2, -0.3, -0.4, 0), // his cell
    box(0.3, 2.2, -0.4, 0), // hers
    box(7.8, 10, 4.4, 4.8), // over the second wall
    box(6.9, 8.6, -0.1, 0.3), // left of it
    box(9.2, 14.1, -0.1, 0.3), // right of it
  ],
  ghosts: [box(11.4, 12.9, 2.3, 2.6)],
  // The cells, down to the deep. The later ones with the top of the wall between them: the floor over it would be whole again,
  // and too low to jump from there.
  noReturn: [box(-3.2, -0.3, -5, 2), box(0.3, 2.2, -5, 2), box(6.9, 14.1, -5, 4)],
  chainOver: { x: 0, y: 7 },
  spawns: [
    { x: 0.65, y: 0.5 },
    { x: -0.65, y: 0.5 },
  ],
  exit: box(14.7, 16.7, 2.6, 4.1),
  fallY: -4.5,
  bubbles: [
    { who: 0, words: 'liftOver', when: 'start' },
    { who: 1, words: 'liftDown', when: { inside: box(-3.2, -0.3, -4, -0.6) } },
    // She hangs below the edge, where only a hop is missing.
    { who: 0, words: 'liftEdge', when: { inside: box(0.3, 1.4, 1.9, 2.6) } },
    // He still stands on his ledge, with the chain too loose to climb.
    { who: 0, words: 'liftClimb', when: { inside: box(-0.6, 0.6, 2.5, 3.6) } },
    { who: 0, words: 'liftLight', when: { inside: box(6.9, 14.1, 0.3, 1.5) } },
    // On her side, and too far from the wall to be a weight for her.
    { who: 1, words: 'liftWrongSide', when: { inside: box(10.6, 14.1, 0.3, 1.5) } },
    { who: 1, words: 'liftUp', when: { inside: box(14.1, 17, 2.6, 4.2) } },
  ],
  hint: { x: -1.2, y: 0 },
  hints: [{ inside: box(6.9, 14.1, -2, 4.4), at: { x: 12.1, y: 2.6 } }],
};
