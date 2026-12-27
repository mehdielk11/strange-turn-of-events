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

/** To the centimetre, so that steps meet exactly. */
const round = (n: number): number => Math.floor(n * 100 + 0.5) / 100;
