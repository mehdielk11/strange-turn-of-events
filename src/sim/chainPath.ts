import { turnAngle, type Vec } from './math';
import { solidAtFirst } from './props';
import { propsOf, type Box, type Room } from './room';
import { CHAIN_CLEARANCE, MAX_BENDS } from './tuning';

/** A corner the chain is wrapped round, as an index into the corners. Side 1 turns left there going from end 0 to end 1. */
export type Bend = { corner: number; side: 1 | -1 };

/** A place where the chain can bend. `box` is what it is a corner of, as an index into the boxes followed by the props. */
export type Corner = Vec & { box: number };

/**
 * Every corner of the boxes and the props, pushed a little outward, except those that end up inside a box. The list is
 * the same for as long as the room lasts, as bends are numbers in it. Props come and go: which of their corners there
 * are at the moment is for `active` to say.
 *
 * `turns` is that of the room: the order goes with the boxes as they turn.
 */
export function cornersOf(boxes: Box[], props: Box[] = [], turns = 0): Corner[] {
  return [...boxes, ...props].flatMap((b, box) => {
    const hw = b.hw + CHAIN_CLEARANCE;
    const hh = b.hh + CHAIN_CLEARANCE;
    const round = [
      { x: b.x - hw, y: b.y - hh, box },
      { x: b.x + hw, y: b.y - hh, box },
      { x: b.x + hw, y: b.y + hh, box },
      { x: b.x - hw, y: b.y + hh, box },
    ];
    // A turn clockwise takes each corner to the place of the one before it.
    return round
      .map((_, i) => round[(i + 4 - turns) % 4])
      .filter((c) => !boxes.some((o) => Math.abs(c.x - o.x) < o.hw && Math.abs(c.y - o.y) < o.hh));
  });
}

/**
 * Positions are rounded to this fraction of a metre (0.015 mm) before any comparison. Within a room
 * under 1 km across, `cross` then has no rounding error at all, so "left of", "right of" and "exactly
 * on the line" never contradict each other from one step to the next.
 */
const GRID = 65536;
const snap = (p: Vec): Vec => ({ x: Math.floor(p.x * GRID + 0.5) / GRID, y: Math.floor(p.y * GRID + 0.5) / GRID });

/** Above 0 when going from a to b to c turns left, below 0 when it turns right, 0 when all are on one line. */
const cross = (a: Vec, b: Vec, c: Vec): number => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);

const distanceSquared = (a: Vec, b: Vec): number => (a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y);

const flipped = (bends: Bend[]): Bend[] =>
  bends.map((b): Bend => ({ corner: b.corner, side: b.side === 1 ? -1 : 1 })).reverse();

/**
 * Moves the end after the last bend in a straight line from `from` to `to`, while the other end stays at `partner`.
 *
 * The last stretch of chain sweeps round its pivot (the last bend, or the partner), always the same way.
 * It first comes off bends that turn the other way, until it meets a corner; from then on it only wraps.
 * A corner it just touches counts as a bend, and a bend goes only once the chain has turned past it.
 * So no other corner is ever exactly on the chain, and it is always clear which side of each one the chain is.
 */
function moveEnd(bends: Bend[], corners: Vec[], partner: Vec, from: Vec, to: Vec, active?: readonly boolean[]): Bend[] {
  const path = bends.slice();
  const pivotAt = (i: number): Vec => (i < 0 ? partner : corners[path[i].corner]);
  let pivot = pivotAt(path.length - 1);
  const swept = cross(pivot, from, to);
  if (swept === 0) return path;
  const sweep = swept > 0 ? 1 : -1;

  // The corners met by the last stretch as it turns from pointing at `start` to pointing at `to`.
  const met = (start: Vec): number[] => {
    const found: number[] = [];
    for (let i = 0; i < corners.length; i++) {
      if (active && !active[i]) continue;
      const c = corners[i];
      if (sweep * cross(pivot, start, c) > 0 && sweep * cross(pivot, c, to) >= 0 && sweep * cross(from, to, c) > 0) {
        found.push(i);
      }
    }
    return found;
  };

  let ahead = met(from);
  while (path.length > 0 && path[path.length - 1].side !== sweep) {
    const before = pivotAt(path.length - 2);
    // Stays on this bend if the chain does not turn past it, or meets another corner first.
    if (sweep * cross(before, pivot, to) <= 0) break;
    if (ahead.some((i) => sweep * cross(before, pivot, corners[i]) <= 0)) break;
    const left = pivot;
    path.pop();
    pivot = before;
    ahead = met(left);
  }

  while (ahead.length > 0 && path.length < MAX_BENDS) {
    // First met; of those met together the nearest; of those in one place the lowest index.
    let first = ahead[0];
    for (const i of ahead) {
      const turn = sweep * cross(pivot, corners[first], corners[i]);
      const nearer = distanceSquared(pivot, corners[i]) < distanceSquared(pivot, corners[first]);
      if (turn < 0 || (turn === 0 && nearer)) first = i;
    }
    path.push({ corner: first, side: sweep });
    pivot = corners[first];
    ahead = ahead.filter((i) => distanceSquared(pivot, corners[i]) > 0 && sweep * cross(pivot, corners[i], to) >= 0);
  }
  return path;
}

