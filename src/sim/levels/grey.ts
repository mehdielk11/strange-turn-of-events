import { box, FLOOR_DEPTH, type Room } from '../room';

const THIN = 0.4;

/** The practice room. It is not part of the story. */
export const greyRoom: Room = {
  name: 'The grey room',
  boxes: [
    box(-12, -3, -FLOOR_DEPTH, 0), // left floor
    box(-7, -6, 0, 1.3), // step up
    box(-4, -3, 2.6 - THIN, 2.6), // floating step
    box(-1, 0, 4 - THIN, 4), // hanging platform
    box(0, 0.4, 3.6, 9), // wall: no simply jumping down to the right
    box(2.5, 8.2, -FLOOR_DEPTH, 0), // right floor, up to the pit under the beam's far side
    box(4.9, 6, 0, 1.3), // step
    box(6, 6.6, 0, 2.6), // hoist ledge
    box(6.6, 7, 0, 1.3), // step back up to the hoist ledge
    box(7.8, 8.2, 2.2, 3.9), // beam: too deep to jump to the exit underneath it
    box(8.95, 14, -FLOOR_DEPTH, 1.8), // exit ledge
    box(8.8, 9.2, 3.5, 9), // wall over the exit ledge: in free fall you drop past the exit, but hanging on the chain you can get in
  ],
  spawns: [
    { x: -10, y: 0.5 },
    { x: -9, y: 0.5 },
  ],
  exit: box(11, 11.5, 1.8, 3.3),
  fallY: -8,
  ghosts: [],
  cracked: [],
  bubbles: [],
  // The beam.
  hint: { x: 8, y: 4.3 },
};
