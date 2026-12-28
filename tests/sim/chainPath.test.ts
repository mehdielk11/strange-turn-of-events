import { describe, expect, test } from 'vitest';
import { cornersOf, pathLength, totalTurn, updateBends, type Bend } from '../../src/sim/chainPath';
import { turnAngle, type Vec } from '../../src/sim/math';
import { greyRoom } from '../../src/sim/levels/grey';
import { type Box } from '../../src/sim/room';
import { CHAIN_LENGTH, DT, HERO_RADIUS, MAX_BENDS } from '../../src/sim/tuning';

const PI = Math.PI;

type Ends = [Vec, Vec];

const at = (x: number, y: number): Vec => ({ x, y });

/** A box given by its left edge, right edge, bottom and top. */
function block(x0: number, x1: number, y0: number, y1: number): Box {
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, hw: (x1 - x0) / 2, hh: (y1 - y0) / 2 };
}

/** A beam like the grey room's: 0.8 m wide, 0.4 m thick, its top at y = 0. */
const beam = block(-0.4, 0.4, -0.4, 0);
const beamCorners = cornersOf([beam]);

/** The chain as points: hero, bends, hero. */
const pathOf = (corners: Vec[], bends: Bend[], ends: Ends): Vec[] => [
  ends[0],
  ...bends.map((b) => corners[b.corner]),
  ends[1],
];

/** Takes the ends through `stops` in turn, one update each, starting with a straight chain. */
function follow(corners: Vec[], ...stops: Ends[]): Bend[] {
  let bends: Bend[] = [];
  for (let i = 1; i < stops.length; i++) bends = updateBends(bends, corners, stops[i - 1], stops[i]);
  return bends;
}

const places = (corners: Vec[], bends: Bend[]): number[][] =>
  bends.map((b) => [corners[b.corner].x, corners[b.corner].y].map((n) => Math.round(n * 1e6) / 1e6));

/** Whether the segment passes through the inside of the box, not merely along its surface. */
function crosses(p: Vec, q: Vec, b: Box): boolean {
  const skin = 1e-9;
  let enter = 0;
  let leave = 1;
  for (const [start, end, middle, half] of [
    [p.x, q.x, b.x, b.hw - skin],
    [p.y, q.y, b.y, b.hh - skin],
  ]) {
    const move = end - start;
    if (move === 0) {
      if (Math.abs(start - middle) >= half) return false;
      continue;
    }
    const t0 = (middle - half - start) / move;
    const t1 = (middle + half - start) / move;
    enter = Math.max(enter, Math.min(t0, t1));
    leave = Math.min(leave, Math.max(t0, t1));
  }
  return enter < leave;
}

const boxCorners = (b: Box): Vec[] =>
  [-1, 1].flatMap((sx) => [-1, 1].map((sy) => at(b.x + sx * b.hw, b.y + sy * b.hh)));

function pointToSegment(p: Vec, a: Vec, b: Vec): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1);
  const c = Math.max(0, Math.min(1, t));
  return Math.hypot(a.x + c * dx - p.x, a.y + c * dy - p.y);
}

const pointToBox = (p: Vec, b: Box): number =>
  Math.hypot(Math.max(0, Math.abs(p.x - b.x) - b.hw), Math.max(0, Math.abs(p.y - b.y) - b.hh));

/** Whether a hero can go straight from p to q: its centre stays a hero's radius from every box. */
const canMove = (p: Vec, q: Vec, boxes: Box[]): boolean =>
  boxes.every(
    (b) =>
      !crosses(p, q, b) &&
      Math.min(pointToBox(p, b), pointToBox(q, b), ...boxCorners(b).map((c) => pointToSegment(c, p, q))) >= HERO_RADIUS,
  );

/** Seeded numbers from 0 up to 1, so every run of the tests takes the same walks. */
function randomNumbers(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let z = s;
    z = Math.imul(z ^ (z >>> 15), z | 1);
    z ^= z + Math.imul(z ^ (z >>> 7), z | 61);
    return ((z ^ (z >>> 14)) >>> 0) / 2 ** 32;
  };
}

