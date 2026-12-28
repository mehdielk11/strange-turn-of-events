import { Btn, type Buttons } from './buttons';
import type { Vec } from './math';
import type { Wall } from './room';
import * as T from './tuning';

/** What a hero carries from one step to the next. Plain data, saved as JSON: no -0, NaN or Infinity. */
export type HeroState = {
  /** Steps since last grounded, counted no further than just past the coyote window. */
  airTicks: number;
  /** Steps for which the last jump press is still remembered. */
  jumpBuffer: number;
  jumpHeld: boolean;
  /** Steps since the last jump or hop, counted no further than JUMP_SEEN_TICKS. Only for whoever looks. */
  sinceJump: number;
  tugHeld: boolean;
  /** Steps until the next tug on the ground. */
  tugWait: number;
  /** Steps for which this hero still slides, without braking, after a tug. */
  slide: number;
  bracing: boolean;
  /** Brace is held, but the feet are still just above the ground: coming straight down to brace. */
  settling: boolean;
  heavy: boolean;
  /** Wren's lantern is up. */
  glowing: boolean;
  /** Has hold of a wall. Once the grip is gone, that is only a slide down along it. */
  grabbing: boolean;
  /** Steps for which this hero can still hold on. */
  grip: number;
  /** Steps in which a hero who has just let go can still hop off, and on which side the wall was. */
  hopTicks: number;
  wallSide: number;
  /** Steps until the hands catch again after a jump off a wall. */
  grabWait: number;
  /** The hands catch only up to this height: that of the last hold, until the hero has stood or was helped up. */
  grabLimit: number;
  /** Which way this hero hopped onto an edge, until that key is let go on top of it. 0 if not. */
  onto: number;
  /** Steps for which the feet have stopped there. */
  ontoTicks: number;
  /** In the air since hanging on a taut chain, so nothing brakes the hero until landing. */
  flung: boolean;
  /** Steps for which this hero has climbed the chain or up onto a ledge, counted round over a pull of either hand; 0 if not. */
  climbTicks: number;
  /** Where the hero is steering, -1, 0 or 1, and for how many steps already, counted no further than a push on a bell lasts. */
  steer: number;
  steerTicks: number;
  /** Places still to pass through while being lifted onto a ledge. */
  lift: Vec[];
};

/** Above every room. */
const ANY_HEIGHT = 1e6;

export const newHeroState = (): HeroState => ({
  airTicks: T.COYOTE_TICKS + 1,
  jumpBuffer: 0,
  jumpHeld: false,
  sinceJump: T.JUMP_SEEN_TICKS,
  tugHeld: false,
  tugWait: 0,
  slide: 0,
  bracing: false,
  settling: false,
  heavy: false,
  glowing: false,
  grabbing: false,
  grip: T.GRIP_TICKS,
  hopTicks: 0,
  wallSide: 0,
  grabWait: 0,
  grabLimit: ANY_HEIGHT,
  onto: 0,
  ontoTicks: 0,
  flung: false,
  climbTicks: 0,
  steer: 0,
  steerTicks: 0,
  lift: [],
});

/** Whether this hero hangs on to a wall so firmly that nothing moves them. */
export const holds = (hero: HeroState): boolean => hero.grabbing && hero.grip > 0;

/** Whether the partner can climb up the chain to this hero. */
export const isAnchor = (hero: HeroState): boolean => hero.bracing || holds(hero);

/** How easily the chain moves a hero. */
export function invMass(hero: HeroState): number {
  if (isAnchor(hero) || hero.lift.length > 0) return 0;
  return hero.heavy ? T.HEAVY_INV_MASS : 1;
}

/** Glow and Heavy last only while their button is held. */
export function useSkill(hero: HeroState, buttons: Buttons, isBodkin: boolean): void {
  const skill = (buttons & Btn.Skill) !== 0;
  hero.glowing = skill && !isBodkin;
  hero.heavy = skill && isBodkin;
}

/** -1 for left, 1 for right, 0 for neither or both. */
const steering = (buttons: Buttons): number => (buttons & Btn.Right ? 1 : 0) - (buttons & Btn.Left ? 1 : 0);

/** Which way a hero who hangs over a bell pushes it: -1, 0 or 1. It takes a new press for every swing. */
export function pushes(hero: HeroState, buttons: Buttons): number {
  const steer = steering(buttons);
  hero.steerTicks = steer === hero.steer ? Math.min(hero.steerTicks + 1, T.BELL_PUSH_TICKS) : 0;
  hero.steer = steer;
  return hero.steerTicks < T.BELL_PUSH_TICKS ? steer : 0;
}

/**
 * Brace lasts only while its button is held. `grounded` also holds just above the ground. The chain cannot
 * move a braced hero, so one who still had to come down would stretch it: until the feet touch, it can.
 * Brace ends a lift: the hero is already over the ledge.
 */
