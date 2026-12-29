import { Container, Graphics, Sprite } from 'pixi.js';
import type { Vec } from '../sim/math';
import { quarterTurn, turned, type Box, type Room } from '../sim/room';
import { DT } from '../sim/tuning';
import { ROLL_TIME } from './camera';
import { clamp, PX } from './look';
import { COLOR, mix, moodOf, noiseFrom, seedOf } from './palette';
import { lightTexture, part } from './paint';

/** The stones right at an edge have at least this much of their colour, the rest is ink: `palette.test.ts` counts on it. */
const EDGE = 0.86;

/** Height of a course of stones, in metres. */
const COURSE = 0.34;
/** So deep into the stone single ones can be told apart. Further in, all is ink. */
const SEEN = 1.15;
/** The courses begin this deep, behind the stones along the edges. */
const BEHIND = 0.2;
/** Up to this height a room that is not tall has lanterns on its walls, and so many in all. */
const LAMP_HEIGHT = 7;
const MOST_LAMPS = { usual: 7, tall: 20 };
/** Metres between two lanterns, at least, and how far the light of one reaches. */
const LANTERNS_APART = 4.2;
export const LANTERN_REACH = 3.4;
/** Nothing of the stone is drawn further than this outside its true edge. */
const UNEVEN = 0.025;

/** A part of an outer edge: `at` is its height, or its x for the sides. */
export type Edge = { side: 'top' | 'bottom' | 'left' | 'right'; at: number; from: number; to: number };
type Lantern = Vec & { kind: 'hangs' | 'wall' | 'post'; facing: -1 | 1; drop: number };

/** What of the boxes' edges is not covered by other boxes: the outline of all of them together. */
export function edgesOf(boxes: Box[]): Edge[] {
  const tiny = 1e-4;
  return boxes.flatMap((b, i) =>
    (['top', 'bottom', 'left', 'right'] as const).flatMap((side) => {
      const flat = side === 'top' || side === 'bottom';
      const out = side === 'top' || side === 'right' ? 1 : -1;
      const at = (o: Box, way: number): number => (flat ? o.y + way * o.hh : o.x + way * o.hw);
      const ends = (o: Box): [number, number] => (flat ? [o.x - o.hw, o.x + o.hw] : [o.y - o.hh, o.y + o.hh]);
      const edge = at(b, out);
      let left = [ends(b)];
      boxes.forEach((o, k) => {
        if (k === i) return;
        const covers = at(o, -1) < edge + out * tiny && at(o, 1) > edge + out * tiny;
        const isTwin = k < i && Math.abs(at(o, out) - edge) < tiny;
        if (!covers && !isTwin) return;
        const [from, to] = ends(o);
        left = left.flatMap(([a, z]): [number, number][] => [[a, Math.min(z, from)], [Math.max(a, to), z]]).filter(([a, z]) => z - a > tiny);
      });
      return left.map(([from, to]) => ({ side, at: edge, from, to }));
    }),
  );
}

/** The room as it was before it was ever turned. */
function upright(room: Room): Room {
  let back = room;
  for (let i = room.turns ?? 0; i > 0 && i < 4; i++) back = quarterTurn(back);
  return back;
}

/**
 * How room `n` is decorated: as it was when it still stood, turned `turns` quarters with it. One that a tower fell into has
 * all from the room that this tower was, so that nothing changes its place as it falls. `noise` goes on for the stones.
 */
export function decorOf(rooms: Room[], n: number) {
  const room = rooms[n];
  const stood = upright(rooms[n - 1]?.topples ? rooms[n - 1] : room);
  const turns = room.turns ?? 0;
  const noise = noiseFrom(seedOf(stood.name));
  const edges = edgesOf(stood.boxes);
  const lanterns = placeLanterns(stood, edges, noise);
  const places = lanterns.map((l) => {
    let at: Vec = l;
    for (let i = 0; i < turns; i++) at = turned(at);
    return { x: at.x, y: at.y };
  });
  return { stood, turns, noise, edges, lanterns, places };
}

