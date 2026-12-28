import type { Vec } from '../sim/math';
import { turned, type Box } from '../sim/room';
import { CHAIN_LENGTH, GRAVITY } from '../sim/tuning';

export const LINKS = 25;
const JOINTS = LINKS - 1;

/** Longest step of time, in seconds. */
const MAX_STEP = 1 / 120;
const MAX_FRAME = 0.1;
/** Rounds in which the joints are brought to the right distances in each step. */
const ROUNDS = 24;
/** How much of its speed a joint loses per second in the air, */
const AIR_DRAG = 0.8;
/** and how much it keeps each step while it slides along something. */
const SLIDE = 0.8;
/** Share of the way that joints too close together are pushed apart each round: links fold up more easily than they stretch. */
const UNFOLD = 0.3;
const MAX_SPEED = 25;
/** Half the thickness of the chain, in metres. */
const THICKNESS = 0.05;
/** Seconds in which the chain becomes straight when it tightens, and hangs freely again when it slackens. */
const TIGHTEN = 0.07;
const SLACKEN = 0.14;
/** An end moving further than this many metres in one update was put there. */
const JUMP = 2;
/** Seconds in which slack evens out over a bend. */
const EVEN_OUT = 0.25;
/** Steps in which a chain put somewhere comes to hang. */
const SETTLE_STEPS = 90;
const SETTLE_DRAG = 0.97;

type Joint = Vec & { vx: number; vy: number };

/** One link: its middle, the direction it points in, in radians, and its length in metres. */
export type LinkPlace = Vec & { angle: number; length: number };

/**
 * The chain as it is drawn: it hangs, sways and drags along the floor. It only follows the game and never affects it,
 * and it looks different in the two windows.
 */
export class ChainView {
  /** From 0, hanging freely, to 1, tight and straight. */
  tightness = 0;
  /** What it hangs over and lies on. */
  private boxes: Box[];
  /** From Wren to Bodkin, at even distances along the chain, without the two ends. */
  private joints: Joint[] = [];
  /** What was drawn last, and the points it had to go through. */
  private drawn: Pin[] = [];
  private pins: Pin[] = [];

  constructor(boxes: Box[] = []) {
    this.boxes = boxes;
  }

  /** How fast its links move, in m/s, on average. */
  get speed(): number {
    return this.joints.reduce((sum, { vx, vy }) => sum + Math.hypot(vx, vy), 0) / JOINTS;
  }

  /** Another chain that hangs like this one and then goes its own way. Letting one fall into place takes 5 ms. */
  copy(): ChainView {
    const copy = new ChainView(this.boxes);
    copy.tightness = this.tightness;
    copy.joints = this.joints.map((j) => ({ ...j }));
    copy.drawn = this.drawn.map((p) => ({ ...p }));
    copy.pins = this.pins.map((p) => ({ ...p }));
    return copy;
  }

  /** All of it goes along with a quarter turn of the room. */
  turn(): void {
    // Both may hold the same points.
    for (const p of new Set([...this.drawn, ...this.pins])) Object.assign(p, turned(p));
    for (const j of this.joints) {
      const { x: vx, y: vy } = turned({ x: j.vx, y: j.vy });
      Object.assign(j, turned(j), { vx, vy });
    }
  }

  /**
   * `points` are Wren, the bends in order and Bodkin; `dt` is in seconds. Returns the line the chain follows: through
   * all of `points`, with the joints between them. `boxes` are those that are solid from now on. `held` is where hero `by`
   * has a hand on the chain and hangs from it: beyond the hand it is tight, and all the slack hangs below.
   */
  update(points: Vec[], taut: boolean, dt: number, boxes = this.boxes, held: { by: 0 | 1; at: Vec } | null = null): Vec[] {
    this.boxes = boxes;
    const time = Math.min(dt, MAX_FRAME);
    const pins = held ? pinsFromHand(points, held) : pinsAlong(points);
    const { drawn } = this;
    const jumped =
      drawn.length === 0 ||
      distance(drawn[0], pins[0]) > JUMP ||
      distance(drawn[drawn.length - 1], pins[pins.length - 1]) > JUMP;
    if (!jumped && !held) this.slideOverBends(pins, time);
    this.pins = pins;

    if (jumped) {
      this.lay(pins);
      this.tightness = taut ? 1 : 0;
    } else {
      this.tightness = taut ? Math.min(1, this.tightness + time / TIGHTEN) : Math.max(0, this.tightness - time / SLACKEN);
      const steps = Math.ceil(time / MAX_STEP);
      for (let i = 0; i < steps; i++) this.step(pins, time / steps);
      // The ends have moved, even if no time has passed.
      if (steps === 0) this.keepInReach(pins);
    }
    this.drawn = this.line(pins);
    return this.drawn.map(({ x, y }) => ({ x, y }));
  }

