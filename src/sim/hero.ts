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
  /** In the air since hanging on a taut chain, so nothing brakes the hero until landing. */
  flung: boolean;
  climbing: boolean;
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
  flung: false,
  climbing: false,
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
 * matter.
 */
export function useHands(hero: HeroState, buttons: Buttons, at: Vec, grounded: boolean, wall: Wall | null, helped: boolean): void {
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
  if (grounded && !reaches) hero.grip = T.GRIP_TICKS;
}

/**
 * How firmly a hero stands while the chain is taut: `spare` is how much more speed the feet could give this step to
 * keep the hero at `speed`.
 */
export type Footing = { speed: number; spare: number };

/** Runs, swings, jumps and falls: changes `v`. `reach` is how far to the right the chain leads, to the partner or a bend. */
export function move(
  hero: HeroState,
  buttons: Buttons,
  v: Vec,
  grounded: boolean,
  taut: boolean,
  reach: number,
): Footing | null {
  const direction = steering(buttons);
  const wanted = direction * (hero.heavy ? T.HEAVY_RUN_SPEED : T.RUN_SPEED);
  let footing: Footing | null = null;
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
    if (direction !== 0 && ahead < T.SWING_MAX_SPEED) {
      v.x = direction * Math.min(ahead + T.SWING_ACCEL * T.DT, T.SWING_MAX_SPEED);
    }
  } else if (direction === 0 ? !hero.flung : v.x * direction < Math.abs(wanted)) {
    const change = T.AIR_ACCEL * T.DT;
    v.x += Math.max(-change, Math.min(change, wanted - v.x));
  }

  hero.airTicks = grounded ? 0 : Math.min(hero.airTicks + 1, T.COYOTE_TICKS + 1);
  if (pressesJump(hero, buttons) && !still && !hero.heavy) {
    if (hero.airTicks <= T.COYOTE_TICKS) jump(hero, v);
    else if (hero.hopTicks > 0) hopOff(hero, buttons, v);
  }
  v.y -= T.GRAVITY * T.DT;
  return footing;
}

/** What a hero does who has hold of a wall: hang there, slide down once the grip is gone, or jump off. Changes `v`. */
export function hangOn(hero: HeroState, buttons: Buttons, v: Vec, grounded: boolean, wall: Wall): void {
  hero.flung = false;
  hero.slide = 0;
  hero.airTicks = grounded ? 0 : T.COYOTE_TICKS + 1;
  if (pressesJump(hero, buttons)) {
    if (grounded) jump(hero, v);
    else hopOff(hero, buttons, v);
    hero.grabbing = false;
    hero.grabWait = T.GRAB_WAIT_TICKS;
    v.y -= T.GRAVITY * T.DT;
    return;
  }
  v.x = wall.side * Math.min(wall.gap / T.DT, T.GRAB_PULL_SPEED);
  v.y = holds(hero) ? 0 : Math.max(v.y - T.GRAVITY * T.DT, -T.SLIP_SPEED);
}

function jump(hero: HeroState, v: Vec): void {
  v.y = T.JUMP_SPEED;
  hero.jumpBuffer = 0;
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

/** The speed that takes a hero at `at` along its lift. Drops each place as it is reached. */
export function liftSpeed(hero: HeroState, at: Vec): Vec {
  const x = hero.lift[0].x - at.x;
  const y = hero.lift[0].y - at.y;
  const distance = Math.sqrt(x * x + y * y);
  const reach = T.LEDGE_LIFT_SPEED * T.DT;
  if (distance > reach) return { x: (x / distance) * T.LEDGE_LIFT_SPEED, y: (y / distance) * T.LEDGE_LIFT_SPEED };
  hero.lift.shift();
  return { x: x / T.DT, y: y / T.DT };
}
