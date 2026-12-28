import { Btn, type Buttons } from '../../src/sim/buttons';
import type { Room } from '../../src/sim/room';
import { AIR_ACCEL, GROUND_ACCEL, RESET_TICKS } from '../../src/sim/tuning';
import { SimWorld, type HeroView, type WorldView } from '../../src/sim/world';
import type { Script } from './search';

/** The words in which a solution is written: what each hero does, one thing after another, going by what they see. */

const { Left, Right, Jump, Brace, Tug, Skill, Grab, Reset } = Btn;

/**
 * What a hero does. Asked in each step, `t` steps after it began, for the buttons to hold and whether it is done. What is
 * done is held on to for as long as the other hero is not.
 */
export type Act = (me: HeroView, t: number, view: WorldView) => { press: Buttons; done: boolean };
/** What Wren and Bodkin do at the same time. The next step begins once both are done. */
export type Step = [wren: Act, bodkin: Act];

/** Where a hero stands: between `left` and `right`, with the feet at `y`, or anywhere from there up to `top`. Or `hangs`. */
export type Spot = { left: number; right: number; y: number; top: number; hangs?: true };
export const on = (left: number, right: number, y: number, top = y): Spot => ({ left, right, y, top });
/** Hangs from the partner, nearly at rest, with the feet no higher than `top`. */
export const hanging = (left: number, right: number, top: number): Spot => ({ left, right, y: -Infinity, top, hangs: true });
/** The steps of a stair, from the lowest up: the middle of each and its height. */
export type Stair = [x: number, y: number][];
/**
 * A part of a solution. It works from wherever both stand in `from`, so it can be tried again after a fall. Of all that
 * could begin, the last in the list does: it is the furthest on.
 */
export type Leg = {
  name: string;
  from: [wren: Spot, bodkin: Spot];
  /** If there is this, it alone says whether the part can begin, and not `from`. */
  when?: (view: WorldView) => boolean;
  steps: Step[];
};

/** The same with the heroes in each other's place, for where it does not matter who is who. */
export const swapped = ({ name, from, steps }: Leg): Leg => ({
  name: `${name}, the other way round`,
  from: [from[1], from[0]],
  steps: steps.map(([wren, bodkin]): Step => [bodkin, wren]),
});

export const towards = (way: number): Buttons => (way > 0 ? Right : way < 0 ? Left : 0);
const isStill = ({ grounded, vel }: HeroView): boolean => grounded && Math.abs(vel.x) < 0.3;
/** Steers so as to come to a stop at `x`: lets go in time. */
function steer({ pos, vel, grounded }: HeroView, x: number): Buttons {
  const way = x - pos.x;
  const stop = (vel.x * vel.x) / (2 * (grounded ? GROUND_ACCEL : AIR_ACCEL));
  return Math.abs(way) < 0.08 || (vel.x * way > 0 && Math.abs(way) <= stop) ? 0 : towards(way);
}

/** Stands and waits. */
export const wait: Act = (me) => ({ press: 0, done: isStill(me) });
/** Lets go of everything, whatever comes of it. */
export const letGo: Act = () => ({ press: 0, done: true });
/** The same to the end of the room. */
export const stay: Act = () => ({ press: 0, done: false });
/** For so many steps, whatever else is done. */
export const pause = (steps: number): Act => (_, t) => ({ press: 0, done: t >= steps });

/** Goes to `x` on the same floor and stops there. */
export const walk = (x: number): Act => (me) => ({ press: steer(me, x), done: isStill(me) && Math.abs(x - me.pos.x) < 0.15 });

/** Jumps from where the hero stands, or from `at` in full run, and comes down at `x`. */
export function jump(x: number, at?: number): Act {
  let left = -1;
  return (me, t) => {
    if (t === 0) left = -1;
    const isThere = at === undefined || (me.pos.x - at) * (x - at) >= 0;
    if (left < 0 && me.grounded && isThere) left = t;
    if (left < 0) return { press: towards(at! - me.pos.x), done: false };
    const isDown = t > left + 5 && me.grounded;
    return { press: steer(me, x) | (t - left < 15 && !isDown ? Jump : 0), done: isDown && isStill(me) && Math.abs(x - me.pos.x) < 0.3 };
  };
}

/** Runs that way, over the edge, until the feet have left the floor. */
export const runOff = (way: -1 | 1): Act => (me, t) => ({ press: towards(way), done: t > 5 && !me.grounded });

/** Holds on with the feet, once on the ground. */
export const brace: Act = (me) => ({ press: Brace, done: me.bracing });