  /**
   * Slack does not leap over a bend: a bend keeps the part of the chain that lies on it, and a new one takes the part
   * nearest to it. From there the slack evens out.
   */
  private slideOverBends(pins: Pin[], time: number): void {
    const share = 1 - Math.exp(-time / EVEN_OUT);
    for (const pin of pins.slice(1, -1)) {
      const known = this.pins.slice(1, -1).find((p) => p.x === pin.x && p.y === pin.y);
      const s = known ? known.s : nearestTo(this.drawn, pin);
      pin.s = s + (pin.s - s) * share;
    }
    // On either side there must be chain enough to reach the next point.
    for (let i = 1; i < pins.length - 1; i++) {
      pins[i].s = Math.max(pins[i].s, pins[i - 1].s + distance(pins[i - 1], pins[i]));
    }
    for (let i = pins.length - 2; i > 0; i--) {
      pins[i].s = Math.min(pins[i].s, pins[i + 1].s - distance(pins[i], pins[i + 1]));
    }
  }

  /** Puts the chain straight along the pins and lets what is too long fall. */
  private lay(pins: Pin[]): void {
    this.joints = Array.from({ length: JOINTS }, (_, i) => ({ ...placeAt(pins, along(pins, i)), vx: 0, vy: 0 }));
    for (let i = 0; i < SETTLE_STEPS; i++) {
      this.step(pins, MAX_STEP);
      for (const j of this.joints) {
        j.vx *= SETTLE_DRAG;
        j.vy *= SETTLE_DRAG;
      }
    }
  }

  private step(pins: Pin[], h: number): void {
    const { joints } = this;
    const before = joints.map(({ x, y }) => ({ x, y }));
    const drag = Math.max(0, 1 - AIR_DRAG * h);
    for (const j of joints) {
      j.vy -= GRAVITY * h;
      j.x += j.vx * drag * h;
      j.y += j.vy * drag * h;
    }

    // Each stretch between two pins hangs on its own.
    const stretches = pins.slice(1).map((end, k) => {
      const start = pins[k];
      const inside = joints.flatMap((joint, i) => {
        const s = along(pins, i);
        return s >= start.s && s < end.s ? [{ joint, s }] : [];
      });
      return { start, inside, end };
    });
    const touching = new Set<Joint>();
    for (let round = 0; round < ROUNDS; round++) {
      for (const { start, inside, end } of stretches) {
        if (inside.length === 0) continue;
        inside.forEach(({ joint, s }, i) => {
          const previous = inside[i - 1];
          if (previous) space(previous.joint, joint, s - previous.s, 0.5, i);
          else space(start, joint, s - start.s, 1, i);
        });
        const last = inside[inside.length - 1];
        space(end, last.joint, end.s - last.s, 1, inside.length);
      }
      for (const joint of joints) if (this.pushOut(joint)) touching.add(joint);
    }
    this.keepInReach(pins);

    joints.forEach((j, i) => {
      const keep = touching.has(j) ? SLIDE : 1;
      const vx = ((j.x - before[i].x) / h) * keep;
      const vy = ((j.y - before[i].y) / h) * keep;
      const slower = Math.min(1, MAX_SPEED / Math.max(MAX_SPEED, Math.hypot(vx, vy)));
      j.vx = vx * slower;
      j.vy = vy * slower;
    });
  }

  /** Moves a joint out of the box it is in, the shortest way. */
  private pushOut(joint: Joint): boolean {
    let moved = false;
    for (const b of this.boxes) {
      const x = joint.x - b.x;
      const y = joint.y - b.y;
      const outX = b.hw + THICKNESS - Math.abs(x);
      const outY = b.hh + THICKNESS - Math.abs(y);
      if (outX <= 0 || outY <= 0) continue;
      if (outX < outY) joint.x += x < 0 ? -outX : outX;
      else joint.y += y < 0 ? -outY : outY;
      moved = true;
    }
    return moved;
  }

  /**
   * No joint is further from a pin than the chain between them is long. So a chain that tightens ends up straight,
   * whatever it had caught on.
   */
  private keepInReach(pins: Pin[]): void {
    this.joints.forEach((joint, i) => {
      const s = along(pins, i);
      const k = stretchAt(pins, s);
      // Twice, as coming nearer to one pin may lead away from the other.
      for (const pin of [pins[k], pins[k + 1], pins[k], pins[k + 1]]) {
        const reach = Math.abs(s - pin.s);
        const d = distance(joint, pin);
        if (d <= reach) continue;
        joint.x = pin.x + ((joint.x - pin.x) * reach) / d;
        joint.y = pin.y + ((joint.y - pin.y) * reach) / d;
      }
    });
  }