const TOP_SPEED = 25;
const roomCorners = cornersOf(greyRoom.boxes);

/**
 * Two heroes flung about the grey room, both moving in the same step. They start in one spot, so the
 * chain starts straight. A step that would hit a box or stretch the chain past `leash` is not taken.
 */
function walk(seed: number, steps: number, leash: number, onStep: (ends: Ends, bends: Bend[], from: Ends) => void): void {
  const random = randomNumbers(seed);
  const { boxes } = greyRoom;
  let start: Vec;
  do start = at(-5 + random() * 17, -1 + random() * 8);
  while (!canMove(start, start, boxes));
  let ends: Ends = [start, start];
  let bends: Bend[] = [];
  const velocity = [at(0, 0), at(0, 0)];
  const turnTo = (i: number) => {
    const angle = random() * 2 * PI;
    const speed = random() * TOP_SPEED;
    velocity[i] = at(Math.cos(angle) * speed, Math.sin(angle) * speed);
  };
  turnTo(0);
  turnTo(1);
  for (let step = 0; step < steps; step++) {
    const to = ends.map((p, i) => {
      if (random() < 0.1) turnTo(i);
      const q = at(p.x + velocity[i].x * DT, p.y + velocity[i].y * DT);
      if (canMove(p, q, boxes)) return q;
      turnTo(i);
      return p;
    }) as Ends;
    const next = updateBends(bends, roomCorners, ends, to);
    if (pathLength(pathOf(roomCorners, next, to)) > leash) {
      turnTo(0);
      turnTo(1);
      continue;
    }
    onStep(to, next, ends);
    ends = to;
    bends = next;
  }
}

describe('cornersOf', () => {
  test('gives the four corners of each box, 0.02 m outward', () => {
    const corners = cornersOf([beam, block(10, 11, 0, 1)]);
    expect(corners).toHaveLength(8);
    for (const x of [-0.42, 0.42]) {
      for (const y of [-0.42, 0.02]) {
        expect(corners.slice(0, 4).some((c) => Math.hypot(c.x - x, c.y - y) < 1e-9)).toBe(true);
      }
    }
    expect(corners.slice(4).every((c) => c.x > 9)).toBe(true);
  });

  test('leaves out corners that lie inside another box', () => {
    // A step on a floor keeps only its top corners.
    const corners = cornersOf([block(-5, 5, -1, 0), block(1, 2, 0, 1)]);
    expect(corners).toHaveLength(6);
    expect(corners.slice(4).every((c) => c.y > 1)).toBe(true);
  });
});

