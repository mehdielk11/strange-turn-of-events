import { CHAIN_CORRECTION, CHAIN_FRICTION, CHAIN_STRAIGHT_TURN, DT, HOIST_MAX_SPEED } from './tuning';

/** One end of the chain: `out` is its speed away from its nearest bend (or partner). An invMass of 0 cannot be moved. */
export type End = { out: number; invMass: number };

const FULL_TURN = 6.283185307179586;

/**
 * How many times harder one end must pull than the other to make the chain slide round its bends:
 * e^(CHAIN_FRICTION * turn), as a Taylor polynomial so that every machine gets the same bits.
 */
export function gripRatio(turn: number): number {
  const x = CHAIN_FRICTION * Math.min(turn, FULL_TURN);
  return 1 + x * (1 + (x / 2) * (1 + (x / 3) * (1 + (x / 4) * (1 + (x / 5) * (1 + x / 6)))));
}

/**
 * New outward speeds for the two ends. `over` is the length beyond the limit (negative when slack)
 * and `turn` is the total bend angle in radians.
 */
export function solveChain(a: End, b: End, over: number, turn: number): { a: number; b: number } {
  let outA = a.out;
  let outB = b.out;
  const invMass = a.invMass + b.invMass;
  // Still slack after this step, or nothing that can be moved.
  if (over + (outA + outB) * DT <= 0 || invMass === 0) return { a: outA, b: outB };

  // Whether the chain is bent and free to slide round the bend. An anchor holds any load.
  const canSlide = turn > CHAIN_STRAIGHT_TURN && a.invMass > 0 && b.invMass > 0;

  // Tension only when the ends are drawing apart: a chain cannot push.
  if (outA + outB > 0) {
    if (canSlide) {
      const r = gripRatio(turn);
      // The impulse that would stop each end moving outward.
      const stopA = Math.max(0, outA / a.invMass);
      const stopB = Math.max(0, outB / b.invMass);
      if (stopA > r * stopB) {
        const j = (outA + outB) / (r * a.invMass + b.invMass);
        outA -= r * j * a.invMass;
        outB -= j * b.invMass;
      } else if (stopB > r * stopA) {
        const j = (outA + outB) / (a.invMass + r * b.invMass);
        outA -= j * a.invMass;
        outB -= r * j * b.invMass;
      } else {
        outA = 0;
        outB = 0;
      }
    } else {
      const j = (outA + outB) / invMass;
      outA -= j * a.invMass;
      outB -= j * b.invMass;
    }
  }

  if (canSlide) {
    // Limit how fast the chain runs round the bend, keeping what the two ends do together.
    const together = (outA + outB) / 2;
    const sliding = Math.max(-HOIST_MAX_SPEED, Math.min((outA - outB) / 2, HOIST_MAX_SPEED));
    outA = together + sliding;
    outB = together - sliding;
  }

  if (over > 0) {
    // Only top up to the closing speed the correction asks for: adding it every step would build up.
    const short = (over * CHAIN_CORRECTION) / DT + outA + outB;
    if (short > 0) {
      const j = short / invMass;
      outA -= j * a.invMass;
      outB -= j * b.invMass;
    }
  }

  return { a: outA, b: outB };
}
