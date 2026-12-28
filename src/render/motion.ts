import { stopAtContacts } from '../sim/chainSolver';
import type { Vec } from '../sim/math';
import { contactsAt, type Box } from '../sim/room';
import { DT, GRAVITY } from '../sim/tuning';
import type { HeroView, WorldView } from '../sim/world';

/** Seconds over which a corrected hero slides to the right place. */
const SMOOTH_TIME = 0.1;
/** A hero this many metres from where its speed would have taken it was put there. */
const JUMP = 2;
/** Longest step, in metres, in which a hero that is drawn off its place is led along boxes. */
const PIECE = 0.05;
/** Distances below this, in metres, do not count. */
const NEAR = 1e-6;

/** From where a hero is to where it is drawn, and the seconds until they are the same. */
type Offset = Vec & { left: number };
const none = (): [Offset, Offset] => [
  { x: 0, y: 0, left: 0 },
  { x: 0, y: 0, left: 0 },
];

/**
 * Turns the world, which moves 60 times a second and may be corrected afterwards, into what to show in each frame.
 * Heroes are drawn ahead of the last tick by their own speed, so nothing is shown later than it could be.
 *
 * Only corrections are smoothed. The own hero needs that too, as the partner can move it over the chain. Its own buttons
 * are never guessed, so they are in no correction, and what they do shows at once.
 */
export class Motion {
  /** What is solid in that world. */
  private readonly boxesIn: (view: WorldView) => Box[];
  private last: WorldView | null = null;
  /** `ahead` of the last frame. */
  private lastAhead = 0;
  private offsets = none();
  /** How far the corrections since the last frame moved each hero, as seen from the new place. */
  private missed: [Vec, Vec] | null = null;
  private jumped = false;

  constructor(boxesIn: (view: WorldView) => Box[]) {
    this.boxesIn = boxesIn;
  }

  /** The world turned out to be not `was` but `is`, at the same tick. Call before the next `draw`. */
  correct(was: WorldView, is: WorldView): void {
    this.missed ??= [
      { x: 0, y: 0 },
      { x: 0, y: 0 },
    ];
    const boxes = [this.boxesIn(was), this.boxesIn(is)];
    for (const i of [0, 1] as const) {
      // At the moment that the last frame showed.
      const from = carryOn(was.heroes[i], was.taut, this.lastAhead, boxes[0]);
      const to = carryOn(is.heroes[i], is.taut, this.lastAhead, boxes[1]);
      if (distance(from, to) > JUMP) this.jumped = true;
      this.missed[i].x += from.x - to.x;
      this.missed[i].y += from.y - to.y;
    }
    this.last = is;
  }

  /** The world was drawn as `was` and not for a while since, and is `is` now. Slides from there, as if it was corrected. */
  goOn(was: WorldView, is: WorldView): void {
    this.missed = null;
    this.jumped = false;
    this.correct(was, is);
  }

  /** `ahead` is the time since the world's tick, in ticks. */
  draw(world: WorldView, ahead: number, dt: number): WorldView {
    for (const o of this.offsets) slide(o, dt);
    if (this.jumped || this.hasJumped(world)) {
      this.offsets = none();
    } else if (this.missed) {
      for (const i of [0, 1] as const) {
        const { x, y } = this.missed[i];
        const o = this.offsets[i];
        if (x !== 0 || y !== 0) this.offsets[i] = { x: o.x + x, y: o.y + y, left: SMOOTH_TIME };
      }
    }
    this.missed = null;
    this.jumped = false;
    this.last = world;
    this.lastAhead = ahead;

    const boxes = this.boxesIn(world);
    const shown = (i: 0 | 1): HeroView => {
      const hero = world.heroes[i];
      return { ...hero, pos: lead(carryOn(hero, world.taut, ahead, boxes), this.offsets[i], boxes) };
    };
    return { ...world, heroes: [shown(0), shown(1)] };
  }

  /** Whether the world began again, or a hero is far from where it was going when last seen. */
  private hasJumped(world: WorldView): boolean {
    const { last } = this;
    if (!last) return false;
    const ticks = world.tick - last.tick;
    if (ticks < 0) return true;
    const boxes = this.boxesIn(last);
    return world.heroes.some(({ pos }, i) => distance(pos, carryOn(last.heroes[i], last.taut, ticks, boxes)) > JUMP);
  }
}

/** Where a hero gets in that many ticks if nothing changes, without entering a box. */
function carryOn({ pos, vel, grounded, grabbing, climb }: HeroView, taut: boolean, ticks: number, boxes: Box[]): Vec {
  const at = { ...pos };
  const v = { ...vel };
  for (let left = ticks; left > 0; left--) {
    // On a taut chain the pull makes up for most of the weight, and at a wall or on the chain the hands do.
    if (!grounded && !taut && !grabbing && climb === null) v.y -= GRAVITY * DT;
    stopAtContacts(v, contactsAt(boxes, at));
    const time = Math.min(left, 1) * DT;
    at.x += v.x * time;
    at.y += v.y * time;
  }
  return at;
}

/** Where a hero gets from `from` towards `from` + `offset`: along boxes, but not into them. */
function lead(from: Vec, offset: Vec, boxes: Box[]): Vec {
  const to = { x: from.x + offset.x, y: from.y + offset.y };
  let at = from;
  let left = distance(at, to);
  while (left > NEAR) {
    const speed = Math.min(1, PIECE / left) / DT;
    const v = { x: (to.x - at.x) * speed, y: (to.y - at.y) * speed };
    stopAtContacts(v, contactsAt(boxes, at));
    const next = { x: at.x + v.x * DT, y: at.y + v.y * DT };
    const nextLeft = distance(next, to);
    // A box is in the way.
    if (nextLeft > left - NEAR) break;
    at = next;
    left = nextLeft;
  }
  return at;
}

/** Takes a hero evenly on towards where it is. */
function slide(o: Offset, dt: number): void {
  const share = o.left > dt ? 1 - dt / o.left : 0;
  o.x *= share;
  o.y *= share;
  o.left = Math.max(0, o.left - dt);
}

const distance = (a: Vec, b: Vec): number => Math.hypot(a.x - b.x, a.y - b.y);