/** Hangs on the chain and pumps, until standing on the other side, which begins at `far` on the side `way`. */
export function swing(far: number, way: -1 | 1 = 1): Act {
  let stood = 0;
  return (me, t) => {
    const isOver = me.grounded && (me.pos.x - far) * way > -0.25;
    stood = isOver && t > 0 ? stood + 1 : 0;
    // Whoever hangs still has to begin somewhere.
    return { press: towards(isOver || t < 20 || Math.abs(me.vel.x) < 0.05 ? way : me.vel.x), done: stood > 10 };
  };
}

/** Hangs on one side of a bell and pushes the way that it goes, to the end of the room. */
export const ring: Act = (_, __, { bell }) => ({ press: towards(bell!.way || 1), done: false });

/** Goes up a stair, or a slope, with a jump for each step named, to the last one. */
export const upStairs = (stair: Stair): Act => (me, t, view) => {
  const next = stair.find(([, y]) => me.pos.y - 0.5 < y - 0.1);
  if (!next) return walk(stair[stair.length - 1][0])(me, 0, view);
  // Off the wall of the next step first, if the feet are not yet as high. Now and then the key is let go: a jump needs a new press.
  const jumps = t % 10 === 0 ? 0 : Jump;
  return { press: me.grounded || me.vel.y > 0 ? jumps | (me.grounded ? 0 : towards(next[0] - me.pos.x)) : steer(me, next[0]), done: false };
};

/** Up a stair that turns back on itself: to each step from the one before it, and at the end to the place `x` on the last. */
export function zigzag(stair: Stair, x: number): Act {
  let at = -1;
  return (me, t, view) => {
    const feet = me.pos.y - 0.5;
    if (me.grounded) at = stair.findLastIndex(([, y]) => Math.abs(feet - y) < 0.1);
    if (at === stair.length - 1) return walk(x)(me, 0, view);
    const [next, y] = stair[at + 1];
    // Off the wall of the next step until the feet are as high; the last has a gap before it.
    if (me.grounded) return { press: t % 10 === 0 ? 0 : Jump, done: false };
    return { press: (me.vel.y > 0 ? Jump : 0) | (feet > y - 0.3 || at + 2 === stair.length ? steer(me, next) : 0), done: false };
  };
}

/** Climbs up the chain, from hanging or with a jump first, until standing with the feet at `y`. */
export const climb = (y: number): Act => (me) => {
  const isUp = me.grounded && me.pos.y - 0.5 > y - 0.2;
  return { press: isUp ? 0 : me.grounded ? Jump : Tug, done: isUp && isStill(me) };
};

/** Hangs beside a wall on the side `way` and gets over it: holds on, hops, holds on again, until the feet are at `y`. */
export const clamber = (way: -1 | 1, y: number): Act => (me, t) => {
  const isUp = me.grounded && me.pos.y - 0.5 > y - 0.1;
  return { press: isUp ? 0 : towards(way) | (me.grabbing && t % 10 === 0 ? Jump : Grab), done: isUp };
};

/** With the skill held all the while: heavy, or with the lantern up. */
export const heavy = (act: Act = letGo): Act => withSkill(act);
export const glow = (act: Act = letGo): Act => withSkill(act);
const withSkill = (act: Act): Act => (me, t, view) => {
  const { press, done } = act(me, t, view);
  return { press: press | Skill, done };
};

/** Goes on with it until this is so. */
export const until = (act: Act, isSo: (me: HeroView, view: WorldView) => boolean): Act => (me, t, view) => ({
  press: act(me, t, view).press,
  done: isSo(me, view),
});

const isIn = ({ grounded, pos, vel }: HeroView, { left, right, y, top, hangs }: Spot): boolean =>
  (hangs ? !grounded && Math.hypot(vel.x, vel.y) < 1 : grounded) &&
  pos.x > left && pos.x < right && pos.y - 0.5 > y - 0.1 && pos.y - 0.5 < top + 0.1;
/** Whether this part can begin. Whoever hangs does so on a taut chain: otherwise it is a fall. */
export const canBegin = (view: WorldView, { from, when }: Leg): boolean => (when ? when(view) : isFrom(view, from));
const isFrom = ({ heroes, taut }: WorldView, from: Leg['from']): boolean =>
  heroes.every((h, i) => isIn(h, from[i])) && (taut || from.every((spot) => !spot.hangs));

/** Longest that a step may take, and that two who have fallen are left to come to rest. */
const LONGEST_STEP = 900;
const LONGEST_REST = 180;

