import { type Buttons } from '../../src/sim/buttons';

/** Wren's buttons, Bodkin's buttons, and for how many steps both hold them. */
type Run = [Buttons, Buttons, number];

const expand = (runs: Run[]): [Buttons, Buttons][] =>
  runs.flatMap(([wren, bodkin, steps]) => Array.from({ length: steps }, (): [Buttons, Buttons] => [wren, bodkin]));

/**
 * From the spawns to the right floor. Bodkin braces on the platform while Wren swings, then jumps off to give her
 * chain. She lands and braces, and he climbs up to her.
 */
const crossGap: Run[] = [
  [0, 0, 1], [2, 2, 16], [2, 6, 4], [2, 4, 5], [2, 6, 3], [6, 6, 9], [6, 4, 4], [6, 6, 1], [6, 2, 1], [6, 0, 10],
  [4, 0, 1], [2, 0, 2], [0, 0, 6], [2, 2, 7], [6, 2, 4], [6, 6, 18], [4, 6, 1], [4, 5, 1], [4, 4, 2], [2, 4, 3],
  [0, 4, 1], [0, 2, 2], [2, 1, 1], [1, 0, 1], [0, 0, 4], [2, 2, 6], [6, 2, 4], [6, 6, 12], [4, 6, 7], [2, 6, 2],
  [5, 4, 1], [5, 6, 1], [5, 5, 1], [5, 2, 4], [5, 0, 6], [5, 2, 1], [5, 0, 9], [4, 0, 18], [0, 1, 7], [0, 0, 6],
  [1, 8, 32], [2, 8, 71], [1, 8, 48], [2, 8, 53], [10, 1, 33], [8, 0, 61], [8, 16, 126], [8, 2, 5],
];

/**
 * Follows on from `crossGap`, to the flag. Wren jumps over the beam. Bodkin goes Heavy and sinks, which lifts her, then
 * lets go and hops onto the step, which gives her the chain to drop onto the exit ledge. She braces; he jumps over the
 * beam too and climbs up to her.
 */
const bellLift: Run[] = [
  [2, 2, 3], [2, 0, 1], [0, 0, 4], [2, 2, 11], [6, 2, 5], [6, 6, 5], [6, 4, 3], [6, 6, 13], [2, 6, 1], [2, 4, 2],
  [0, 4, 1], [0, 6, 1], [0, 2, 1], [0, 0, 4], [6, 2, 6], [6, 6, 1], [6, 5, 2], [6, 6, 11], [5, 6, 4], [4, 6, 2],
  [0, 6, 1], [0, 4, 4], [0, 6, 1], [0, 2, 1], [0, 0, 4], [2, 8, 6], [6, 8, 15], [4, 8, 11], [2, 8, 1], [0, 8, 2],
  [4, 8, 26], [2, 34, 35], [2, 32, 50], [2, 5, 12], [8, 5, 9], [8, 0, 5], [8, 1, 2], [8, 0, 1], [8, 4, 5], [8, 5, 8],
  [8, 1, 13], [8, 0, 5], [8, 2, 6], [8, 6, 15], [8, 5, 1], [8, 4, 10], [8, 2, 1], [8, 0, 2], [8, 4, 49], [8, 16, 155],
  [8, 2, 6], [2, 2, 22], [2, 0, 2],
];

export const solutions = { crossGap: expand(crossGap), bellLift: expand(bellLift) };
