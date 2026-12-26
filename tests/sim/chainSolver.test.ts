import { describe, expect, test } from 'vitest';
import { gripRatio, pullHeroes, solveChain, type End, type Hanger } from '../../src/sim/chainSolver';
import { CHAIN_CORRECTION, CHAIN_FRICTION, DT, GRAVITY, HOIST_MAX_SPEED } from '../../src/sim/tuning';

const PI = Math.PI;
const FULL_TURN = 2 * PI;

const end = (out: number, invMass = 1): End => ({ out, invMass });
const HEAVY = 0.25;
const ANCHOR = 0;

/** How fast the correction shortens a chain that is `over` too long. */
const pullIn = (over: number) => (over * CHAIN_CORRECTION) / DT;

describe('solveChain', () => {
  test('slack chain changes nothing', () => {
    expect(solveChain(end(3), end(2), -1, 0)).toEqual({ a: 3, b: 2 });
    expect(solveChain(end(3), end(2), -1, PI)).toEqual({ a: 3, b: 2 });
  });

  test('straight chain: two pulling ends share momentum', () => {
    expect(solveChain(end(2), end(0), 0, 0)).toEqual({ a: 1, b: -1 });
    // The heavier end keeps more of its speed.
    const r = solveChain(end(5, HEAVY), end(0), 0, 0);
    expect(r.a).toBeCloseTo(4);
    expect(r.b).toBeCloseTo(-4);
  });

  test('over a beam, equal weights hold still', () => {
    const r = solveChain(end(0.4), end(0.4), 0, PI);
    expect(r.a).toBeCloseTo(0);
    expect(r.b).toBeCloseTo(0);
  });

  test('over a beam, 4x weight sinks and lifts the other', () => {
    const r = solveChain(end(0.4, HEAVY), end(0.4), 0, PI);
    expect(r.a).toBeGreaterThan(0);
    expect(r.b).toBeCloseTo(-r.a);
  });

  test('slipping is the same whichever end is heavier', () => {
    const aHeavy = solveChain(end(0.4, HEAVY), end(0.1), 0, PI);
    const bHeavy = solveChain(end(0.1), end(0.4, HEAVY), 0, PI);
    expect(aHeavy.a).toBeGreaterThan(0);
    expect(bHeavy).toEqual({ a: aHeavy.b, b: aHeavy.a });
  });

  test('after letting go of Heavy the hoist slows to a stop', () => {
    const fall = GRAVITY * DT;
    let speed = 2;
    let travelled = 0;
    for (let step = 0; step < 60 && speed > 1e-9; step++) {
      const r = solveChain(end(speed + fall), end(-speed + fall), 0, PI);
      expect(r.b).toBeCloseTo(-r.a);
      expect(r.a).toBeLessThan(speed);
      speed = r.a;
      travelled += speed * DT;
    }
    expect(speed).toBeCloseTo(0);
    expect(travelled).toBeLessThan(0.4);
  });

  test('hoist speed never exceeds 2.5', () => {
    for (const [a, b] of [[end(20, HEAVY), end(1)], [end(1), end(20, HEAVY)]]) {
      const r = solveChain(a, b, 0, PI);
      expect(Math.abs(r.a - r.b) / 2).toBeCloseTo(HOIST_MAX_SPEED);
      expect(r.a + r.b).toBeCloseTo(0);
    }
  });

  test('the hoist limit keeps what the ends do together', () => {
    // Closing on each other while sliding fast round the bend: only the sliding is limited.
    expect(solveChain(end(5), end(-7), 0.1, PI)).toEqual({ a: -1 + HOIST_MAX_SPEED, b: -1 - HOIST_MAX_SPEED });
  });

  test('a straight chain has no speed limit', () => {
    expect(solveChain(end(10), end(-8), 0, 0)).toEqual({ a: 9, b: -9 });
    expect(solveChain(end(10), end(-8), 0, 1e-9)).toEqual({ a: 9, b: -9 });
  });

  test('a barely bent chain behaves like a straight one', () => {
    const straight = solveChain(end(2), end(0), 0, 0);
    const bent = solveChain(end(2), end(0), 0, 0.01);
    expect(bent.a).toBeCloseTo(straight.a, 2);
    expect(bent.b).toBeCloseTo(straight.b, 2);
  });

  test('an end with invMass 0 does not move', () => {
    expect(solveChain(end(0, ANCHOR), end(3), 0.1, 0)).toEqual({ a: 0, b: -pullIn(0.1) });
    expect(solveChain(end(3), end(0, ANCHOR), 0.1, 0)).toEqual({ a: -pullIn(0.1), b: 0 });
  });

  test('an anchored bent chain holds any load without a speed limit', () => {
    expect(solveChain(end(0, ANCHOR), end(30, HEAVY), 0, PI)).toEqual({ a: 0, b: 0 });
    expect(solveChain(end(30, HEAVY), end(0, ANCHOR), 0, PI)).toEqual({ a: 0, b: 0 });
    // Moving inward round the bend is free.
    expect(solveChain(end(0, ANCHOR), end(-8), 0.2, PI)).toEqual({ a: 0, b: -8 });
  });

  test('two ends with invMass 0 are left alone', () => {
    expect(solveChain(end(1, ANCHOR), end(2, ANCHOR), 0.5, PI)).toEqual({ a: 1, b: 2 });
  });

  test('over-long chain is pulled back in, never pushed out', () => {
    for (const turn of [0, PI]) {
      const still = solveChain(end(0), end(0), 0.1, turn);
      expect(still.a).toBeCloseTo(-pullIn(0.1) / 2);
      expect(still.b).toBeCloseTo(-pullIn(0.1) / 2);
      // Already closing faster than the correction asks: left alone, and the end moving out is not sped up.
      expect(solveChain(end(1), end(-3), 0.1, turn)).toEqual({ a: 1, b: -3 });
    }
  });

  test('pulling in an over-long chain does not build up speed', () => {
    for (const turn of [0, PI]) {
      let a = 0;
      let b = 0;
      let over = 0.1;
      const target = pullIn(over);
      for (let step = 0; step < 10 && over > 1e-9; step++) {
        ({ a, b } = solveChain(end(a), end(b), over, turn));
        expect(-(a + b)).toBeLessThanOrEqual(target + 1e-9);
        const next = over + (a + b) * DT;
        expect(next).toBeLessThan(over);
        over = next;
      }
      expect(over).toBeCloseTo(0);
    }
  });

  test('all-zero input gives finite numbers', () => {
    expect(solveChain(end(0, 0), end(0, 0), 0, 0)).toEqual({ a: 0, b: 0 });
    expect(solveChain(end(0), end(0), 0, 0)).toEqual({ a: 0, b: 0 });
  });
});

