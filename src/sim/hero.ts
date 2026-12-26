import { Btn, type Buttons } from './buttons';
import type { Vec } from './math';
import * as T from './tuning';

/** What a hero carries from one step to the next. Plain data, saved as JSON: no -0, NaN or Infinity. */
export type HeroState = {
  /** Steps since last grounded, counted no further than just past the coyote window. */
  airTicks: number;
  /** Steps for which the last jump press is still remembered. */
  jumpBuffer: number;
  jumpHeld: boolean;
  tugHeld: boolean;
  /** Steps until the next tug on the ground. */
  tugWait: number;
  bracing: boolean;
  heavy: boolean;
  /** In the air since hanging on a taut chain, so nothing brakes the hero until landing. */
  flung: boolean;
  climbing: boolean;
  /** Places still to pass through while being lifted onto a ledge. */
  lift: Vec[];
};

export const newHeroState = (): HeroState => ({
  airTicks: T.COYOTE_TICKS + 1,
  jumpBuffer: 0,
  jumpHeld: false,
  tugHeld: false,
  tugWait: 0,
  bracing: false,
  heavy: false,
  flung: false,
  climbing: false,
  lift: [],
});

/** How easily the chain moves a hero. */
export function invMass(hero: HeroState): number {
  if (hero.bracing || hero.lift.length > 0) return 0;
  return hero.heavy ? T.HEAVY_INV_MASS : 1;
}

/** Brace and Heavy last only while their button is held. Bracing ends a lift: the hero already stands on the ledge. */
export function takeStance(hero: HeroState, buttons: Buttons, isBodkin: boolean, grounded: boolean): void {
  hero.bracing = grounded && (buttons & Btn.Brace) !== 0;
  if (hero.bracing) hero.lift = [];
  hero.heavy = isBodkin && (buttons & Btn.Skill) !== 0;
}

/**
 * How firmly a hero stands while the chain is taut: `spare` is how much more speed the feet could give this step to
 * keep the hero at `speed`.
 */
export type Footing = { speed: number; spare: number };

/** Runs, swings and jumps: changes `v`. */
export function move(hero: HeroState, buttons: Buttons, v: Vec, grounded: boolean, taut: boolean): Footing | null {
  const direction = (buttons & Btn.Right ? 1 : 0) - (buttons & Btn.Left ? 1 : 0);
  const wanted = direction * (hero.heavy ? T.HEAVY_RUN_SPEED : T.RUN_SPEED);
  let footing: Footing | null = null;

  if (grounded) {
    hero.flung = false;
    if (hero.bracing) {
      v.x = 0;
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
  const jump = (buttons & Btn.Jump) !== 0;
  if (jump && !hero.jumpHeld) hero.jumpBuffer = T.JUMP_BUFFER_TICKS + 1;
  else if (hero.jumpBuffer > 0) hero.jumpBuffer--;
  hero.jumpHeld = jump;

  if (hero.jumpBuffer > 0 && hero.airTicks <= T.COYOTE_TICKS && !hero.bracing && !hero.heavy) {
    v.y = T.JUMP_SPEED;
    hero.jumpBuffer = 0;
    hero.airTicks = T.COYOTE_TICKS + 1;
  }
  return footing;
}

/** Whether this step is a tug on the ground: a new press, at most one per second. */
export function tugs(hero: HeroState, buttons: Buttons, grounded: boolean): boolean {
  if (hero.tugWait > 0) hero.tugWait--;
  const held = (buttons & Btn.Tug) !== 0;
  const pressed = held && !hero.tugHeld;
  hero.tugHeld = held;
  if (!pressed || !grounded || hero.tugWait > 0) return false;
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
