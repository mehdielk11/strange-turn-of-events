import RAPIER from '@dimforge/rapier2d-deterministic-compat';
import { Btn, type Buttons } from '../../src/sim/buttons';
import { pathLength } from '../../src/sim/chainPath';
import type { Vec } from '../../src/sim/math';
import type { Box, Room } from '../../src/sim/room';
import { HERO_HALF_HEIGHT, HERO_RADIUS } from '../../src/sim/tuning';
import type { SimWorld } from '../../src/sim/world';

/** A box given by its left edge, right edge, bottom and top. */
export function block(x0: number, x1: number, y0: number, y1: number): Box {
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, hw: (x1 - x0) / 2, hh: (y1 - y0) / 2 };
}

/** A room of these boxes and nothing else, without a way out unless `more` has one. */
export const roomOf = (boxes: Box[], spawns: Room['spawns'], more: Partial<Room> = {}): Room => ({
  name: 'Test',
  boxes,
  spawns,
  exit: block(100, 101, 0, 1),
  fallY: -20,
  ghosts: [],
  cracked: [],
  bubbles: [],
  hint: { x: 0, y: 0 },
  ...more,
});

/** Every button there is. */
export const ALL = Object.values(Btn).reduce((all, bit) => all | bit, 0);

/** Seeded generator, so every run of the tests presses the same buttons: those of `from`, by default all but Grab. */
export function randomButtons(seed: number, from: Buttons = ALL & ~Btn.Grab): () => [Buttons, Buttons] {
  let s = seed >>> 0;
  const next = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s >>> 16;
  };
  const held: [Buttons, Buttons] = [0, 0];
  return () => {
    for (const i of [0, 1] as const) {
      if (next() % 10 === 0) held[i] = next() & from;
    }
    return [held[0], held[1]];
  };
}

export function chainLength(w: SimWorld): number {
  const { heroes, bends } = w.view();
  return pathLength([heroes[0].pos, ...bends, heroes[1].pos]);
}

/** How far a hero's outline reaches into the nearest box; negative when clear of all. */
export function depth(p: Vec, boxes: Box[]): number {
  const nearest = boxes.map((b) =>
    Math.hypot(
      Math.max(0, Math.abs(p.x - b.x) - b.hw),
      Math.max(0, Math.abs(p.y - b.y) - b.hh - HERO_HALF_HEIGHT),
    ),
  );
  return HERO_RADIUS - Math.min(...nearest);
}

/** For how many metres the straight line from `a` to `b` runs inside the box. */
export function lengthInside(a: Vec, b: Vec, box: Box): number {
  let [from, to] = [0, 1];
  for (const [start, way, half] of [
    [a.x - box.x, b.x - a.x, box.hw],
    [a.y - box.y, b.y - a.y, box.hh],
  ]) {
    if (way === 0 && Math.abs(start) >= half) return 0;
    if (way === 0) continue;
    const ends = [(-half - start) / way, (half - start) / way];
    from = Math.max(from, Math.min(...ends));
    to = Math.min(to, Math.max(...ends));
  }
  return Math.max(0, to - from) * Math.hypot(b.x - a.x, b.y - a.y);
}

/** For how many metres the chain runs inside one of the boxes, at most. */
export function chainInside(w: SimWorld, boxes: Box[]): number {
  const { heroes, bends } = w.view();
  const path = [heroes[0].pos, ...bends, heroes[1].pos];
  return Math.max(0, ...path.slice(1).flatMap((p, i) => boxes.map((b) => lengthInside(path[i], p, b))));
}