describe('updateBends', () => {
  const above: Ends = [at(-1, 1), at(1, 1)];
  const hanging: Ends = [at(-1, -2), at(1, -2)];

  test('open air: no bends', () => {
    expect(updateBends([], [], above, hanging)).toEqual([]);
    expect(follow(beamCorners, above, [at(-1, 2), at(2, 0.5)])).toEqual([]);
  });

  test('passing over a box adds its two top corners in order', () => {
    const bends = follow(beamCorners, above, hanging);
    expect(places(beamCorners, bends)).toEqual([[-0.42, 0.02], [0.42, 0.02]]);
    expect(bends[0].side).toBe(bends[1].side);
    // The other way round, the list still runs from end 0 to end 1, and the chain turns the other way.
    const swapped = follow(beamCorners, [above[1], above[0]], [hanging[1], hanging[0]]);
    expect(places(beamCorners, swapped)).toEqual([[0.42, 0.02], [-0.42, 0.02]]);
    expect(swapped[0].side).toBe(-bends[0].side);
  });

  test('moving back removes them', () => {
    expect(follow(beamCorners, above, hanging, above)).toEqual([]);
    // One end at a time, too.
    expect(follow(beamCorners, above, hanging, [above[0], hanging[1]])).toHaveLength(1);
    expect(follow(beamCorners, above, hanging, [above[0], hanging[1]], above)).toEqual([]);
  });

  test('a fast end (25 m/s) crossing a beam in one step still catches', () => {
    const step = TOP_SPEED * DT;
    // End 1 falls past the beam's side: the chain was above the corner and ends below it.
    const bends = follow(beamCorners, [at(-1, 0.3), at(0.8, 0.2)], [at(-1, 0.3), at(0.8, 0.2 - step)]);
    expect(places(beamCorners, bends)).toEqual([[0.42, 0.02]]);
  });

  test('two corners swept in one step are added nearest-first', () => {
    // From above right, round to underneath.
    const still = at(-1, 0.3);
    const moving: Ends = [at(1.5, 0.3), at(0, -1.5)];
    const wrapped = [[0.42, 0.02], [0.42, -0.42]];
    const end1 = follow(beamCorners, [still, moving[0]], [still, moving[1]]);
    expect(places(beamCorners, end1)).toEqual(wrapped);
    const end0 = follow(beamCorners, [moving[0], still], [moving[1], still]);
    expect(places(beamCorners, end0)).toEqual(wrapped.toReversed());
  });

  test('one step can unwrap one corner and wrap another', () => {
    const corners = cornersOf([beam, block(1, 2, 1, 2)]);
    const still = at(-1, 0.3);
    const low: Ends = [still, at(2.5, -1)];
    const before = follow(corners, [still, at(2.5, 0.5)], low);
    expect(places(corners, before)).toEqual([[0.42, 0.02]]);
    const after = updateBends(before, corners, low, [still, at(2.5, 3)]);
    expect(places(corners, after)).toEqual([[2.02, 0.98]]);
    expect(after[0].side).toBe(-before[0].side);
  });

  test('a chain lying exactly along corners keeps them until it lifts off', () => {
    const still = at(-2, 0.02);
    const over: Ends = [still, at(2, 1)];
    const touching: Ends = [still, at(2, 0.02)];
    const both = [[-0.42, 0.02], [0.42, 0.02]];
    expect(places(beamCorners, follow(beamCorners, over, touching))).toEqual(both);
    const below: Ends = [still, at(2, -1)];
    expect(places(beamCorners, follow(beamCorners, over, touching, below))).toEqual(both);
    expect(places(beamCorners, follow(beamCorners, over, below, touching))).toEqual(both);
    expect(follow(beamCorners, over, touching, over)).toEqual([]);
  });

  test('corners in the same place count once', () => {
    const doubled = [...beamCorners, ...beamCorners];
    expect(follow(doubled, above, hanging)).toEqual(follow(beamCorners, above, hanging));
    expect(follow(doubled, above, hanging, above)).toEqual([]);
  });

  test('returns a new list and leaves its input alone', () => {
    const bends = follow(beamCorners, above, hanging);
    const saved = structuredClone(bends);
    const still = updateBends(bends, beamCorners, hanging, hanging);
    expect(still).toEqual(saved);
    expect(still).not.toBe(bends);
    updateBends(bends, beamCorners, hanging, above);
    expect(bends).toEqual(saved);
  });

  test('winding round and round stops at 16 bends, the same way every time', () => {
    const lap = [at(1, 1), at(1, -1.4), at(-1, -1.4), at(-1, 1)];
    const stops = Array.from({ length: 41 }, (_, i): Ends => [at(0, 1), lap[i % 4]]);
    const bends = follow(beamCorners, ...stops);
    expect(bends).toHaveLength(MAX_BENDS);
    expect(follow(beamCorners, ...stops)).toEqual(bends);
    const path = pathOf(beamCorners, bends, stops[40]);
    expect(Number.isFinite(pathLength(path)) && Number.isFinite(totalTurn(path))).toBe(true);
  });
});