/** The masonry of one room, its lanterns and what grows on it. All but the light stands still, and is made only once. */
export class StoneArt {
  /** Behind everything that moves. */
  readonly behind = new Container();
  readonly front = new Container();
  /** Added to all that lies under it. */
  readonly light = new Container();
  /** Where the lanterns are. */
  readonly lanterns: Vec[];
  /** The light on the edges that are up now, and in a room that fell, on those that were up before. */
  private readonly rims: { now: Graphics; before: Graphics | null };
  private readonly pools: { shape: Sprite; phase: number; alpha: number }[];
  private time = 0;

  constructor(rooms: Room[], n: number) {
    const { stood, turns, noise, edges, lanterns, places } = decorOf(rooms, n);
    const rotation = (turns * Math.PI) / 2;
    this.lanterns = places;

    const growing = new Container({ rotation });
    growing.addChild(ivy(edges, noise), ...lanterns.map(drawLantern));
    this.behind.addChild(growing);

    // All of it lies on its side in a turned room. Only the light comes over to the edges that are up now.
    const stone = new Container({ rotation });
    const { stone: color, rim } = moodOf(stood.name);
    const stones = masonry(stood.boxes, edges, color, noise);
    const light = rims(edges, lanterns, rim, noise);
    stone.addChild(stones, light, moss(edges, noise));
    this.front.addChild(stone);
    this.rims = { now: light, before: null };
    if (turns > 0) {
      this.rims = { now: rims(edgesOf(rooms[n].boxes), places, rim, noise), before: light };
      this.front.addChild(this.rims.now);
    }

    this.pools = this.lanterns.flatMap(({ x, y }, i) =>
      [
        { size: 2 * LANTERN_REACH, alpha: 0.5 },
        { size: 1.1, alpha: 0.75 },
      ].map(({ size, alpha }) => {
        const shape = new Sprite({ texture: lightTexture(), anchor: 0.5, tint: COLOR.glow, blendMode: 'add', alpha });
        shape.position.set(x * PX, -y * PX);
        shape.setSize(size * PX);
        this.light.addChild(shape);
        return { shape, alpha, phase: i * 2.4 };
      }),
    );
  }

  /** `turned` is how many ticks ago the tower fell. */
  draw(dt: number, turned: number): void {
    const { now, before } = this.rims;
    if (before) {
      now.alpha = clamp((turned * DT) / ROLL_TIME, 0, 1);
      before.alpha = 1 - now.alpha;
    }
    this.time += dt;
    const t = this.time;
    for (const { shape, phase, alpha } of this.pools) {
      const flicker = Math.sin(t * 7 + phase) * 0.4 + Math.sin(t * 11.3 + phase * 3) * 0.35 + Math.sin(t * 2.1 + phase) * 0.6;
      shape.alpha = alpha + 0.045 * flicker;
    }
  }
}

const inside = (boxes: Box[], x: number, y: number): boolean => boxes.some((b) => Math.abs(b.x - x) < b.hw && Math.abs(b.y - y) < b.hh);
const isFree = (room: Room, x0: number, x1: number, y0: number, y1: number): boolean =>
  ![...room.boxes, ...room.ghosts, ...room.cracked, ...(room.bell ? [room.bell.clapper] : [])].some(
    (b) => b.x + b.hw > x0 && b.x - b.hw < x1 && b.y + b.hh > y0 && b.y - b.hh < y1,
  );

