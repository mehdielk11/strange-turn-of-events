import type { Vec } from './math';
import type { Contact } from './room';
import {
  CHAIN_CORRECTION,
  CHAIN_FRICTION,
  CHAIN_PASSES,
  CHAIN_STRAIGHT_TURN,
  DT,
  HOIST_MAX_SPEED,
} from './tuning';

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

/** A hero as the chain sees it. `toward` is the nearest bend, or the partner. */
export type Hanger = { at: Vec; toward: Vec; vel: Vec; invMass: number; contacts: Contact[] };

const dot = (a: Vec, b: Vec): number => a.x * b.x + a.y * b.y;

/** Changes `v` as little as possible so that it moves into none of the contacts. */
export function stopAtContacts(v: Vec, contacts: Contact[]): void {
  const pushes = contacts.map(() => 0);
  // Only a corner between two surfaces needs more than one pass.
  for (let pass = 0; pass < CHAIN_PASSES; pass++) {
    contacts.forEach(({ normal, limit }, i) => {
      const push = Math.max(0, pushes[i] + limit - dot(v, normal));
      v.x += (push - pushes[i]) * normal.x;
      v.y += (push - pushes[i]) * normal.y;
      pushes[i] = push;
    });
  }
}

/** Where a hero is heading, seen from its nearest bend: the unit vector `along`, and `out` as in `End`. */
function heading(h: Hanger): { along: Vec; out: number } {
  const x = h.at.x - h.toward.x;
  const y = h.at.y - h.toward.y;
  // Measured to where this step ends, so that a fast swing does not drift outward.
  const nextX = x + h.vel.x * DT;
  const nextY = y + h.vel.y * DT;
  const length = Math.sqrt(nextX * nextX + nextY * nextY);
  const along = length === 0 ? { x: 0, y: 0 } : { x: nextX / length, y: nextY / length };
  return { along, out: (length - Math.sqrt(x * x + y * y)) / DT };
}

/**
 * A hero while the chain is being worked out: its velocity without the chain, and the surfaces the chain pulls it into.
 * `spent` once it has come as near to the bend as it can get: a pull cannot take it past there.
 */
type Pulled = { hero: Hanger; free: Vec; blocked: Contact[]; spent: boolean };

/**
 * The hero as an end of the chain, when it starts from `base` and one unit of `out` changes its velocity by `by`.
 * Where the chain would pull the hero into a surface, the hero can only slide along it, which makes it harder to move;
 * pulled straight into it, or into a corner, it does not move at all.
 */
function endOf({ hero, free, blocked, spent }: Pulled): { end: End; base: Vec; by: Vec } {
  const { along, out } = heading(hero);
  if (spent) return { end: { out, invMass: 0 }, base: { ...hero.vel }, by: { x: 0, y: 0 } };
  for (const c of hero.contacts) {
    if (dot(along, c.normal) > 0 && dot(hero.vel, c.normal) < c.limit - 1e-9 && !blocked.includes(c)) blocked.push(c);
  }
  const base = { ...free };
  const slide = { ...along };
  for (const { normal, limit } of blocked) {
    const short = limit - dot(base, normal);
    base.x += short * normal.x;
    base.y += short * normal.y;
    const into = Math.max(0, dot(slide, normal));
    slide.x -= into * normal.x;
    slide.y -= into * normal.y;
  }
  const outAtBase = out + dot(along, base) - dot(along, hero.vel);
  const share = dot(slide, slide);
  if (hero.invMass === 0 || share < 1e-4 || blocked.some((c) => dot(slide, c.normal) > 1e-6)) {
    return { end: { out: outAtBase, invMass: 0 }, base, by: { x: 0, y: 0 } };
  }
  return {
    end: { out: outAtBase, invMass: hero.invMass * share },
    base,
    by: { x: slide.x / share, y: slide.y / share },
  };
}

/** `solveChain`, but a chain that is still a little slack may first run out to its full length. */
function solveWithSlack(a: End, b: End, over: number, turn: number): { a: number; b: number } {
  const outward = Math.max(0, a.out) + Math.max(0, b.out);
  const slack = Math.max(0, -over) / DT;
  if (a.out + b.out <= slack) return solveChain(a, b, over, turn);
  const freeA = (slack * Math.max(0, a.out)) / outward;
  const freeB = slack - freeA;
  const solved = solveChain(
    { ...a, out: a.out - freeA },
    { ...b, out: b.out - freeB },
    Math.max(0, over),
    turn,
  );
  return { a: solved.a + freeA, b: solved.b + freeB };
}

/** Changes the two heroes' velocities so that the chain, `over` too long now, holds and nobody is pulled into a box. */
export function pullHeroes(a: Hanger, b: Hanger, over: number, turn: number): void {
  const pulled = [a, b].map((hero): Pulled => ({ hero, free: { ...hero.vel }, blocked: [], spent: false }));
  // Each pass starts again from the free velocities, knowing better where the last one led and what was in the way.
  for (let pass = 0; pass < CHAIN_PASSES; pass++) {
    const ends = pulled.map(endOf);
    const solved = solveWithSlack(ends[0].end, ends[1].end, over, turn);
    let moved = 0;
    for (const [i, out] of [solved.a, solved.b].entries()) {
      const { end, base, by } = ends[i];
      const { at, toward, vel } = pulled[i].hero;
      let change = out - end.out;
      if (change < 0 && end.invMass > 0) {
        // The change that brings the hero nearest to the bend.
        const left = { x: at.x + base.x * DT - toward.x, y: at.y + base.y * DT - toward.y };
        const most = -Math.max(0, dot(left, by)) / (dot(by, by) * DT);
        if (change < most) {
          change = most;
          pulled[i].spent = true;
        }
      }
      const x = base.x + change * by.x;
      const y = base.y + change * by.y;
      moved += Math.abs(x - vel.x) + Math.abs(y - vel.y);
      vel.x = x;
      vel.y = y;
    }
    if (moved < 1e-9) return;
  }
  // Accepted: about one step in 300 of random play stops here before it has settled, nearly always within 0.01 m/s.
  // The walls have the last word all the same (`stopAtContacts` comes after this), and the next step starts again from
  // where the heroes really are and pulls in what is too long. More passes would cost time in every step of a replay.
}
