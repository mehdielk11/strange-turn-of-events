import { box, type Box } from '../room';

/** What rooms are built of again and again. */

const STEP_WIDTH = 0.2;
const STEP_HEIGHT = 0.5;

/**
 * A steep slope of broken masonry, for the far side of a gap. It begins at `x` with a step at the height `lowest`, and goes
 * up on the side `way` in `steps` narrow steps, down to `bottom` each.
 *
 * Whoever swings over on the chain comes up on it wherever the partner braces: on a long chain low, on a short one
 * further up. A single ledge takes only one length of chain. Measured with `swings.test.ts`: for that it begins 2 m out
 * from the edge that the chain bends round and 5.2 m below it.
 */
export const rubble = (x: number, lowest: number, way: 1 | -1, steps: number, bottom: number): Box[] =>
  Array.from({ length: steps }, (_, i) => {
    const near = round(x + way * i * STEP_WIDTH);
    const far = round(near + way * STEP_WIDTH);
    return box(way === 1 ? near : far, way === 1 ? far : near, bottom, round(lowest + i * STEP_HEIGHT));
  });

/**
 * A beam at `x` on one long cracked floor at the height `y`. The floor also stops up the way on, which begins 1.4 m to the right of
 * `x` under a wall that hangs down from `roof`: so nobody gets there before Bodkin has broken it. Then a hole with steps is
 * open on the left of the beam and a chimney on its right. One hangs in the chimney, the other sinks into the hole and
 * hoists the partner up to the way on, just as far as the hole is deep.
 *
 * That is not the only way: Bodkin can also break the floor from beyond the beam, and catch the edge as he falls past it.
 */
export const overBeam = (x: number, y: number, depth: number, bottom: number, roof: number): { boxes: Box[]; floor: Box } => ({
  boxes: [
    box(x - 2.3, x - 1.6, bottom, y - 0.5), // steps in the hole
    box(x - 1.6, x - 0.9, bottom, y - (depth + 0.5) / 2),
    box(x - 0.9, x, bottom, y - depth), // hole
    box(x, x + 0.6, bottom, y - 0.4), // pier
    box(x, x + 0.6, y, y + 0.3),
    box(x, x + 0.6, y + 0.3, y + 0.7), // beam
    box(x + 1.4, x + 2.2, y + 0.6, roof), // hanging wall
  ],
  floor: box(x - 2.3, x + 1.4, y - 0.4, y),
});

/** To the centimetre, so that steps meet exactly. */
const round = (n: number): number => Math.floor(n * 100 + 0.5) / 100;