/** On walls, under ledges and on wide floors, never close together, and not where the way out has its own. */
function placeLanterns(room: Room, edges: Edge[], noise: () => number): Lantern[] {
  const spots: (Lantern & { worth: number })[] = [];
  const low = Math.min(...room.spawns.map((s) => s.y)) - 3.5;
  // Not on the outside of the tower.
  const outer = [Math.min(...room.boxes.map((b) => b.x - b.hw)), Math.max(...room.boxes.map((b) => b.x + b.hw))];
  for (const { side, at, from, to } of edges) {
    if (side === 'top') {
      if (to - from < 1.8 || at < low) continue;
      for (const share of [0.2, 0.5, 0.8]) {
        const x = from + (to - from) * share;
        const facing = noise() < 0.5 ? -1 : 1;
        if (isFree(room, x - 0.5, x + 0.5, at + 0.05, at + 2.2)) {
          spots.push({ kind: 'post', x: x + facing * 0.32, y: at + 1.42, facing, drop: 1.42, worth: 0.5 + noise() });
        }
      }
    } else if (side === 'bottom') {
      if (to - from < 0.9 || at < low + 1.5) continue;
      const x = from + (to - from) * (0.3 + 0.4 * noise());
      const drop = 0.45 + 0.35 * noise();
      if (isFree(room, x - 0.3, x + 0.3, at - drop - 1.6, at - 0.05)) spots.push({ kind: 'hangs', x, y: at - drop, facing: 1, drop, worth: 1 + noise() });
    } else if (!outer.includes(at)) {
      const way = side === 'right' ? 1 : -1;
      for (let y = Math.max(from, low) + 2.1; y < Math.min(to, room.tall ? Infinity : LAMP_HEIGHT) - 0.5; y += 2.6) {
        const [near, far] = [at + way * 0.05, at + way];
        if (isFree(room, Math.min(near, far), Math.max(near, far), y - 0.6, y + 0.5)) {
          spots.push({ kind: 'wall', x: at + way * 0.36, y, facing: way, drop: 0, worth: 0.7 + noise() });
        }
      }
    }
  }
  const chosen: Lantern[] = [];
  for (const spot of spots.sort((a, b) => b.worth - a.worth)) {
    if (chosen.length >= (room.tall ? MOST_LAMPS.tall : MOST_LAMPS.usual)) break;
    if ([...chosen, room.exit].every((o) => Math.hypot(o.x - spot.x, o.y - spot.y) > LANTERNS_APART)) chosen.push(spot);
  }
  return chosen;
}

function drawLantern({ x, y, kind, facing, drop }: Lantern): Container {
  const shape = new Container({ x: x * PX, y: -y * PX });
  const iron = new Graphics();
  if (kind === 'hangs') {
    iron.moveTo(0, -drop * PX).lineTo(0, -14).stroke({ width: 3, color: COLOR.ink });
  } else if (kind === 'wall') {
    const from = -facing * 36;
    iron.moveTo(from, 16).quadraticCurveTo(from * 0.9, -26, 0, -24).lineTo(0, -14).stroke({ width: 5, color: COLOR.ink, cap: 'round' });
    iron.moveTo(from, -20).lineTo(from * 0.5, -23).stroke({ width: 4, color: COLOR.ink });
  } else {
    // A crooked post, with the lantern on its arm.
    const [foot, ground] = [-facing * 32, drop * PX];
    iron
      .moveTo(foot, ground)
      .bezierCurveTo(foot + facing * 9, ground * 0.6, foot - facing * 10, ground * 0.2, foot, -20)
      .quadraticCurveTo(foot + facing * 6, -36, 0, -30)
      .lineTo(0, -14)
      .stroke({ width: 6, color: COLOR.ink, cap: 'round', join: 'round' });
    iron.poly([foot - 10, ground + 2, foot + 10, ground + 2, foot + 4, ground - 12, foot - 4, ground - 12]).fill(COLOR.ink);
  }
  shape.addChild(iron, lanternSprite());
  return shape;
}

/** Glass and iron, 34 high, hanging from its ring at the top; the flame is at 0, 0. */
export const lanternSprite = (): Sprite =>
  part('lantern', 32, 48, 16, 24, (c) => {
    const fall = c.createRadialGradient(0, 2, 1, 0, 2, 14);
    fall.addColorStop(0, '#fffbe6');
    fall.addColorStop(0.45, '#ffd877');
    fall.addColorStop(1, '#f08c2c');
    c.fillStyle = fall;
    c.strokeStyle = '#0b1019';
    c.lineWidth = 2.6;
    c.beginPath();
    c.moveTo(-7, -9);
    c.lineTo(7, -9);
    c.lineTo(9.5, 12);
    c.lineTo(-9.5, 12);
    c.closePath();
    c.fill();
    c.stroke();
    c.lineWidth = 1.4;
    c.beginPath();
    c.moveTo(-2.4, -9);
    c.lineTo(-3.2, 12);
    c.moveTo(2.4, -9);
    c.lineTo(3.2, 12);
    c.stroke();
    c.fillStyle = '#0b1019';
    c.beginPath();
    c.moveTo(-10.5, -8);
    c.quadraticCurveTo(-2, -11, 0, -18);
    c.quadraticCurveTo(2, -11, 10.5, -8);
    c.closePath();
    c.fill();
    c.fillRect(-11, 11, 22, 4);
    c.lineWidth = 2;
    c.beginPath();
    c.arc(0, -19, 2.6, 0, 7);
    c.stroke();
  }, 4);