export function takeStance(hero: HeroState, buttons: Buttons, grounded: boolean, touching: boolean): void {
  const brace = grounded && (buttons & Btn.Brace) !== 0;
  hero.bracing = brace && touching;
  hero.settling = brace && !touching;
  if (brace) hero.lift = [];
}

/**
 * Holds on to `wall` while the button is held, or catches it. `helped`: the partner holds this hero up by the chain.
 *
 * So that nobody climbs a wall alone, hop by hop, the hands catch no higher than they last held. Being helped up is another
 * matter. `most`: steps for which this hero can hold on with fresh hands.
 */
export function useHands(hero: HeroState, buttons: Buttons, at: Vec, grounded: boolean, wall: Wall | null, helped: boolean, most = T.GRIP_TICKS): void {
  if (hero.grabWait > 0) hero.grabWait--;
  if (grounded || helped) hero.grabLimit = ANY_HEIGHT;

  const reaches = (buttons & Btn.Grab) !== 0 && wall !== null;
  const free = !hero.heavy && !hero.glowing && !hero.bracing && !hero.settling && hero.lift.length === 0;
  const catches = hero.grip > 0 && hero.grabWait === 0 && at.y <= hero.grabLimit;
  // Without grip, one who stands lets go, and the others slide.
  hero.grabbing = reaches && free && (hero.grabbing ? hero.grip > 0 || !grounded : catches);
  if (hero.grabbing && !grounded) {
    hero.grabLimit = at.y;
    hero.hopTicks = T.COYOTE_TICKS + 1;
    hero.wallSide = wall!.side;
  } else if (hero.hopTicks > 0) {
    hero.hopTicks = grounded ? 0 : hero.hopTicks - 1;
  }
  // On the ground hands get their grip back, but not while they go on trying to hold.
  if (grounded && !reaches) hero.grip = most;
}

/**
 * How firmly a hero stands while the chain is taut: `spare` is how much more speed the feet could give this step to
 * keep the hero at `speed`.
 */
export type Footing = { speed: number; spare: number };

/**
 * Runs, swings, jumps and falls: changes `v`. `reach` is how far to the right the chain leads, to the partner or a bend.
 * `edge` is on which side an edge is that the hero hangs from by the chain, within reach of the hands; 0 if there is none.
 * `tall`: whether swings are as strong as in a tall room. `wind`: how hard it blows here, in m/s² to the right.
 */
export function move(
  hero: HeroState,
  buttons: Buttons,
  v: Vec,
  grounded: boolean,
  taut: boolean,
  reach: number,
  edge: number,
  tall = false,
  wind = 0,
): Footing | null {
  const direction = steering(buttons);
  const blown = wind * (hero.heavy ? T.WIND_ON_HEAVY : 1);
  const wanted = direction * (hero.heavy ? T.HEAVY_RUN_SPEED : T.RUN_SPEED) + blown * (grounded ? T.WIND_DRIFT : T.WIND_CARRY);
  let footing: Footing | null = null;
  const isFree = !grounded && !taut && (direction === 0 ? !hero.flung : v.x * direction < wanted * direction);
  const still = hero.bracing || hero.settling;
  const sliding = hero.slide > 0 && !still;
  hero.slide = sliding ? hero.slide - 1 : 0;

  if (grounded) {
    hero.flung = false;
    if (still) {
      v.x = 0;
    } else if (sliding && direction === 0) {
      slowToStopWithin(v, reach);
    } else {
      const change = (taut ? T.TAUT_GROUND_ACCEL : T.GROUND_ACCEL) * T.DT;
      const short = wanted - v.x;
      if (Math.abs(short) > change) {
        v.x += short > 0 ? change : -change;
      } else {
        v.x = wanted;
        if (taut) footing = { speed: wanted, spare: change - Math.abs(short) };
      }
    }
  } else if (taut) {
    hero.flung = true;
    const ahead = v.x * direction;
    const [most, accel] = tall ? [T.TALL_SWING_MAX_SPEED, T.TALL_SWING_ACCEL] : [T.SWING_MAX_SPEED, T.SWING_ACCEL];
    if (direction !== 0 && ahead < most) v.x = direction * Math.min(ahead + accel * T.DT, most);
  } else if (isFree) {
    const change = T.AIR_ACCEL * T.DT;
    v.x += Math.max(-change, Math.min(change, wanted - v.x));
  }
  if (!grounded && !isFree && blown !== 0 && (blown > 0 ? v.x : -v.x) < T.WIND_MOST) v.x += blown * T.DT;

  hero.airTicks = grounded ? 0 : Math.min(hero.airTicks + 1, T.COYOTE_TICKS + 1);
  if (pressesJump(hero, buttons) && !still && !hero.heavy) {
    if (hero.airTicks <= T.COYOTE_TICKS) jump(hero, v);
    else if (edge !== 0) hopOnto(hero, buttons, v, edge);
    else if (hero.hopTicks > 0) hopOff(hero, buttons, v);
  }
  v.y -= T.GRAVITY * T.DT;
  return footing;
}