/**
 * The bends, from end 0 to end 1, after the two ends move in straight lines. The list passed in is not changed.
 * Call it once per step: `from` must be the previous call's `to`. When the heroes are put somewhere else, set the
 * bends along with the positions instead of passing the jump through here.
 *
 * `active` says for each corner whether the chain can catch on it; without it, it can on all. It does not release what is
 * bent already: whoever switches a corner off must see to that, with `releaseBends`.
 */
export function updateBends(bends: Bend[], corners: Vec[], from: [Vec, Vec], to: [Vec, Vec], active?: readonly boolean[]): Bend[] {
  const snapped = corners.map(snap);
  const [from0, from1, to0, to1] = [from[0], from[1], to[0], to[1]].map(snap);
  const afterEnd0 = flipped(moveEnd(flipped(bends), snapped, from1, from0, to0, active));
  return moveEnd(afterEnd0, snapped, to0, from1, to1, active);
}

/**
 * The bends once some corners are not `active` any more: the chain, between the heroes at `ends`, falls from those and lies
 * against whatever is next, without passing a corner that is still active.
 *
 * It is laid anew along where it was: an end goes from the first hero to the other, by way of every bend.
 */
export function releaseBends(bends: Bend[], corners: Vec[], ends: [Vec, Vec], active: readonly boolean[]): Bend[] {
  if (bends.every(({ corner }) => active[corner])) return bends;
  const snapped = corners.map(snap);
  const [start, end] = ends.map(snap);
  let path: Bend[] = [];
  let at = start;
  bends.forEach(({ corner, side }, i) => {
    const place = snapped[corner];
    path = moveEnd(path, snapped, start, at, place, active);
    at = place;
    const before = path.length > 0 ? snapped[path[path.length - 1].corner] : start;
    const next = i + 1 < bends.length ? snapped[bends[i + 1].corner] : end;
    // It may lead past a corner that it was bent round only because of one that is gone.
    if (active[corner] && side * cross(before, place, next) >= 0) path.push({ corner, side });
  });
  return moveEnd(path, snapped, start, at, end, active);
}

/** The bends of the chain when a room begins. `corners` are the room's. */
export function bendsAtFirst(room: Room, corners: Corner[]): Bend[] {
  const { boxes, chainOver, spawns } = room;
  if (!chainOver) return [];
  const isSolid = solidAtFirst(room);
  const active = corners.map(({ box }) => box < boxes.length || isSolid[box - boxes.length]);
  return updateBends([], corners, [chainOver, chainOver], spawns, active);
}

/** The points that it runs through then, from Wren to Bodkin. */
export function chainAtFirst(room: Room): Vec[] {
  const corners = cornersOf(room.boxes, propsOf(room), room.turns);
  return [room.spawns[0], ...bendsAtFirst(room, corners).map(({ corner }) => ({ x: corners[corner].x, y: corners[corner].y })), room.spawns[1]];
}

export function pathLength(points: Vec[]): number {
  let length = 0;
  for (let i = 1; i < points.length; i++) length += Math.sqrt(distanceSquared(points[i - 1], points[i]));
  return length;
}

/** How much the chain turns in all, in radians. */
export function totalTurn(points: Vec[]): number {
  let turn = 0;
  for (let i = 2; i < points.length; i++) turn += turnAngle(points[i - 2], points[i - 1], points[i]);
  return turn;
}
