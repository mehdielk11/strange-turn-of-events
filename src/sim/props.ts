import type { Vec } from './math';
import { distanceTo, feetTouch, contactsAt, propsOf, type Box, type Room, type Wind } from './room';
import * as T from './tuning';

/** What `WorldView.cracked` says of a floor that is not there: it broke, or something is in its way as it comes back. */
export const BROKEN = 2;

/** Whether the lantern of a Wren at `wren` reaches a ghost platform: its nearest point counts. */
export const isLit = (ghost: Box, wren: Vec): boolean => distanceTo(ghost, wren) <= T.GLOW_RADIUS;

/** The boxes that heroes and the chain cannot pass at the moment. `isSolid` is for the props, in the order of `propsOf`. */
export const solidBoxes = (room: Room, isSolid: readonly boolean[]): Box[] => [...room.boxes, ...propsOf(room).filter((_, p) => isSolid[p])];

/** Whether prop `p` is the clapper of a bell that has torn loose. */
const isLoose = ({ ghosts, cracked, bell }: Room, p: number): boolean => bell?.loose === true && p === ghosts.length + cracked.length;

/** The props of a room as it begins, each with whether it is solid: all but ghost platforms are, and a bell that is loose. */
export const solidAtFirst = (room: Room): boolean[] => propsOf(room).map((_, p) => p >= room.ghosts.length && !isLoose(room, p));

/** The same, for whoever has only the view: the picture. */
export const solidIn = (room: Room, view: { ghosts: boolean[]; cracked: number[] }): boolean[] =>
  propsOf(room).map((_, p) => view.ghosts[p] ?? (view.cracked[p - room.ghosts.length] !== BROKEN && !isLoose(room, p)));

/**
 * For how many steps Heavy has stood on a floor, after one more step. One that `mends` is broken for a while, counted on from
 * there, and then whole.
 */
export function crackFurther(floor: Box, steps: number, bodkin: Vec, heavy: boolean, mends = false): number {
  if (steps >= T.CRACK_TICKS) return !mends ? steps : steps < T.CRACK_TICKS + T.MEND_TICKS ? steps + 1 : 0;
  return heavy && feetTouch(contactsAt([floor], bodkin)) ? steps + 1 : 0;
}

/** How hard the wind blows at a place `since` steps after the heroes came into the room, in m/s² to the right. */
export const windAt = ({ winds = [] }: Room, at: Vec, since: number): number =>
  winds.reduce((sum, wind) => sum + (distanceTo(wind.inside, at) === 0 ? gustOf(wind, since) : 0), 0);

/** The same for one wind, anywhere that it blows. */
export function gustOf({ push, every, lasts, after = 0 }: Wind, since: number): number {
  const at = (since - after) % every;
  return at <= 0 || at >= lasts ? 0 : push * Math.min(1, at / T.GUST_RISE, (lasts - at) / T.GUST_RISE);
}

/** The clapper of a bell. Plain data, saved as JSON. */
export type BellState = {
  /** From hanging straight down, in radians; above 0 it is on the right. */
  angle: number;
  /** How fast the angle changes, as the angle that it would swing out to from the middle at that speed. */
  speed: number;
  /** Strokes, less those lost since. */
  rung: number;
  /** Steps since the last stroke, or since one was lost. */
  quiet: number;
  /** Which way both pushed it in the last step: -1, 0 or 1. */
  push: number;
};

export const newBell = (): BellState => ({ angle: 0, speed: 0, rung: 0, quiet: 0, push: 0 });

/** Below this, in radians, it hangs still. */
const STILL = 1e-4;

/**
 * One step of the pendulum. `push` is -1, 0 or 1: the way in which both heroes push. That moves the middle about which it
 * swings, so pushing the way it goes, over and over, is what builds the swing. This rule is exact for small angles, however
 * long the steps.
 */
export function swingBell(bell: BellState, push: number, swings: number): void {
  bell.push = push;
  const middle = push * T.BELL_LEAN;
  const from = bell.angle - middle;
  bell.angle = middle + T.BELL_KEEP * (T.BELL_COS * from + T.BELL_SIN * bell.speed) + 0;
  bell.speed = T.BELL_KEEP * (T.BELL_COS * bell.speed - T.BELL_SIN * from) + 0;
  if (push === 0 && Math.abs(bell.angle) < STILL && Math.abs(bell.speed) < STILL) {
    bell.angle = 0;
    bell.speed = 0;
  }

  const full = bell.rung >= swings;
  if (Math.abs(bell.angle) >= T.BELL_STRIKE) {
    // The bell stops it.
    bell.angle = bell.angle > 0 ? T.BELL_STRIKE : -T.BELL_STRIKE;
    bell.speed = 0;
    if (!full) bell.rung++;
    bell.quiet = 0;
  } else if (!full && bell.rung > 0 && ++bell.quiet >= T.BELL_FORGET_TICKS) {
    bell.rung--;
    bell.quiet = 0;
  }
}