/** What a hero does who has hold of a wall: hang there, slide down once the grip is gone, or jump off. Changes `v`. `edge` as for `move`. */
export function hangOn(hero: HeroState, buttons: Buttons, v: Vec, grounded: boolean, wall: Wall, edge: number): void {
  hero.flung = false;
  hero.slide = 0;
  hero.airTicks = grounded ? 0 : T.COYOTE_TICKS + 1;
  if (pressesJump(hero, buttons)) {
    if (grounded) jump(hero, v);
    else if (edge !== 0) hopOnto(hero, buttons, v, edge);
    else hopOff(hero, buttons, v);
    hero.grabbing = false;
    hero.grabWait = T.GRAB_WAIT_TICKS;
    v.y -= T.GRAVITY * T.DT;
    return;
  }
  v.x = wall.side * Math.min(wall.gap / T.DT, T.GRAB_PULL_SPEED);
  v.y = holds(hero) ? Math.min(0, v.y + T.CATCH_BRAKE * T.DT) : Math.max(v.y - T.GRAVITY * T.DT, -T.SLIP_SPEED);
}

function jump(hero: HeroState, v: Vec): void {
  v.y = T.JUMP_SPEED;
  hero.jumpBuffer = 0;
  hero.onto = 0;
  hero.sinceJump = 0;
  hero.airTicks = T.COYOTE_TICKS + 1;
}

/** Away from the wall; or straight up for who presses towards it, to get onto a ledge. */
function hopOff(hero: HeroState, buttons: Buttons, v: Vec): void {
  const direction = steering(buttons);
  v.y = T.HOP_SPEED;
  v.x = direction === hero.wallSide ? 0 : -hero.wallSide * T.HOP_AWAY_SPEED;
  hero.jumpBuffer = 0;
  hero.sinceJump = 0;
  hero.hopTicks = 0;
  hero.grabWait = T.GRAB_WAIT_TICKS;
  hero.grip = Math.max(0, hero.grip - T.HOP_GRIP_TICKS);
  hero.flung = true;
}

/** Up from an edge that the hands reach. The chain holds the hero there, so it takes no grip, and nobody means to go away from it. */
function hopOnto(hero: HeroState, buttons: Buttons, v: Vec, edge: number): void {
  const { grip } = hero;
  hero.wallSide = edge;
  hopOff(hero, steering(buttons) === 0 ? buttons | (edge < 0 ? Btn.Left : Btn.Right) : buttons, v);
  hero.grip = grip;
  hero.onto = edge;
  hero.ontoTicks = 0;
  v.y = T.EDGE_HOP_SPEED;
}

/**
 * The buttons that count for a hero who has just hopped onto an edge and landed. First comes a step onto it, unless the hero
 * turns back. Then whoever still holds the same key stops for a moment on top of a thin wall, where that would lead right down the
 * other side. `hasFloor` tells whether there is floor so far beside the hero's middle. Changes `v`.
 */
export function stepOnto(hero: HeroState, buttons: Buttons, v: Vec, hasFloor: (dx: number) => boolean): Buttons {
  const { onto } = hero;
  if (onto === 0) return buttons;
  const direction = steering(buttons);
  const others = buttons & ~(Btn.Left | Btn.Right);
  if (!hasFloor(0) && direction !== -onto) {
    v.x = onto * T.LEDGE_STEP_SPEED;
    return others | (onto < 0 ? Btn.Left : Btn.Right);
  }
  if (direction !== onto || hasFloor(onto * T.EDGE_WIDE) || hero.ontoTicks === T.EDGE_STOP_TICKS) hero.onto = 0;
  else if (!hasFloor(onto * T.EDGE_STOP)) {
    hero.ontoTicks++;
    v.x = 0;
    return others;
  }
  return buttons;
}

/** Whether a jump was pressed just now, or a moment ago and is still waiting for its chance. */
function pressesJump(hero: HeroState, buttons: Buttons): boolean {
  const jump = (buttons & Btn.Jump) !== 0;
  if (jump && !hero.jumpHeld) hero.jumpBuffer = T.JUMP_BUFFER_TICKS + 1;
  else if (hero.jumpBuffer > 0) hero.jumpBuffer--;
  hero.jumpHeld = jump;
  hero.sinceJump = Math.min(hero.sinceJump + 1, T.JUMP_SEEN_TICKS);
  return hero.jumpBuffer > 0;
}