/** Colours that some stones have a little of: rust, moss and dusk. */
const TOUCHES = [0x9a6a4a, 0x5f7f5a, 0x5a6a94, 0xa8a090];

/** Ink, with stones along its edges, as if painted with a wet brush: a lighter top, a darker foot, and a line of ink around. */
function masonry(boxes: Box[], edges: Edge[], color: number, noise: () => number): Graphics {
  const g = new Graphics();
  const rect = (b: Box): Graphics => g.rect((b.x - b.hw) * PX, -(b.y + b.hh) * PX, b.hw * 2 * PX, b.hh * 2 * PX);
  // The line around all of it, first, so that boxes which touch look like one.
  for (const b of boxes) rect(b).stroke({ width: 7, color: COLOR.ink, join: 'round' });
  for (const b of boxes) rect(b);
  g.fill(COLOR.ink);

  const stone = (x0: number, x1: number, y0: number, y1: number, shows: number): void => {
    const [w, h] = [x1 - x0, y1 - y0];
    if (w < 0.04 || h < 0.04) return;
    const own = mix(color, TOUCHES[Math.floor(noise() * TOUCHES.length)], noise() ** 2 * 0.32);
    const base = mix(COLOR.ink, own, shows);
    const c = Math.min(0.045, w / 4, h / 4);
    const off = (): number => (noise() - 0.5) * 0.022;
    const corners = [x0 + c, y1, x1 - c + off(), y1, x1, y1 - c, x1, y0 + c + off(), x1 - c, y0, x0 + c + off(), y0, x0, y0 + c, x0, y1 - c + off()];
    g.poly(corners.map((n, i) => (i % 2 ? -n : n) * PX)).fill(base);
    // Light from above, and shade below.
    const [dx, dy] = [c * 0.9, Math.min(0.07, h * 0.28)];
    g.poly([x0 + dx, y1 - 0.012, x1 - dx, y1 - 0.012, x1 - dx - w * 0.2 * noise(), y1 - dy, x0 + dx + w * 0.25 * noise(), y1 - dy * 0.7].map((n, i) => (i % 2 ? -n : n) * PX)).fill({ color: mix(base, 0xffffff, 0.3), alpha: 0.55 });
    g.poly([x0 + dx, y0 + 0.01, x1 - dx, y0 + 0.01, x1 - 0.012, y0 + dy * 1.5, x0 + dx + w * 0.4 * noise(), y0 + dy * 0.8].map((n, i) => (i % 2 ? -n : n) * PX)).fill({ color: COLOR.ink, alpha: 0.3 });
    // A dry stroke across it.
    if (w > 0.25 && h > 0.15 && noise() < 0.6) {
      const [sx, sy] = [x0 + w * (0.15 + 0.3 * noise()), y0 + h * (0.35 + 0.3 * noise())];
      g.moveTo(sx * PX, -sy * PX).lineTo((sx + w * 0.35) * PX, -(sy + 0.02) * PX).stroke({ width: 4, color: mix(base, noise() < 0.5 ? 0xffffff : COLOR.ink, 0.22), alpha: 0.6, cap: 'round' });
    }
  };

  // Courses behind them, that fade into the dark. They are cut to fit in between those along the edges.
  const [bottom, top] = [Math.min(...boxes.map((b) => b.y - b.hh)), Math.max(...boxes.map((b) => b.y + b.hh))];
  for (let y = Math.max(bottom, -40); y < top; y += COURSE) {
    const middle = y + COURSE / 2;
    for (const [a, z] of joined(boxes.filter((b) => b.y - b.hh <= middle && b.y + b.hh >= middle).map((b): [number, number] => [b.x - b.hw, b.x + b.hw]))) {
      for (let x = Math.max(a, -60) - noise() * 0.4; x < Math.min(z, 200); ) {
        const w = 0.35 + noise() * 0.55;
        let [x0, x1, y0, y1] = [x + 0.015, x + w - 0.015, y + 0.015, y + COURSE - 0.015];
        x += w;
        const light = noise();
        const near = edges.filter((e) => boxGap(e, x0, x1, y0, y1) < SEEN);
        for (const { side, at, from, to } of near) {
          const [low, high] = side === 'top' || side === 'bottom' ? [x0, x1] : [y0, y1];
          if (high <= from + 0.02 || low >= to - 0.02) continue;
          if (side === 'top' && at > y0) y1 = Math.min(y1, at - BEHIND);
          if (side === 'bottom' && at < y1) y0 = Math.max(y0, at + BEHIND);
          if (side === 'right' && at > x0) x1 = Math.min(x1, at - BEHIND);
          if (side === 'left' && at < x1) x0 = Math.max(x0, at + BEHIND);
        }
        if (x1 - x0 < 0.07 || y1 - y0 < 0.05) continue;
        const shows = 1 - (Math.min(SEEN, ...near.map((e) => boxGap(e, x0, x1, y0, y1))) - 0.2) / SEEN;
        if (shows <= 0.2) continue;
        stone(x0, x1, y0, y1, 0.62 * Math.min(1, shows) ** 1.5 * (0.65 + 0.35 * light));
        if (light > 0.86 && shows > 0.5 && x1 - x0 > 0.35 && y1 - y0 > 0.3) crack(g, { x: (x0 + x1) / 2, y: (y0 + y1) / 2 }, noise);
      }
    }
  }

  // Along all the edges. Those on top go over the ones at the sides.
  const inkLine = 0.012;
  const isTop = ({ side }: Edge): boolean => side === 'top';
  for (const { side, at, from, to } of edges.toSorted((a, b) => Number(isTop(a)) - Number(isTop(b)))) {
    const out = side === 'top' || side === 'right' ? 1 : -1;
    const flat = side === 'top' || side === 'bottom';
    for (let s = from; s < to - 0.03; ) {
      const w = 0.32 + noise() * 0.5;
      const end = to - s - w < 0.22 ? to : s + w;
      let deep = side === 'top' ? 0.19 + noise() * 0.05 : 0.17 + noise() * 0.12;
      const half = (s + end) / 2;
      // In a thin wall the stones of both sides meet in the middle.
      while (deep > 0.08 && !inside(boxes, flat ? half : at - 2 * out * deep, flat ? at - 2 * out * deep : half)) deep -= 0.02;
      const [a, z] = [at - out * deep, at + out * noise() * UNEVEN * 0.6];
      const shows = EDGE + (1 - EDGE) * noise();
      if (flat) stone(s + inkLine, end - inkLine, Math.min(a, z), Math.max(a, z), shows);
      else stone(Math.min(a, z), Math.max(a, z), s + inkLine, end - inkLine, shows);
      s = end;
    }
  }
  return g;
}