  private line(pins: Pin[]): Pin[] {
    const line = [pins[0]];
    let next = 1;
    const passPins = (s: number): void => {
      for (; next < pins.length && pins[next].s <= s; next++) line.push(pins[next]);
    };
    this.joints.forEach((joint, i) => {
      const s = along(pins, i);
      passPins(s);
      const straight = placeAt(pins, s);
      line.push({
        x: joint.x + (straight.x - joint.x) * this.tightness,
        y: joint.y + (straight.y - joint.y) * this.tightness,
        s,
      });
    });
    passPins(Infinity);
    return line;
  }
}

/** Lays that many links end to end along a line. */
export function layLinks(line: Vec[], count: number): LinkPlace[] {
  const pins = measure(line);
  const total = pins[pins.length - 1].s;
  const links: LinkPlace[] = [];
  let from = placeAt(pins, 0);
  for (let i = 1; i <= count; i++) {
    const to = placeAt(pins, (total * i) / count);
    const length = distance(from, to);
    const angle = length > 0 ? Math.atan2(to.y - from.y, to.x - from.x) : (links[i - 2]?.angle ?? 0);
    links.push({ x: (from.x + to.x) / 2, y: (from.y + to.y) / 2, angle, length });
    from = to;
  }
  return links;
}

/** A point the chain runs through; `s` is how many metres of chain come before it. */
type Pin = Vec & { s: number };

function measure(points: Vec[]): Pin[] {
  let s = 0;
  return points.map((p, i) => ({ x: p.x, y: p.y, s: i === 0 ? 0 : (s += distance(points[i - 1], p)) }));
}

/** Shares out the whole chain over the points, any slack in proportion to the distances between them. */
function pinsAlong(points: Vec[]): Pin[] {
  const pins = measure(points);
  const total = pins[pins.length - 1].s;
  const length = Math.max(CHAIN_LENGTH, total);
  pins.forEach((pin, i) => {
    pin.s = i === pins.length - 1 ? length : total > 0 ? pin.s * (length / total) : (length * i) / (pins.length - 1);
  });
  return pins;
}

/** The same with a hand on the chain: between it and the one who holds it all the slack, and none beyond. */
function pinsFromHand(points: Vec[], { by, at }: { by: 0 | 1; at: Vec }): Pin[] {
  const pins = measure(by === 0 ? [points[0], at, ...points.slice(1)] : [...points.slice(0, -1), at, points[points.length - 1]]);
  const slack = Math.max(0, CHAIN_LENGTH - pins[pins.length - 1].s);
  for (const pin of by === 0 ? pins.slice(1) : pins.slice(-1)) pin.s += slack;
  return pins;
}

/** How many metres of chain come before the point of `line` nearest to `p`. */
function nearestTo(line: Pin[], p: Vec): number {
  let best = 0;
  let least = Infinity;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    const [x, y] = [b.x - a.x, b.y - a.y];
    const square = x * x + y * y;
    const share = square > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * x + (p.y - a.y) * y) / square)) : 0;
    const d = distance(p, { x: a.x + x * share, y: a.y + y * share });
    if (d < least) {
      least = d;
      best = a.s + (b.s - a.s) * share;
    }
  }
  return best;
}

/** Metres of chain before joint `i`. */
const along = (pins: Pin[], i: number): number => (pins[pins.length - 1].s * (i + 1)) / LINKS;

/** The pin before `s`. */
function stretchAt(pins: Pin[], s: number): number {
  let k = 0;
  while (k < pins.length - 2 && pins[k + 1].s <= s) k++;
  return k;
}

/** The point at `s` if the chain ran straight from pin to pin. */
function placeAt(pins: Pin[], s: number): Vec {
  const k = stretchAt(pins, s);
  const [a, b] = [pins[k], pins[k + 1]];
  const share = b.s > a.s ? (s - a.s) / (b.s - a.s) : 0;
  return { x: a.x + (b.x - a.x) * share, y: a.y + (b.y - a.y) * share };
}

const distance = (a: Vec, b: Vec): number => Math.hypot(a.x - b.x, a.y - b.y);

/** Brings `b` to `rest` metres from `a`. `b` does `share` of the moving, `a` what is left of it. */
function space(a: Vec, b: Vec, rest: number, share: number, i: number): void {
  let x = b.x - a.x;
  let y = b.y - a.y;
  let d = Math.hypot(x, y);
  if (d < 1e-6) {
    // In one spot: any direction will do, but not the same for all.
    x = i % 2 === 0 ? 1e-6 : -1e-6;
    y = 0;
    d = 1e-6;
  }
  const move = ((rest - d) / d) * (d < rest ? UNFOLD : 1);
  b.x += x * move * share;
  b.y += y * move * share;
  if (share === 1) return;
  a.x -= x * move * (1 - share);
  a.y -= y * move * (1 - share);
}