/** Things that are not a save of `world`, though some look like one. */
export function junkSaves(world: SimWorld): { name: string; data: Uint8Array }[] {
  const good = world.save();
  const end = 4 + new DataView(good.buffer).getUint32(0);
  const state = JSON.parse(new TextDecoder().decode(good.subarray(end)));
  const withState = (json: string): Uint8Array => new Uint8Array([...good.subarray(0, end), ...new TextEncoder().encode(json)]);
  const changed = (change: (s: any) => void): Uint8Array => {
    const copy = structuredClone(state);
    change(copy);
    return withState(JSON.stringify(copy));
  };
  const longer = good.slice();
  new DataView(longer.buffer).setUint32(0, 2 ** 32 - 1);
  const moved = (change: (physics: RAPIER.World) => void): Uint8Array => {
    const physics = RAPIER.World.restoreSnapshot(good.slice(4, end));
    change(physics);
    const snapshot = physics.takeSnapshot();
    physics.free();
    const length = new Uint8Array(4);
    new DataView(length.buffer).setUint32(0, snapshot.length);
    return new Uint8Array([...length, ...snapshot, ...good.subarray(end)]);
  };
  // A room without heroes.
  const empty = new RAPIER.World({ x: 0, y: 0 });
  const nobody = empty.takeSnapshot();
  empty.free();
  const head = new Uint8Array(4);
  new DataView(head.buffer).setUint32(0, nobody.length);
  return [
    { name: 'nothing', data: new Uint8Array() },
    { name: 'three bytes', data: new Uint8Array(3) },
    { name: 'zeros', data: new Uint8Array(500) },
    { name: 'noise', data: new Uint8Array(5000).map((_, i) => i * 37) },
    { name: 'cut short', data: good.slice(0, 1000) },
    { name: 'a length beyond the end', data: longer },
    { name: 'no heroes', data: new Uint8Array([...head, ...nobody, ...good.subarray(end)]) },
    { name: 'a hero who is nowhere', data: moved((w) => w.bodies.getAll()[1].setTranslation({ x: NaN, y: 0 }, true)) },
    { name: 'an endless speed', data: moved((w) => w.bodies.getAll()[0].setLinvel({ x: 0, y: Infinity }, true)) },
    { name: 'a hero beyond all bounds', data: moved((w) => w.bodies.getAll()[0].setTranslation({ x: 3e38, y: 0 }, true)) },
    { name: 'a hero ten thousand kilometres down', data: moved((w) => w.bodies.getAll()[1].setTranslation({ x: 0, y: -1e7 }, true)) },
    { name: 'a speed beyond all bounds', data: moved((w) => w.bodies.getAll()[1].setLinvel({ x: -3e38, y: 0 }, true)) },
    { name: 'a safe place beyond all bounds', data: changed((s) => (s.safe.at[0].x = 1e300)) },
    { name: 'no state', data: good.slice(0, end) },
    { name: 'half a state', data: good.slice(0, end + 50) },
    { name: 'null', data: withState('null') },
    { name: 'a list', data: withState('[]') },
    { name: 'no tick', data: changed((s) => delete s.tick) },
    { name: 'a tick in words', data: changed((s) => (s.tick = 'x')) },
    { name: 'an endless number', data: withState(JSON.stringify(state).replace('"tick":', '"tick":1e999,"x":')) },
    { name: 'one hero', data: changed((s) => s.heroes.pop()) },
    { name: 'a hero without lift', data: changed((s) => delete s.heroes[1].lift) },
    { name: 'no word on whether there is a chain', data: changed((s) => delete s.chained) },
    { name: 'a safe place without word on the chain', data: changed((s) => delete s.safe.chained) },
    { name: 'a lift to nowhere', data: changed((s) => (s.heroes[0].lift = [null])) },
    { name: 'a corner that does not exist', data: changed((s) => (s.bends = [{ corner: 999, side: 1 }])) },
    { name: 'half a corner', data: changed((s) => (s.bends = [{ corner: 0.5, side: 1 }])) },
    { name: 'more corners than there can be', data: changed((s) => (s.bends = Array(1000).fill({ corner: 0, side: 1 }))) },
    { name: 'a room that does not exist', data: changed((s) => (s.room = 1)) },
    { name: 'a room before the first', data: changed((s) => (s.room = -1)) },
    { name: 'half a room', data: changed((s) => (s.room = 0.5)) },
    { name: 'a room in words', data: changed((s) => (s.room = 'length')) },
    { name: 'no room', data: changed((s) => delete s.room) },
    { name: 'no time in the room', data: changed((s) => delete s.since) },
    { name: 'an end in words', data: changed((s) => (s.finishedAt = 'soon')) },
    { name: 'a failure in words', data: changed((s) => (s.failedAt = 'soon')) },
    { name: 'no number of failures', data: changed((s) => (s.fails = null)) },
    { name: 'no steps in the exit', data: changed((s) => (s.exitTicks = null)) },
    { name: 'no word on which corners are active', data: changed((s) => delete s.active) },
    { name: 'too few corners', data: changed((s) => s.active.pop()) },
    { name: 'a corner that is active in words', data: changed((s) => (s.active[0] = 'yes')) },
    { name: 'no word on which props are solid', data: changed((s) => delete s.solid) },
    { name: 'a prop that does not exist', data: changed((s) => s.solid.push(true)) },
    { name: 'a crack in a floor that does not exist', data: changed((s) => s.cracks.push(1)) },
    { name: 'a bell where there is none', data: changed((s) => (s.bell = { angle: 0, speed: 0, rung: 0, quiet: 0, push: 0 })) },
    { name: 'a tower that shakes in words', data: changed((s) => (s.shaking = 'much')) },
    { name: 'no word on when the tower fell', data: changed((s) => delete s.turned) },
    { name: 'a hero without grip', data: changed((s) => delete s.heroes[0].grip) },
    { name: 'a safe place without word on the props', data: changed((s) => delete s.safe.solid) },
    { name: 'no safe place', data: changed((s) => (s.safe = null)) },
    { name: 'a safe place for one', data: changed((s) => (s.safe.at = [s.safe.at[0]])) },
    { name: 'a safe place with a corner that does not exist', data: changed((s) => (s.safe.bends = [{ corner: -1, side: 1 }])) },
  ];
}