/** How far a stone is from an edge. */
function boxGap({ side, at, from, to }: Edge, x0: number, x1: number, y0: number, y1: number): number {
  const flat = side === 'top' || side === 'bottom';
  const [a0, a1, b0, b1] = flat ? [x0, x1, y0, y1] : [y0, y1, x0, x1];
  return Math.hypot(Math.max(0, from - a1, a0 - to), Math.max(0, b0 - at, at - b1));
}

function crack(g: Graphics, { x, y }: Vec, noise: () => number): void {
  let at = { x: x - 0.12, y: y + 0.15 };
  g.moveTo(at.x * PX, -at.y * PX);
  for (let i = 0; i < 4; i++) {
    at = { x: at.x + 0.12 * noise() - 0.01, y: at.y - 0.11 * noise() - 0.02 };
    g.lineTo(at.x * PX, -at.y * PX);
  }
  g.stroke({ width: 2.5, color: COLOR.ink });
}

function joined(spans: [number, number][]): [number, number][] {
  const all: [number, number][] = [];
  for (const [a, z] of spans.sort((s, t) => s[0] - t[0])) {
    const last = all.at(-1);
    if (last && a <= last[1] + 1e-4) last[1] = Math.max(last[1], z);
    else all.push([a, z]);
  }
  return all;
}

