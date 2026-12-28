import { afterEach, expect } from 'vitest';
import { LagLink, type Link, type Message, type PlayerSignal, type Tale } from '../../src/net/link';
import { NOT_NAMED, type Names } from '../../src/net/names';
import { Session } from '../../src/net/session';
import type { Buttons } from '../../src/sim/buttons';
import { greyRoom } from '../../src/sim/levels/grey';
import { type Room } from '../../src/sim/room';
import { SimWorld, type Way, type WorldView } from '../../src/sim/world';
import { ALL, randomButtons } from '../sim/helpers';

export const FRAME_MS = 1000 / 60;
/** How often, in ticks, a WatchedWorld takes the fingerprint of itself. */
const WATCH_EVERY = 300;

/** Remembers what happened on each tick; a replayed tick replaces what was there. */
export class WatchedWorld extends SimWorld {
  tick = 0;
  /** Buttons last used for each tick. */
  used: [Buttons, Buttons][] = [];
  /** Fingerprint of the world as it was before a tick. */
  readonly prints = new Map<number, number>();
  /** Ticks run again with other buttons than before: guesses that were wrong. */
  corrected = 0;
  /** Ticks at which the world was put back. */
  restoredTo: number[] = [];

  override step(buttons: [Buttons, Buttons]): void {
    const before = this.used[this.tick];
    if (before && (before[0] !== buttons[0] || before[1] !== buttons[1])) this.corrected++;
    this.used[this.tick] = [...buttons];
    super.step(buttons);
    this.tick++;
    if (this.tick % WATCH_EVERY === 0) this.prints.set(this.tick, this.fingerprint());
  }

  override restore(data: Uint8Array): void {
    super.restore(data);
    this.tick = this.view().tick;
    this.restoredTo.push(this.tick);
  }

  override startAt(room: number, way?: Way): void {
    super.startAt(room, way);
    this.tick = 0;
    this.restoredTo.push(0);
    this.used = [];
    this.prints.clear();
  }
}

/** What happens to a message on its way: the copies that go on, usually just itself. */
export type Tap = (m: Message, from: 0 | 1) => unknown[];

export type Lag = { oneWayMs?: number; jitterMs?: number; loss?: number };

/** One player's window. */
export class Side {
  readonly world: WatchedWorld;
  readonly session: Session;
  readonly link: LagLink;
  nextFrameAt: number;
  paused = false;
  /** In a hidden tab: no frames, but what is sent and what arrives is dealt with. */
  hidden = false;
  /** Ticks replayed in each frame that replayed any. */
  readonly replays: number[] = [];
  /** Most ticks by which one frame moved the world on. */
  mostTicksInFrame = 0;
  /** Told of each correction, as `Session` does. */
  onCorrected: (was: WorldView, is: WorldView) => void = () => {};
  /** Told of each signal of the partner, as `Session` does. */
  onSignal: (s: PlayerSignal) => void = () => {};
  /** What this player calls the heroes, and what the partner was heard to. */
  names: Names = NOT_NAMED;
  theirNames: Names | null = null;
  private press: (tick: number) => Buttons;

  constructor(duel: Duel, player: 0 | 1, wire: Link, now: () => number, seed: number) {
    this.world = new WatchedWorld(duel.rooms, duel.starts[player], duel.ways[player]);
    this.link = new LagLink(wire, now, seed);
    Object.assign(this.link, duel.lag);
    this.session = new Session({
      world: this.world,
      link: this.link,
      player,
      now,
      corrected: (was, is) => this.onCorrected(was, is),
      signalled: (s) => this.onSignal(s),
      tale: duel.stories && (() => duel.stories!.tales[player]),
      met: (...what) => duel.stories?.met(player, ...what),
      names: { mine: () => this.names, theirs: (names) => (this.theirNames = names) },
    });
    // Each side starts its frames at its own moment, as two windows do.
    this.nextFrameAt = duel.ms + (player + 1) * 5;
    const random = randomButtons(seed * 2 + 1, ALL);
    this.press = () => random()[player];
  }

  /** Buttons are asked for once a frame, with the tick the world is at. */
  holds(press: (tick: number) => Buttons): void {
    this.press = press;
  }

  /** The player switches to another tab, or back. */
  hide(hidden = true): void {
    this.hidden = hidden;
    this.session.setAway(hidden);
    this.link.pump();
  }

  frame(): void {
    const { world, session } = this;
    const { replayed } = session.stats;
    const { tick } = world;
    this.link.pump();
    session.frame(this.press(tick));
    if (session.stats.replayed > replayed) this.replays.push(session.stats.replayed - replayed);
    this.mostTicksInFrame = Math.max(this.mostTicksInFrame, world.tick - tick);
  }
}

/** Two sessions joined by a bad connection, on a clock that only moves when told to. */
export class Duel {
  ms = 1000;
  tap: Tap = (m) => [m];
  readonly sides: [Side, Side];
  private readonly receivers: ((m: Message) => void)[] = [];
  /** Windows that were reloaded: what they had sent is still under way. */
  private readonly gone: LagLink[] = [];
  private readonly made: WatchedWorld[] = [];
  private seed: number;

