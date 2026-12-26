import type { Vec } from './math';
import { DT, GROUND_RAY_SIDE, HERO_HALF_HEIGHT, HERO_RADIUS, RESTING_GAP, TOUCH } from './tuning';

/** Centre and half sizes. */
export type Box = { x: number; y: number; hw: number; hh: number };
export type Room = { boxes: Box[]; spawns: [Vec, Vec]; flag: Box; fallY: number };

const FLOOR_DEPTH = 10;
const THIN = 0.4;

function box(x0: number, x1: number, bottom: number, top: number): Box {
  return { x: (x0 + x1) / 2, y: (bottom + top) / 2, hw: (x1 - x0) / 2, hh: (top - bottom) / 2 };
}

export const greyRoom: Room = {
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
  flag: box(11, 11.5, 1.8, 3.3),
  fallY: -8,
};

/** One long floor with its top at y = 0, for tests. */
export const flatRoom: Room = {
  boxes: [box(-500, 500, -FLOOR_DEPTH, 0)],
  spawns: [
    { x: -1, y: 0.5 },
    { x: 1, y: 0.5 },
  ],
  flag: box(400, 401, 0, 1.5),
  fallY: -8,
};

/** A box near a hero: `normal` points from the box to the hero, `limit` is the slowest speed along it that stays clear. */
export type Contact = { normal: Vec; limit: number };

/** What a hero centred at `at` could run into within one step. */
export function contactsAt(boxes: Box[], at: Vec): Contact[] {
  const contacts: Contact[] = [];
  for (const b of boxes) {
    // From the nearest point of the box to the nearest point of the hero's centre line.
    const x = beyond(at.x - b.x, b.hw);
    const y = beyond(at.y - b.y, b.hh + HERO_HALF_HEIGHT);
    const distance = Math.sqrt(x * x + y * y);
    // Already inside: left to the physics engine.
    if (distance === 0) continue;
    const gap = Math.max(0, distance - HERO_RADIUS);
    contacts.push({ normal: { x: x / distance, y: y / distance }, limit: -gap / DT });
  }
  return contacts;
}

/** Whether this is below a hero's feet. Like the ground rays, that leaves out what is only beside them. */
const isBelow = ({ normal }: Contact): boolean => normal.y > 0 && Math.abs(normal.x) * HERO_RADIUS <= GROUND_RAY_SIDE;

/** Whether a hero's feet are on something. */
export const feetTouch = (contacts: Contact[]): boolean => contacts.some((c) => isBelow(c) && -c.limit * DT < RESTING_GAP);

/** `vy`, slowed to come down no further than the first thing below: straight down, so not sliding off a ledge's edge. */
export function settleSpeed(vy: number, contacts: Contact[]): number {
  return contacts.filter(isBelow).reduce((speed, { normal, limit }) => Math.max(speed, limit / normal.y), vy);
}

/** The part of `offset` that lies beyond `half` on either side of zero. */
const beyond = (offset: number, half: number): number =>
  offset > half ? offset - half : offset < -half ? offset + half : 0;

/** Whether a hero can move from `a` to `b`, straight along one axis, without entering a box. */
export function isClear(boxes: Box[], a: Vec, b: Vec): boolean {
  const x = (a.x + b.x) / 2;
  const y = (a.y + b.y) / 2;
  const hw = Math.abs(a.x - b.x) / 2 + HERO_RADIUS - TOUCH;
  const hh = Math.abs(a.y - b.y) / 2 + HERO_HALF_HEIGHT + HERO_RADIUS - TOUCH;
  return !boxes.some((o) => Math.abs(x - o.x) < hw + o.hw && Math.abs(y - o.y) < hh + o.hh);
}
