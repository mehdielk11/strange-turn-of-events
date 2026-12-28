import { box, type Box, type Room } from '../room';

/** How high the way out is, in metres. */
export const TOP = 40;
/** The tower inside, from the middle to a wall. */
const HALF = 8;
/** Thin, so that heads have room below. */
const THICK = 0.25;

/** A ledge from `x0` to `x1` with its top at `y`. On the left side, `way` -1, everything is mirrored. */
const ledge = (way: -1 | 1, x0: number, x1: number, y: number): Box => box(Math.min(way * x0, way * x1), Math.max(way * x0, way * x1), y - THICK, y);
/** At the wall, and further in. From one to the other is an easy jump. */
const outer = (way: -1 | 1, y: number): Box => ledge(way, 6.2, HALF, y);
const inner = (way: -1 | 1, y: number): Box => ledge(way, 3.4, 4.9, y);
/**
 * In the middle, with nothing for five metres below: from its far edge a partner swings on the whole chain. The ledges that
 * lead up to it are just out of the way of that.
 */
const slab = (way: -1 | 1, y: number): Box => ledge(way, -0.5, 1.2, y);

/**
 * One tall room to try the climb in: plain blocks and no puzzles. A fall is real: it ends where there is something below, or
 * where the partner holds on. Each part goes up on one side to a slab in the middle, and from there across to the other side,
 * where no jump goes: only who lets go of a partner in full swing gets that far.
 */
export const climb: Room = {
  name: 'The Climb',
  tall: true,
  boxes: [
    box(-HALF - 1, -HALF, -10, TOP + 7), // left wall
    box(HALF, HALF + 1, -10, TOP + 7), // right wall
    box(-HALF, HALF, -10, 0), // floor
    ...[inner(1, 1.2), outer(1, 2.5), inner(1, 3.8), outer(1, 5.1), inner(1, 6.4), slab(1, 7.4)],
    // The gaps get wider on the way up. The first ledge after each is too high to jump, or it would hang in the way of the
    // flight: hands on the edge, and hop.
    ledge(-1, 4.9, HALF, 8.6),
    ...[inner(-1, 10.5), outer(-1, 11.6), inner(-1, 12.9), outer(-1, 14.2), inner(-1, 15.5), slab(-1, 16.5)],
    ledge(1, 5.5, HALF, 17.6),
    ...[inner(1, 19.5), outer(1, 20.6), inner(1, 21.9), outer(1, 23.2), inner(1, 24.5), slab(1, 25.5)],
    ledge(-1, 5.9, HALF, 26.7),
    ...[inner(-1, 28.6), outer(-1, 30.1), inner(-1, 31.8), slab(-1, 32.8)],
    ledge(1, 6.2, HALF, 33.9),
    ...[inner(1, 35.8), outer(1, 37), inner(1, 38.1), slab(1, 39)],
    ledge(-1, 2.7, HALF, TOP),
  ],
  spawns: [
    { x: -5, y: 0.5 },
    { x: -4, y: 0.5 },
  ],
  exit: box(-7.5, -4, TOP, TOP + 1.5),
  // Nobody gets there: the floor is below everything.
  fallY: -8,
  ghosts: [],
  cracked: [],
  bubbles: [
    { who: 1, words: 'climbStart', when: 'start' },
    { who: 0, words: 'climbFling', when: { inside: box(-0.5, 1.2, 7.4, 9) } },
    { who: 1, words: 'climbAgain', when: { inside: box(-1.2, 0.5, 16.5, 18.2) } },
    { who: 1, words: 'climbTop', when: { inside: box(-0.5, 1.2, 39, 40.6) } },
  ],
  hint: { x: 4.1, y: 1.2 },
};

/** To try out how climbing feels, before there is a whole tower. */
export const testClimb = { id: 'test-climb', rooms: [climb] };