/** The leg that is next from here; undefined if there is none. */
export const legAt = (view: WorldView, legs: Leg[]): Leg | undefined => legs.findLast((leg) => canBegin(view, leg));

/**
 * Two players who know the way. They go by what they see, so they may see it late, and they start a part of the way again
 * after a fall. If nothing is left to try from where they are, both hold Reset.
 */
export class Pair {
  /** What went as planned: the legs that were begun, and the tick at which each did. */
  readonly begun: { leg: Leg; at: number }[] = [];
  /** What did not, and why. */
  readonly trouble: string[] = [];
  private readonly legs: Leg[];
  private leg: Leg | undefined;
  private step = 0;
  private since: number;

  /** `tick` is the one that the world is at. */
  constructor(legs: Leg[], tick = 0) {
    this.legs = legs;
    this.since = tick;
  }

  press(view: WorldView): [Buttons, Buttons] {
    for (;;) {
      if (!this.leg) {
        this.leg = legAt(view, this.legs);
        if (!this.leg) return this.lost(view);
        this.begun.push({ leg: this.leg, at: view.tick });
        this.go(0, view);
      }
      const { name, steps } = this.leg;
      const t = view.tick - this.since;
      const [wren, bodkin] = steps[this.step].map((act, i) => act(view.heroes[i], t, view));
      if (t > LONGEST_STEP) this.giveUp(`"${name}" is stuck in step ${this.step + 1}: ${where(view)}`, view);
      else if (t === 0 || !wren.done || !bodkin.done) return [wren.press, bodkin.press];
      else if (this.step + 1 < steps.length) this.go(this.step + 1, view);
      else this.leg = undefined;
      if (!this.leg) this.since = view.tick;
    }
  }

  private go(step: number, view: WorldView): void {
    this.step = step;
    this.since = view.tick;
  }

  private giveUp(why: string, view: WorldView): void {
    this.trouble.push(why);
    this.leg = undefined;
    this.since = view.tick;
  }

  /** Lets go until both have come to rest. If they stand where no leg begins, they go back. */
  private lost(view: WorldView): [Buttons, Buttons] {
    const waited = view.tick - this.since;
    if (waited === LONGEST_REST) this.trouble.push(`nothing to go on with: ${where(view)}`);
    return waited % (LONGEST_REST + RESET_TICKS) < LONGEST_REST ? [0, 0] : [Reset, Reset];
  }
}

export const where = ({ heroes }: WorldView): string =>
  heroes.map(({ pos, grounded }, i) => `${i === 0 ? 'Wren' : 'Bodkin'} ${grounded ? 'stands' : 'is in the air'} at ${pos.x.toFixed(2)}, ${pos.y.toFixed(2)}`).join('; ');

/** What was pressed until the room was done, and when each leg began, in steps from the start of the script. */
export type Played = { script: Script; legs: { leg: Leg; at: number }[] };

/** Plays the room to its end from wherever both stand. Throws at the first thing that does not go as planned. */
export function follow(world: SimWorld, legs: Leg[], press: (buttons: Buttons, me: HeroView) => Buttons = (buttons) => buttons): Played {
  const { room, tick } = world.view();
  const pair = new Pair(legs, tick);
  const script: Script = [];
  for (let view = world.view(); view.room === room && !view.finished; view = world.view()) {
    const [wren, bodkin] = pair.press(view);
    const buttons: [Buttons, Buttons] = [press(wren, view.heroes[0]), press(bodkin, view.heroes[1])];
    const again = pair.begun.length - new Set(pair.begun.map(({ leg }) => leg)).size;
    if (again > 0) throw new Error(`"${pair.begun.at(-1)!.leg.name}" for the second time: ${where(view)}`);
    if (pair.trouble.length > 0) throw new Error(pair.trouble[0]);
    script.push(buttons);
    world.step(buttons);
  }
  return { script, legs: pair.begun.map(({ leg, at }) => ({ leg, at: at - tick })) };
}

/** Steps after which heroes who press nothing stand still at the start of a room. */
export const SETTLED = 20;

/** The recorded solution of a room: what both press, step by step, from its start until it is done. */
export function record(room: Room, legs: Leg[]): Played {
  const world = new SimWorld([room]);
  try {
    const still: Script = Array.from({ length: SETTLED }, () => [0, 0]);
    for (const buttons of still) world.step(buttons);
    const played = follow(world, legs);
    return { script: [...still, ...played.script], legs: played.legs.map(({ leg, at }) => ({ leg, at: at + SETTLED })) };
  } finally {
    world.dispose();
  }
}

export const reset: Script = Array.from({ length: RESET_TICKS }, () => [Reset, Reset]);
