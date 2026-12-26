import type { Buttons } from '../../src/sim/buttons';
import type { Box } from '../../src/sim/room';

/** A box given by its left edge, right edge, bottom and top. */
export function block(x0: number, x1: number, y0: number, y1: number): Box {
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, hw: (x1 - x0) / 2, hh: (y1 - y0) / 2 };
}

/** Seeded generator, so every run of the tests presses the same buttons. */
export function randomButtons(seed: number): () => [Buttons, Buttons] {
  let s = seed >>> 0;
  const next = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s >>> 16;
  };
  const held: [Buttons, Buttons] = [0, 0];
  return () => {
    for (const i of [0, 1] as const) {
      if (next() % 10 === 0) held[i] = next() & 127;
    }
    return [held[0], held[1]];
  };
}