/** Slows a slide so that ordinary braking can still end it before `reach`. */
export function slowToStopWithin(v: Vec, reach: number): void {
  const way = v.x < 0 ? -1 : 1;
  // Half a step's braking is lost to stepping.
  const most = Math.max(0, Math.sqrt(2 * T.GROUND_ACCEL * Math.max(0, reach * way)) - T.GROUND_ACCEL * T.DT);
  v.x = way * Math.min(Math.abs(v.x), most);
}

/**
 * An anchor who lets go of a partner in full swing, `other`, is taken along at the same speed, as if both were one: that is how
 * two get further than any jump. Changes the speeds `v` and `from` of both.
 */
export function fling(hero: HeroState, v: Vec, other: HeroState, from: Vec): void {
  const speed = Math.sqrt(from.x * from.x + from.y * from.y);
  if (from.y < T.FLING_UP * speed) {
    from.x = (from.x < 0 ? -1 : 1) * T.FLING_ALONG * speed;
    from.y = T.FLING_UP * speed;
  }
  from.x *= T.FLING_BOOST;
  from.y *= T.FLING_BOOST;
  v.x = from.x;
  v.y = from.y;
  for (const h of [hero, other]) h.flung = true;
  hero.airTicks = T.COYOTE_TICKS + 1;
  hero.jumpBuffer = 0;
}

/** Whether somebody with the speed `v` swings fast enough, and upwards, to take the partner along. */
export const canFling = (hero: HeroState, v: Vec): boolean =>
  !isAnchor(hero) && hero.lift.length === 0 && !hero.heavy && v.y > 0 && v.x * v.x + v.y * v.y >= T.FLING_LEAST * T.FLING_LEAST;

/** Whether this step is a tug on the ground: a new press, at most one per second, and not with the lantern in hand. */
export function tugs(hero: HeroState, buttons: Buttons, grounded: boolean): boolean {
  if (hero.tugWait > 0) hero.tugWait--;
  const held = (buttons & Btn.Tug) !== 0;
  const pressed = held && !hero.tugHeld;
  hero.tugHeld = held;
  if (!pressed || !grounded || hero.glowing || hero.tugWait > 0) return false;
  hero.tugWait = T.TUG_WAIT_TICKS;
  return true;
}

/** Raises the speed of `v` along the unit vector `along` to at least `speed`. */
export function pullAlong(v: Vec, along: Vec, speed: number): void {
  const short = speed - (v.x * along.x + v.y * along.y);
  if (short <= 0) return;
  v.x += short * along.x;
  v.y += short * along.y;
}

/** Takes away some of the speed across the unit vector `along`: whoever climbs a chain stops it from swinging. */
export function calmSwing(v: Vec, along: Vec): void {
  const up = v.x * along.x + v.y * along.y;
  v.x = up * along.x + (v.x - up * along.x) * T.CLIMB_CALMS;
  v.y = up * along.y + (v.y - up * along.y) * T.CLIMB_CALMS;
}

/** How fast a hero who climbs goes up the chain in this step: a pull, and a rest while the other hand reaches up. */
export function climbSpeed(hero: HeroState): number {
  const share = (((hero.climbTicks - 1) % T.PULL_TICKS) + 0.5) / T.PULL_TICKS;
  return T.CLIMB_SPEED * 6 * share * (1 - share);
}

/** One more step of climbing. */
export const climbOn = (hero: HeroState): void => {
  hero.climbTicks = (hero.climbTicks % (2 * T.PULL_TICKS)) + 1;
};

/** The edge over which a hero at `at` is climbing, once the hands are on it. */
export function edgeInHands(hero: HeroState, at: Vec): Vec | null {
  if (hero.lift.length === 0) return null;
  const end = hero.lift[hero.lift.length - 1];
  const y = end.y - T.HERO_HALF_HEIGHT - T.HERO_RADIUS - T.LEDGE_CLEARANCE;
  if (at.y < y - T.LEDGE_HANG) return null;
  return { x: end.x + (at.x < end.x ? -T.LEDGE_INSET : T.LEDGE_INSET), y };
}

/** The speed that takes a hero at `at` along its lift: up the wall, then over the edge. Drops each place as it is reached. */
export function liftSpeed(hero: HeroState, at: Vec): Vec {
  const edge = edgeInHands(hero, at);
  const high = edge ? at.y - edge.y - T.LEDGE_PRESS : 0;
  const speed = !edge ? climbSpeed(hero) : hero.lift.length === 1 ? T.LEDGE_STEP_SPEED : T.LEDGE_PULL_SPEED + T.LEDGE_EASE * high * high;
  const x = hero.lift[0].x - at.x;
  const y = hero.lift[0].y - at.y;
  const distance = Math.sqrt(x * x + y * y);
  if (distance > speed * T.DT) return { x: (x / distance) * speed, y: (y / distance) * speed };
  hero.lift.shift();
  return { x: x / T.DT, y: y / T.DT };
}
