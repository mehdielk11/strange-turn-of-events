import { MAX_GUESSED } from '../net/tuning';
import type { Vec } from '../sim/math';
import type { WorldView } from '../sim/world';

/** How far from its spawn, in metres, a hero may be to count as back at the start. */
const AT_START = 0.1;

/** Whether the room was finished, going by a world that may still be corrected. */
export class Win {
  /** Stays true until both heroes are back at the start. Set it when the other window has found the win. */
  reached = false;
  private readonly spawns: [Vec, Vec];
  /** The tick from which both heroes have been at the flag. */
  private since: number | null = null;

  constructor(spawns: [Vec, Vec]) {
    this.spawns = spawns;
  }

  /**
   * Call every frame. True once, when a win is found. Both must stay at the flag for more ticks than can have run on
   * guesses, as the partner may turn out to have stopped short of it.
   */
  see(view: WorldView, stalled: boolean): boolean {
    if (view.heroes.every(({ pos }, i) => Math.hypot(pos.x - this.spawns[i].x, pos.y - this.spawns[i].y) < AT_START)) {
      this.reached = false;
    }
    if (!view.won) this.since = null;
    // Ticks go down when a new run starts.
    else if (this.since === null || view.tick < this.since) this.since = view.tick;
    if (this.since === null || stalled || this.reached || view.tick - this.since <= MAX_GUESSED) return false;
    this.reached = true;
    return true;
  }
}