describe('gripRatio', () => {
  test('is 1 on a straight chain and about 1.874 over a beam', () => {
    expect(gripRatio(0)).toBe(1);
    expect(gripRatio(PI)).toBeCloseTo(1.874, 3);
  });

  test('stays within 0.1% of e^(friction * turn) up to a full turn', () => {
    for (let i = 0; i <= 1000; i++) {
      const turn = (FULL_TURN * i) / 1000;
      expect(Math.abs(gripRatio(turn) / Math.exp(CHAIN_FRICTION * turn) - 1)).toBeLessThan(0.001);
    }
  });

  test('stays finite and never drops beyond a full turn', () => {
    for (const turn of [FULL_TURN + 0.1, 4 * PI, 100, 1e300]) {
      expect(Number.isFinite(gripRatio(turn))).toBe(true);
      expect(gripRatio(turn)).toBeGreaterThanOrEqual(gripRatio(FULL_TURN));
    }
  });
});

describe('pullHeroes', () => {
  /** A hero at `x` on a level chain, moving at `vx`; `towards` is where the other one is. */
  const level = (x: number, towards: number, vx: number, contacts: Hanger['contacts'] = []): Hanger => ({
    at: { x, y: 0 },
    toward: { x: towards, y: 0 },
    vel: { x: vx, y: 0 },
    invMass: 1,
    contacts,
  });

  test('in the open, shares the pull like solveChain', () => {
    const [a, b] = [level(0, 5, -2), level(5, 0, 0)];
    pullHeroes(a, b, 0, 0);
    expect(a.vel.x).toBeCloseTo(-1);
    expect(b.vel.x).toBeCloseTo(-1);
  });

  test('a hero pulled against a wall does not move, so the other one takes all of the pull', () => {
    const wall = { normal: { x: -1, y: 0 }, limit: 0 };
    const [a, b] = [level(0, 5, 0, [wall]), level(5, 0, 10)];
    pullHeroes(a, b, 0, 0);
    expect(a.vel.x).toBeCloseTo(0);
    expect(b.vel.x).toBeCloseTo(0);
  });

  test('a hero pulled into a floor slides along it, and no further than the nearest point to the bend', () => {
    const floor = { normal: { x: 0, y: 1 }, limit: 0 };
    const a: Hanger = { ...level(0, 0, 0, [floor]), toward: { x: 0.1, y: -0.5 } };
    const b: Hanger = { ...level(0, 0, 0), at: { x: 0.1, y: -5 }, toward: { x: 0.1, y: -0.5 }, vel: { x: 0, y: -40 } };
    pullHeroes(a, b, 0, 0);
    expect(a.vel.y).toBeCloseTo(0);
    expect(a.vel.x * DT).toBeCloseTo(0.1);
    // What the hero gives by sliding is all the other one can fall.
    expect(-b.vel.y * DT).toBeCloseTo(Math.hypot(0.1, 0.5) - 0.5);
  });

  test('a slack chain runs out to its full length before it pulls', () => {
    const [a, b] = [level(0, 4.9, 0), level(4.9, 0, 10)];
    pullHeroes(a, b, -0.1, 0);
    expect((b.vel.x - a.vel.x) * DT).toBeCloseTo(0.1);
  });
});