  constructor(
    readonly lag: Lag = {},
    seed = 1,
    readonly rooms: Room[] = [greyRoom],
    /** The room that each player would begin in: the browser remembers it. */
    readonly starts: [number, number] = [0, 0],
    /** What each has to tell when a run begins, and who hears of what both told. */
    readonly stories?: { tales: Tale[]; met(player: 0 | 1, mine: Tale, theirs: Tale, room: number): void },
    /** How each would play. */
    readonly ways: [Way, Way] = ['lanterns', 'lanterns'],
  ) {
    this.seed = seed * 1000;
    this.sides = [this.open(0), this.open(1)];
  }

  /** Closes a window and opens it again; its clock then reads `clockAhead` more than the real time. */
  reload(player: 0 | 1, clockAhead = 0): Side {
    this.gone.push(this.sides[player].link);
    this.sides[player] = this.open(player, clockAhead);
    return this.sides[player];
  }

  /** Hands a message to a player as if it came over the wire. */
  deliver(to: 0 | 1, m: unknown): void {
    this.receivers[to]?.(m as Message);
  }

  /** Lets time pass, running whichever side's frame is next. */
  run(ms: number, onFrame?: (player: 0 | 1) => void): void {
    const end = this.ms + ms;
    for (;;) {
      const player = this.sides[0].nextFrameAt <= this.sides[1].nextFrameAt ? 0 : 1;
      const side = this.sides[player];
      if (side.nextFrameAt > end) break;
      this.ms = Math.max(this.ms, side.nextFrameAt);
      side.nextFrameAt += FRAME_MS;
      for (const link of this.gone) link.pump();
      if (side.paused) continue;
      if (side.hidden) {
        side.link.pump();
        continue;
      }
      side.frame();
      onFrame?.(player);
    }
    this.ms = end;
  }

  /** Runs until both worlds are so far on that `ticks` ticks are confirmed on both sides: 10 may be guesses. */
  runUntilConfirmed(ticks: number, onFrame?: (player: 0 | 1) => void): void {
    const latest = this.ms + ticks * FRAME_MS * 2 + 20_000;
    while (this.sides.some((s) => s.world.tick < ticks + 11)) {
      if (this.ms > latest) throw new Error(`stuck at ticks ${this.sides.map((s) => s.world.tick)}`);
      this.run(100, onFrame);
    }
  }

  dispose(): void {
    for (const w of this.made) w.dispose();
  }

  private open(player: 0 | 1, clockAhead = 0): Side {
    const other = player === 0 ? 1 : 0;
    const wire: Link = {
      send: (m) => {
        for (const copy of this.tap(m, player)) this.deliver(other, structuredClone(copy));
      },
      onMessage: (cb) => {
        this.receivers[player] = cb;
      },
      close: () => {},
    };
    const side = new Side(this, player, wire, () => this.ms + clockAhead, this.seed++);
    this.made.push(side.world);
    return side;
  }
}

/** The fingerprint that a world which never guessed or went back has after `ticks` of these buttons. */
export function straightRun(rooms: Room[], used: [Buttons, Buttons][], ticks: number, start = 0): number {
  const world = new SimWorld(rooms, start);
  for (let i = 0; i < ticks; i++) world.step(used[i]);
  const print = world.fingerprint();
  world.dispose();
  return print;
}

const duels: Duel[] = [];
afterEach(() => {
  for (const d of duels.splice(0)) d.dispose();
});

/** A duel that is cleaned up after the test. */
export function start(...args: ConstructorParameters<typeof Duel>): Duel {
  const d = new Duel(...args);
  duels.push(d);
  return d;
}

/** Plays on to `ticks`: both sides used the same buttons up to there and got the world those buttons give. */
export function expectSame(d: Duel, ticks: number): void {
  d.runUntilConfirmed(ticks);
  const [a, b] = d.sides.map((s) => s.world);
  expect(Math.min(a.tick, b.tick)).toBeGreaterThanOrEqual(ticks + 11);
  expect(a.used.slice(0, ticks)).toEqual(b.used.slice(0, ticks));
  expect(a.prints.get(ticks)).toBe(straightRun(d.rooms, a.used, ticks, Math.min(...d.starts)));
  expect(b.prints.get(ticks)).toBe(a.prints.get(ticks));
}

/** Notes the runs that each player's messages other than hello belong to. */
export function watchRuns(d: Duel): [number, number] {
  const runs: [number, number] = [-1, -1];
  const { tap } = d;
  d.tap = (m, from) => {
    if (m.t !== 'hello') runs[from] = m.run;
    return tap(m, from);
  };
  return runs;
}

/** Both play on to `ticks` in one run, without the worlds ever having differed. */
export function expectInStep(d: Duel, ticks: number): void {
  expectSame(d, ticks);
  // From here on, so that both have to send something in the run they are in now.
  const runs = watchRuns(d);
  d.run(1000);
  expect(runs[0]).not.toBe(-1);
  expect(runs[1]).toBe(runs[0]);
  expect(d.sides.map((s) => s.session.stats.mismatches)).toEqual([0, 0]);
}
