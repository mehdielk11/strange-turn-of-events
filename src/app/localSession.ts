import type { Pause, Session, Status } from '../net/session';
import { COUNTDOWN_MS, MAX_TICKS_PER_FRAME } from '../net/tuning';
import type { Buttons } from '../sim/buttons';
import { DT } from '../sim/tuning';
import type { SimWorld, WorldView } from '../sim/world';

/** What the picture, the sound and the page need of a session, whether the partner is far away or beside us. */
export type AnySession = Omit<Pick<Session, keyof Session>, 'frame' | 'tellNames'>;

const TICK_MS = DT * 1000;

/** A game of two players at one computer: nobody has to be waited for, and nothing is ever guessed. */
export class LocalSession implements AnySession {
  readonly stats = { replayed: 0, stalls: 0, mismatches: 0, pingMs: 0 };
  /** Ticks of time not run yet. */
  private owed = 0.5;
  private last: number | null = null;
  /** Buttons seen since the last tick ran. */
  private pressed: [Buttons, Buttons] = [0, 0];
  private fresh: WorldView[];
  private lastReached: { readonly room: number; readonly at: number };
  private away = false;
  private stopped = false;
  /** When the countdown after an absence is over: Infinity while the tab is hidden. */
  private resumeAt = -Infinity;

  constructor(
    private readonly world: SimWorld,
    private readonly now: () => number,
  ) {
    const view = world.view();
    this.fresh = [view];
    this.lastReached = { room: view.room, at: 0 };
  }

  get status(): Status {
    return this.stopped || this.now() < this.resumeAt ? 'paused' : 'playing';
  }

  get pause(): Pause | null {
    const left = this.resumeAt - this.now();
    return left > 0 ? { mine: this.away, theirs: false, left: left === Infinity ? null : left } : null;
  }

  get certain(): number {
    return this.world.view().tick;
  }

  get confirmedTick(): number {
    return this.certain;
  }

  get confirmed(): WorldView {
    return this.world.view();
  }

  get reached(): { readonly room: number; readonly at: number } {
    return this.lastReached;
  }

  /** Nobody is far away. */
  get partnerHolds(): Buttons {
    return 0;
  }

  get ahead(): number {
    return this.owed;
  }

  takeConfirmed(): WorldView[] {
    const { fresh } = this;
    this.fresh = [];
    return fresh.length > 0 ? fresh : [this.confirmed];
  }

  /** The tab is hidden, or is shown again: then it counts down first. */
  setAway(away: boolean): void {
    if (away === this.away) return;
    this.away = away;
    this.resumeAt = away ? Infinity : this.now() + COUNTDOWN_MS;
  }

  /** Stands still until it is told to go on, without a countdown. */
  setStopped(stopped: boolean): void {
    this.stopped = stopped;
  }

  /** There is nobody to tell. */
  say(): void {}

  /** Call every frame with the buttons that both hold now. */
  frame(held: [Buttons, Buttons], at = this.now()): void {
    const passed = Math.max(0, at - (this.last ?? at)) / TICK_MS;
    this.last = at;
    if (this.status === 'paused') {
      this.pressed = [0, 0];
      return;
    }
    this.owed += passed;
    const due = Math.floor(this.owed);
    this.owed -= due;
    // What is pressed between two ticks counts for the next one.
    this.pressed = [this.pressed[0] | held[0], this.pressed[1] | held[1]];
    for (let i = 0; i < Math.min(due, MAX_TICKS_PER_FRAME); i++) {
      this.step(this.pressed);
      this.pressed = [...held];
    }
    if (due > 0) this.pressed = [0, 0];
  }

  /** One tick. */
  step(buttons: [Buttons, Buttons]): void {
    this.world.step(buttons);
    const view = this.world.view();
    this.fresh.push(view);
    const at = view.tick - view.since;
    if (view.room !== this.lastReached.room || at !== this.lastReached.at) this.lastReached = { room: view.room, at };
  }
}
