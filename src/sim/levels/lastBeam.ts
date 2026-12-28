import { box, type Room } from '../room';
import { overBeam, rubble } from './shapes';

const DEEP = -21;
/** Top of the walls that hang down. */
const ROOF = 5;

/** The first beam and its floor, and the way on below it. */
const Y1 = -1.25;
const WAY_ON = Y1 - 1;
const first = overBeam(0, Y1, 2.7, DEEP, ROOF);

/** The second beam, and its floor. */
const X = 10.7;
const Y = -3.6;
const second = overBeam(X, Y, 2.7, DEEP, ROOF);
/** Where the tower ends, and its last floor. */
const MOUTH = 23;
const END = Y - 1;

/** The top of the fallen tower, and the way out of it. */
export const lastBeam: Room = {
  name: 'The Last Beam',
  boxes: [
    box(-8.6, -7.6, DEEP, ROOF), // left wall
    box(-7.6, -2.3, DEEP, Y1), // floor
    ...first.boxes,
    box(1.4, 2.8, DEEP, WAY_ON), // the way on ends at a wall
    box(4.4, 5, -3.15, ROOF), // the wall
    box(2.8, 3.5, DEEP, -3.5), // step below the hole, so that one can come back
    box(3.5, 5.6, DEEP, -4.75), // the way under the wall
    box(5.6, X - 2.3, DEEP, Y), // second floor
    ...second.boxes,
    box(X + 1.4, X + 2.4, DEEP, END), // a ledge to stand on, before the ghost
    // The pit under the ghost, with steps back up to the ledge. So broad that nobody jumps from them to the other side and holds on.
    box(X + 2.4, X + 2.9, DEEP, END - 1.2),
    box(X + 2.9, X + 3.4, DEEP, END - 2.4),
    box(X + 3.4, X + 7.2, DEEP, END - 3.6),
    box(X + 2.2, X + 7, Y + 0.6, ROOF), // the same wall, over all of the ghost
    box(X + 7.2, MOUTH - 3.5, DEEP, END), // last floor
    box(MOUTH - 3.5, MOUTH - 1.5, END - 0.5, END), // the same, with room to swing under it
    box(MOUTH - 1.5, MOUTH, END + 0.7, END + 1.2), // the last block
    box(MOUTH + 1, MOUTH + 1.4, END + 0.4, ROOF), // the edge of the tower
    ...rubble(MOUTH + 2, END - 4, 1, 9, DEEP), // the hill outside
    box(MOUTH + 3.8, MOUTH + 5.4, DEEP, END + 0.5),
    box(MOUTH + 5.4, MOUTH + 7, DEEP, END + 1.5),
    box(MOUTH + 7, MOUTH + 11, DEEP, END + 2.5),
    box(MOUTH + 11, MOUTH + 12, DEEP, END + 6),
  ],
  cracked: [first.floor, box(2.8, 4.4, WAY_ON - 0.4, WAY_ON), second.floor],
  ghosts: [box(X + 2.4, X + 7.2, END - 0.4, END)],
  // Below each floor, and beyond it: the floor would be whole again, and only Bodkin can break it.
  noReturn: [box(-2.3, 1.6, DEEP, Y1 + 0.2), box(1.6, 4.4, WAY_ON, Y1 + 0.2), box(X - 2.3, X + 1.6, DEEP, Y + 0.2), box(X + 1.6, X + 7.2, DEEP, Y + 0.2)],
  spawns: [
    { x: -4.6, y: Y1 + 0.5 },
    { x: -5.6, y: Y1 + 0.5 },
  ],
  exit: box(MOUTH + 8, MOUTH + 10.6, END + 2.5, END + 4),
  fallY: -16,
  bubbles: [
    { who: 0, words: 'beamStart', when: 'start' },
    { who: 1, words: 'beamLedge', when: { inside: box(1.8, 4.4, WAY_ON, 0) } },
    { who: 0, words: 'beamSecond', when: { inside: box(X, X + 0.6, Y + 0.7, Y + 2.7) } },
    { who: 0, words: 'beamOutside', when: { inside: box(MOUTH + 7, MOUTH + 11, END + 2.5, END + 5) } },
  ],
  hint: { x: 0.3, y: Y1 + 0.7 },
  hints: [
    { inside: box(2.8, X + 1.4, -4.75, Y + 3), at: { x: X + 0.3, y: Y + 0.7 } },
    { inside: box(X + 7.2, MOUTH, END, END + 3), at: { x: MOUTH - 0.8, y: END + 1.2 } },
  ],
};
