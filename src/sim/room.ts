import type { Vec } from './math';
import {
  DT,
  GRAB_ABOVE,
  GRAB_BELOW,
  GRAB_REACH,
  GROUND_RAY_SIDE,
  HERO_HALF_HEIGHT,
  HERO_RADIUS,
  RESTING_GAP,
  TOUCH,
} from './tuning';

/** Centre and half sizes. */
export type Box = { x: number; y: number; hw: number; hh: number };

/**
 * `clapper` is where it hangs at rest; `swings` is how many good ones ring the bell. One that is `loose` has fallen: it is
 * only to be seen, and neither heroes nor the chain touch it.
 */
export type Bell = { at: Vec; clapper: Box; swings: number; loose?: true };

/**
 * Wind in a part of a tall room, in gusts: every `every` steps one that lasts `lasts` steps. `push` is its full strength in m/s²,
 * above 0 to the right. The first begins `after` steps after the heroes have come.
 */
export type Wind = { inside: Box; push: number; every: number; lasts: number; after?: number };

/** Something a hero says once: when the room begins, or when that hero comes to a place. `words` is a key, not the text. */
export type Bubble = { who: 0 | 1; words: string; when: 'start' | { inside: Box } };

/** One room of a chapter. Plain data, made with `box`; `checkRoom` says what is wrong with it. */
export type Room = {
  name: string;
  /** What is always solid. */
  boxes: Box[];
  /** Where Wren and Bodkin begin: the middle of each. */
  spawns: [Vec, Vec];
  /** Both heroes must stand with their middles in here to go on to the next room. */
  exit: Box;
  /**
   * If a room has this, the chain is not there at first: it snaps on once the middles of both are inside, with nothing
   * between them and near enough to each other. The exit must be inside as well.
   */
  chainFrom?: Box;
  /**
   * If a room has this, the chain does not lie straight between the heroes when it begins, but as if both had come from here:
   * so it can hang over a wall between them. Both must be in sight from there.
   */
  chainOver?: Vec;
  /** Where nobody is brought back to after a fall, though they stood there: from in here there may be no way on. */
  noReturn?: Box[];
  /** Below this a hero has fallen out of the room. */
  fallY: number;
  /** Platforms that are solid only in Wren's light. */
  ghosts: Box[];
  /** Floors that Bodkin can break. */
  cracked: Box[];
  bell?: Bell;
  /**
   * A tall climb: whoever swings goes faster and faster, and an anchor who lets go is flung along. A fall ends where there is
   * floor, and nobody is put back, so it must have a floor below everything.
   */
  tall?: true;
  /** How many metres up the tower its lowest floor is. Leave it out where nobody counts. */
  up?: number;
  /** Only in a tall room. */
  winds?: Wind[];
  /** Small bells that are hidden here, to be found by touching them. */
  chimes?: Vec[];
  /**
   * If a room has this, it has no way out until its bell has rung in full. Then the tower shakes and falls on its side: the
   * next room is this one, turned with `toppled`, and both come into it as they are.
   */
  topples?: true;
  bubbles: Bubble[];
  /** What to look at next, for players who are stuck. */
  hint: Vec;
  /** The same for further on in the room: the last of these counts in whose place a hero has been since the last fall. */
  hints?: { inside: Box; at: Vec }[];
  /** How often `quarterTurn` has turned it. Leave it out. */
  turns?: 1 | 2 | 3;
};

/** What is not always solid, in the order in which its corners are numbered: ghost platforms, cracked floors, clapper. */
export const propsOf = ({ ghosts, cracked, bell }: Room): Box[] => [...ghosts, ...cracked, ...(bell ? [bell.clapper] : [])];

/** How far down floors go. */
export const FLOOR_DEPTH = 10;

/** A box given by its left and right edge, its bottom and its top. */
export function box(x0: number, x1: number, bottom: number, top: number): Box {
  return { x: (x0 + x1) / 2, y: (bottom + top) / 2, hw: (x1 - x0) / 2, hh: (top - bottom) / 2 };
}

/**
 * Where a quarter turn clockwise, as seen on the screen, takes a place or a speed: (x, y) comes to (y, -x). So a tower
 * falls on its right side: its right wall becomes the floor, its floor the wall on the left, and up becomes right.
 *
 * Heroes stay upright while their middles turn. One who stood on the floor is then 0.5 m from the wall that it became,
 * clear of it by 0.25 m. One who leant on the right wall is only 0.25 m above the new floor, and must be lifted by as
 * much to stand on it.
 */
export const turned = ({ x, y }: Vec): Vec => ({ x: y + 0, y: 0 - x });

const turnedBox = ({ x, y, hw, hh }: Box): Box => ({ ...turned({ x, y }), hw: hh, hh: hw });

/**
 * The room after the same turn, round x = 0, y = 0. Every number is only moved or negated, so four turns give back the
 * very same room. Corners keep their numbers, so that a bent chain stays as it is: only the heroes and their speeds have
 * to be `turned`.
 *
 * `fallY` stays as it is, as there is no side that it could turn to. It must do for the room both ways.
 */