/** Light on the edges: the brightest where one can stand, warm near the lanterns. */
function rims(edges: Edge[], lanterns: Vec[], rim: number, noise: () => number): Graphics {
  const g = new Graphics();
  for (const { side, at, from, to } of edges) {
    if (side === 'bottom') continue;
    const isTop = side === 'top';
    const out = side === 'left' ? -1 : 1;
    const steps = Math.max(1, Math.round((to - from) / 0.35));
    const wobble = (): number => at + out * noise() * UNEVEN * 0.7;
    let was = wobble();
    for (let i = 0; i < steps; i++) {
      const [a, z] = [from + ((to - from) * i) / steps, from + ((to - from) * (i + 1)) / steps];
      const next = wobble();
      const [p, q] = isTop ? [{ x: a, y: was }, { x: z, y: next }] : [{ x: was, y: a }, { x: next, y: z }];
      const middle = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
      const near = Math.max(0, ...lanterns.map((l) => 1 - Math.hypot(l.x - middle.x, l.y - middle.y) / LANTERN_REACH));
      const color = mix(rim, COLOR.lamp, clamp(near * 1.3, 0, 0.8));
      const alpha = isTop ? 1 : clamp(0.12 + near * 0.55, 0, 0.5);
      g.moveTo(p.x * PX, -p.y * PX).lineTo(q.x * PX, -q.y * PX).stroke({ width: isTop ? 6.5 : 2.5, color, alpha, cap: 'round' });
      was = next;
    }
  }
  return g;
}

/** Moss hangs over some edges, with a few blades of grass that are too low to be taken for a step. */
function moss(edges: Edge[], noise: () => number): Graphics {
  const g = new Graphics();
  for (const { side, at, from, to } of edges) {
    if (side !== 'top' || to - from < 0.5) continue;
    for (let x = from + noise() * 2; x < to - 0.3; x += 1.4 + noise() * 3) {
      const end = Math.min(to - 0.02, x + 0.4 + noise() * 0.9);
      // Two coats, the lighter one shorter.
      for (const [color, long, lift] of [[COLOR.mossDeep, 1, 0], [COLOR.moss, 0.5, 0.01]]) {
        const line: number[] = [x * PX, -(at + lift) * PX];
        for (let s = x; s < end; s += 0.045 + 0.04 * noise()) {
          const fade = Math.min(1, (s - x) / 0.22, (end - s) / 0.22);
          line.push(s * PX, -(at - 0.02 - fade * long * (0.035 + 0.14 * noise() ** 1.5)) * PX);
        }
        line.push(end * PX, -(at + lift) * PX);
        g.poly(line).fill(color);
      }
      for (let s = x + 0.04; s < end; s += 0.03 + noise() * 0.09) {
        g.moveTo(s * PX, -at * PX).lineTo((s + (noise() - 0.5) * 0.05) * PX, -(at + 0.015 + 0.055 * noise()) * PX);
      }
      g.stroke({ width: 1.5, color: mix(COLOR.moss, 0xd8d890, 0.25), cap: 'round' });
    }
  }
  return g;
}

/** Thin strands with leaves, under the ledges. */
function ivy(edges: Edge[], noise: () => number): Graphics {
  const g = new Graphics();
  for (const { side, at, from, to } of edges) {
    if (side !== 'bottom') continue;
    for (let x = from + 0.1 + noise() * 0.5; x < to - 0.08; x += 0.25 + noise() * 1.1) {
      if (noise() < 0.35) continue;
      const long = 0.2 + noise() ** 2 * 1.1;
      const sway = (noise() - 0.5) * 0.3;
      g.moveTo(x * PX, -at * PX)
        .quadraticCurveTo((x + sway) * PX, -(at - long / 2) * PX, (x + sway * 0.4) * PX, -(at - long) * PX)
        .stroke({ width: 2.5, color: COLOR.ink });
      for (let s = 0.06; s < long; s += 0.09) {
        const u = s / long;
        const r = 5.5 * (1 - 0.5 * u);
        const way = Math.round(s / 0.09) % 2 ? r : -r;
        const [lx, ly] = [(x + sway * 2 * u * (1 - u) + sway * 0.4 * u * u) * PX + way, -(at - s) * PX];
        g.poly([lx - way, ly, lx, ly - r * 0.7, lx + way, ly + 2, lx, ly + r * 0.8]);
      }
      g.fill(noise() < 0.5 ? COLOR.ink : mix(COLOR.ink, COLOR.mossDeep, 0.55));
    }
  }
  return g;
}
