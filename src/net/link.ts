import { isNames, type Names } from './names';
import { Btn } from '../sim/buttons';
import { WAYS, type Way } from '../sim/world';
import { MAX_BUTTONS, MAX_ROOM } from './tuning';

/** Messages may be lost, late, repeated or out of order. */
export interface Link {
  send(m: Message): void;
  onMessage(cb: (m: Message) => void): void;
  close(): void;
}

export const EMOTES = ['cheer', 'sorry', 'laugh', 'panic'] as const;
export type Emote = (typeof EMOTES)[number];
/** What players tell each other without words. It never reaches the simulation. */
export type PlayerSignal =
  /** A place in a room, in metres. */
  | { kind: 'point'; at: { room: number; x: number; y: number } }
  /** `at` is the tick on which GO falls. */
  | { kind: 'count'; at: number }
  | { kind: Emote };

/**
 * What there is to tell at the end of a chapter: seconds of play, falls, and how many metres Wren was dragged by Bodkin,
 * and he by her.
 */
export type Tale = { seconds: number; falls: number; dragged: [wren: number, bodkin: number] };

/** `run` names one shared start from tick 0; messages of other runs are left over from before a restart. */
export type Message =
  /**
   * `room` is where the sender would begin: the run does at the lower of the two. It is the same in all hellos of a run,
   * and so is `tale`: what the sender has to tell of the chapter so far. `way` is how the sender would play: should the two
   * differ, that of player 0 counts.
   */
  | { t: 'hello'; run: number; room: number; way: Way; tale?: Tale }
  /**
   * `buttons` are the sender's for the ticks up to and including `last`; `ack` is the last tick up to which it knows
   * all of the receiver's. `lead` is how many ticks the sender was ahead of the receiver on average, going by the
   * receiver's messages as they arrived; it is left out until there have been any.
   */
  | { t: 'inputs'; run: number; last: number; buttons: number[]; ack: number; lead?: number }
  /** Fingerprint of the world before `tick`, with all buttons up to there known. */
  | { t: 'print'; run: number; tick: number; value: number }
  /** The world before `tick`. Its print is always sent as well. */
  | { t: 'state'; run: number; tick: number; data: Uint8Array }
  /**
   * `turn` counts how often the sender's tab was hidden or shown again in this run: while it is odd, the tab is hidden.
   * `heard` is the latest `turn` of the receiver that the sender knows of. Until `known`, the sender does not know
   * whether its own has arrived, and wants an answer.
   */
  | { t: 'pause'; run: number; turn: number; heard: number; known: boolean }
  /** What the sender calls the heroes. It counts in every run, as it has no part in the game. */
  | { t: 'names'; run: number; names: Names }
  | ({ t: 'signal'; run: number } & PlayerSignal);

/** No place in any room is this many metres away. */
const FAR = 1e6;

const ALL_BUTTONS = Object.values(Btn).reduce((all, bit) => all | bit, 0);

/** Whether `n` is a whole number from 0 to `max`; the default leaves room to count on. */
const isCount = (n: unknown, max = 2 ** 52): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= max;

/** The most of anything in a tale: 30 years. */
export const MAX_TOLD = 1e9;
const isAmount = (n: unknown): n is number => Number.isFinite(n) && (n as number) >= 0 && (n as number) <= MAX_TOLD;

export function isTale(m: unknown): m is Tale {
  const { seconds, falls, dragged } = Object(m) as Record<string, unknown>;
  return isAmount(seconds) && isAmount(falls) && Number.isInteger(falls) && Array.isArray(dragged) && dragged.length === 2 && isAmount(dragged[0]) && isAmount(dragged[1]);
}

/** Whether something that came over a link has the form of a message. */
export function isMessage(m: unknown): m is Message {
  if (typeof m !== 'object' || m === null) return false;
  const { t, run, room, last, buttons, ack, lead, tick, value, data, turn, heard, known, kind, at, way, tale, names } = m as Record<string, unknown>;
  if (!isCount(run)) return false;
  switch (t) {
    case 'hello':
      return isCount(room, MAX_ROOM) && WAYS.includes(way as Way) && (tale === undefined || isTale(tale));
    case 'inputs':
      return (
        Array.isArray(buttons) &&
        buttons.length > 0 &&
        buttons.length <= MAX_BUTTONS &&
        // Array.from, as every() would pass over holes.
        Array.from(buttons).every((b) => isCount(b, ALL_BUTTONS)) &&
        isCount(last) &&
        last >= buttons.length - 1 &&
        isCount(ack) &&
        (lead === undefined || Number.isFinite(lead))
      );
    case 'print':
      return isCount(tick) && isCount(value, 0xffff_ffff);
    case 'state':
      return isCount(tick) && data instanceof Uint8Array;
    case 'pause':
      return isCount(turn, 0xffff_ffff) && isCount(heard, 0xffff_ffff) && typeof known === 'boolean';
    case 'names':
      return isNames(names);
    case 'signal':
      if (kind === 'point') return isPlace(at);
      if (kind === 'count') return isCount(at, 0xffff_ffff);
      return EMOTES.includes(kind as Emote) && at === undefined;
    default:
      return false;
  }
}

function isPlace(at: unknown): boolean {
  const { room, x, y } = Object(at) as Record<string, unknown>;
  return isCount(room, MAX_ROOM) && [x, y].every((n) => Number.isFinite(n) && Math.abs(n as number) <= FAR);
}

/** Makes what is sent through it late and partly lost, like a bad connection. Incoming messages pass straight through. */
export class LagLink implements Link {
  oneWayMs = 0;
  /** Each message takes up to this much longer than `oneWayMs`, so they can overtake each other. */
  jitterMs = 0;
  /** Share of the messages lost, 0 to 1. */
  loss = 0;
  private readonly inner: Link;
  private readonly now: () => number;
  private seed: number;
  /** Ordered by when they are due. */
  private underWay: { due: number; m: Message }[] = [];

  constructor(inner: Link, now: () => number, seed: number) {
    this.inner = inner;
    this.now = now;
    this.seed = seed | 0;
  }

  send(m: Message): void {
    const lost = this.random() < this.loss;
    const due = this.now() + this.oneWayMs + this.random() * this.jitterMs;
    if (lost) return;
    const after = this.underWay.findIndex((other) => other.due > due);
    this.underWay.splice(after < 0 ? this.underWay.length : after, 0, { due, m });
  }

  /** When the next message is due, by the clock given to us; null if none is under way. */
  get nextDue(): number | null {
    return this.underWay[0]?.due ?? null;
  }

  /** Delivers what is due. */
  pump(): void {
    const now = this.now();
    while (this.underWay.length > 0 && this.underWay[0].due <= now) this.inner.send(this.underWay.shift()!.m);
  }

  onMessage(cb: (m: Message) => void): void {
    this.inner.onMessage(cb);
  }

  close(): void {
    this.underWay = [];
    this.inner.close();
  }

  /** From 0 up to but not including 1 (mulberry32). */
  private random(): number {
    this.seed = (this.seed + 0x6d2b79f5) | 0;
    let t = Math.imul(this.seed ^ (this.seed >>> 15), 1 | this.seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  }
}