describe('path length and turn', () => {
  test('path length and turn over a beam', () => {
    // Out past the beam's sides, down, then in until both hang straight down from its corners.
    const bends = follow(
      beamCorners,
      [at(-0.8, 1), at(0.8, 1)],
      [at(-0.8, -2), at(0.8, -2)],
      [at(-0.42, -2), at(0.42, -2)],
    );
    const path = pathOf(beamCorners, bends, [at(-0.42, -2), at(0.42, -2)]);
    expect(pathLength(path)).toBeCloseTo(2.02 + 0.84 + 2.02);
    expect(Math.abs(totalTurn(path) - PI)).toBeLessThan(0.05);
  });

  test('a straight chain has no turn', () => {
    expect(pathLength([at(0, 0), at(3, 4)])).toBe(5);
    expect(totalTurn([at(0, 0), at(3, 4)])).toBe(0);
    expect(totalTurn([at(0, 0), at(3, 4), at(6, 8)])).toBe(0);
  });

  test('turnAngle is within 0.01 of the true angle all the way round', () => {
    for (let i = -1000; i <= 1000; i++) {
      const angle = (PI * i) / 1000;
      const c = at(2 + 3 * Math.cos(angle + 0.7), 1 + 3 * Math.sin(angle + 0.7));
      const got = turnAngle(at(2 - Math.cos(0.7), 1 - Math.sin(0.7)), at(2, 1), c);
      expect(Math.abs(got - Math.abs(angle))).toBeLessThan(0.01);
    }
  });

  test('turnAngle: 0 when straight, PI when doubling back, finite when points coincide', () => {
    const p = at(1, 2);
    const q = at(4, 6);
    expect(turnAngle(p, q, at(7, 10))).toBe(0);
    expect(turnAngle(p, q, p)).toBe(PI);
    expect([turnAngle(p, p, p), turnAngle(p, p, q), turnAngle(p, q, q)]).toEqual([0, 0, 0]);
  });
});

describe('the grey room', () => {
  test('1,000 seeded random walks around the grey room: no chain segment ever crosses a box', () => {
    let steps = 0;
    let most = 0;
    for (let seed = 0; seed < 1000; seed++) {
      walk(seed, 300, seed % 2 ? CHAIN_LENGTH : 9, (ends, bends) => {
        const path = pathOf(roomCorners, bends, ends);
        for (let i = 1; i < path.length; i++) {
          const hit = greyRoom.boxes.findIndex((b) => crosses(path[i - 1], path[i], b));
          if (hit >= 0) throw new Error(`walk ${seed}, step ${steps}: segment ${i} of ${JSON.stringify(path)} crosses box ${hit}`);
        }
        steps++;
        most = Math.max(most, bends.length);
      });
    }
    // The walks did get about and wrap the chain round things.
    expect(steps).toBeGreaterThan(200_000);
    expect(most).toBeGreaterThanOrEqual(4);
  }, 60_000);

  test('one big step gives the same bends as many small ones', () => {
    const parts = 16;
    for (let seed = 0; seed < 100; seed++) {
      let small: Bend[] = [];
      walk(seed, 300, 9, (to, bends, from) => {
        let a = from;
        for (let i = 1; i <= parts; i++) {
          const b = from.map((p, e) =>
            i === parts ? to[e] : at(p.x + ((to[e].x - p.x) * i) / parts, p.y + ((to[e].y - p.y) * i) / parts),
          ) as Ends;
          small = updateBends(small, roomCorners, a, b);
          a = b;
        }
        if (JSON.stringify(small) !== JSON.stringify(bends)) throw new Error(`walk ${seed} differs`);
      });
    }
  });

  test('walking back the way they came undoes every bend', () => {
    let mostUndone = 0;
    for (let seed = 0; seed < 200; seed++) {
      const visited: Ends[] = [];
      let bends: Bend[] = [];
      walk(seed, 300, 9, (to, next, from) => {
        if (visited.length === 0) visited.push(from);
        visited.push(to);
        bends = next;
      });
      mostUndone = Math.max(mostUndone, bends.length);
      for (let i = visited.length - 1; i > 0; i--) bends = updateBends(bends, roomCorners, visited[i], visited[i - 1]);
      expect(bends).toEqual([]);
    }
    expect(mostUndone).toBeGreaterThanOrEqual(4);
  }, 60_000);
});
