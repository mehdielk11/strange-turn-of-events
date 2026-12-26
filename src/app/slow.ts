import type { Status } from '../net/session';

/** A message that takes longer than this there and back, in milliseconds, is slow. */
const SLOW_PING_MS = 200;
/** So is a game that has stood still for this long because it hears too little. */
const STILL_MS = 1000;
/** Shown at least this long, so that it does not flicker. */
const SHOWN_MS = 2000;

/** Whether to tell the player that the connection is slow. */
export class Slow {
  private stillSince: number | null = null;
  private shownUntil = -Infinity;

  /** Call every frame, with the time in milliseconds. */
  see(status: Status, pingMs: number, now: number): boolean {
    if (status === 'stalled' || status === 'waiting') this.stillSince ??= now;
    else this.stillSince = null;
    const isStill = this.stillSince !== null && now - this.stillSince > STILL_MS;
    if (isStill || (status !== 'paused' && pingMs > SLOW_PING_MS)) this.shownUntil = now + SHOWN_MS;
    return now < this.shownUntil;
  }
}