export function quarterTurn({ turns, ...room }: Room): Room {
  const quarters = turns === undefined ? 1 : turns === 1 ? 2 : turns === 2 ? 3 : null;
  return {
    ...room,
    boxes: room.boxes.map(turnedBox),
    spawns: [turned(room.spawns[0]), turned(room.spawns[1])],
    exit: turnedBox(room.exit),
    ...(room.chainFrom && { chainFrom: turnedBox(room.chainFrom) }),
    ...(room.chainOver && { chainOver: turned(room.chainOver) }),
    ...(room.noReturn && { noReturn: room.noReturn.map(turnedBox) }),
    ghosts: room.ghosts.map(turnedBox),
    cracked: room.cracked.map(turnedBox),
    ...(room.chimes && { chimes: room.chimes.map(turned) }),
    ...(room.bell && { bell: { ...room.bell, at: turned(room.bell.at), clapper: turnedBox(room.bell.clapper) } }),
    bubbles: room.bubbles.map((b) => (b.when === 'start' ? b : { ...b, when: { inside: turnedBox(b.when.inside) } })),
    hint: turned(room.hint),
    ...(room.hints && { hints: room.hints.map(({ inside, at }) => ({ inside: turnedBox(inside), at: turned(at) })) }),
    ...(quarters && { turns: quarters }),
  };
}

/** The room that one which `topples` becomes. Its bell has torn loose, and nothing hangs on it any more. */
export function toppled(room: Room): Room {
  const { topples: _, ...lying } = quarterTurn(room);
  return { ...lying, ...(lying.bell && { bell: { ...lying.bell, loose: true } }) };
}

/** One long floor with its top at y = 0, for tests. */
export const flatRoom: Room = {
  name: 'Flat',
  boxes: [box(-500, 500, -FLOOR_DEPTH, 0)],
  spawns: [
    { x: -1, y: 0.5 },
    { x: 1, y: 0.5 },
  ],
  exit: box(400, 401, 0, 1.5),
  fallY: -8,
  ghosts: [],
  cracked: [],
  bubbles: [],
  hint: { x: 400.5, y: 0.5 },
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
export const isBelow = ({ normal }: Contact): boolean => normal.y > 0 && Math.abs(normal.x) * HERO_RADIUS <= GROUND_RAY_SIDE;

/** Whether a hero's feet are on something. */
export const feetTouch = (contacts: Contact[]): boolean => contacts.some((c) => isBelow(c) && -c.limit * DT < RESTING_GAP);

/** `vy`, slowed to come down no further than the first thing below: straight down, so not sliding off a ledge's edge. */
export function settleSpeed(vy: number, contacts: Contact[]): number {
  return contacts.filter(isBelow).reduce((speed, { normal, limit }) => Math.max(speed, limit / normal.y), vy);
}

/** The part of `offset` that lies beyond `half` on either side of zero. */
const beyond = (offset: number, half: number): number =>
  offset > half ? offset - half : offset < -half ? offset + half : 0;

/** How far a place is from the nearest point of a box; 0 inside. */
export function distanceTo(b: Box, at: Vec): number {
  const x = beyond(at.x - b.x, b.hw);
  const y = beyond(at.y - b.y, b.hh);
  return Math.sqrt(x * x + y * y);
}

/** Whether a hero at `at` is in the box, more than only touching it. */
export const isInside = (b: Box, at: Vec): boolean =>
  distanceTo({ ...b, hh: b.hh + HERO_HALF_HEIGHT }, at) < HERO_RADIUS - TOUCH;

/** Whether the straight line from `a` to `b` runs through the box, not only along it. */
export function crosses(a: Vec, b: Vec, { x, y, hw, hh }: Box): boolean {
  let from = 0;
  let to = 1;
  for (const [start, way, half] of [
    [a.x - x, b.x - a.x, hw],
    [a.y - y, b.y - a.y, hh],
  ]) {
    if (way === 0) {
      if (Math.abs(start) >= half) return false;
      continue;
    }
    const [one, other] = [(-half - start) / way, (half - start) / way];
    from = Math.max(from, Math.min(one, other));
    to = Math.min(to, Math.max(one, other));
  }
  return from < to;
}

/** A wall beside a hero: on the left (-1) or right (1), `gap` metres from the hero's side. */
export type Wall = { side: -1 | 1; gap: number };

/** The nearest side of a box that a hero at `at` could hold on to. */
export function wallBeside(boxes: Box[], at: Vec): Wall | null {
  let nearest: Wall | null = null;
  for (const b of boxes) {
    if (b.y + b.hh < at.y - GRAB_BELOW || b.y - b.hh > at.y + GRAB_ABOVE) continue;
    const gap = Math.abs(at.x - b.x) - b.hw - HERO_RADIUS;
    // Further in, the hero stands on the box or is below it.
    if (gap < -2 * TOUCH || gap > (nearest?.gap ?? GRAB_REACH)) continue;
    nearest = { side: b.x > at.x ? 1 : -1, gap: Math.max(0, gap) };
  }
  return nearest;
}

/** Whether a hero can move from `a` to `b`, straight along one axis, without entering a box. */
export function isClear(boxes: Box[], a: Vec, b: Vec): boolean {
  const x = (a.x + b.x) / 2;
  const y = (a.y + b.y) / 2;
  const hw = Math.abs(a.x - b.x) / 2 + HERO_RADIUS - TOUCH;
  const hh = Math.abs(a.y - b.y) / 2 + HERO_HALF_HEIGHT + HERO_RADIUS - TOUCH;
  return !boxes.some((o) => Math.abs(x - o.x) < hw + o.hw && Math.abs(y - o.y) < hh + o.hh);
}
