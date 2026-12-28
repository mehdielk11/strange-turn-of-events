import type { Emote, PlayerSignal } from '../net/link';
import type { Signs } from '../render/signalsArt';
import type { Vec } from '../sim/math';
import { distanceTo, type Room } from '../sim/room';
import type { WorldView } from '../sim/world';
import { Bubbles } from '../ui/bubbles';

// All of this is counted in ticks, so it stands still when the game does.
const POINT_TICKS = 180;
const EMOTE_TICKS = 120;
/** Each of 3, 2 and 1 lasts this long, and GO too. */
const BEAT_TICKS = 45;
/** From pressing to GO. The 3 lasts a little longer, so that the friend sees it too when the line is slow. */
const COUNT_TICKS = 3 * BEAT_TICKS + 15;
/** The two worlds are never this far apart. */
const APART_TICKS = 60;

/** Most signals in a second. */
const MOST = 3;
/** What one side holds back is a little more, as the line may bring closer together what was sent in time. */
const SEND_MS = 1250;
const TAKE_MS = 1000;

/** After this many falls and resets in one room somebody shows the way. */
const FAILS = 4;

export type SignalKind = PlayerSignal['kind'];

/** What the two players tell each other without words, and what the game itself has to say. It never changes the world. */
export class Signals {
  private world: WorldView | null = null;
  private readonly marks: ({ room: number; at: Vec; until: number } | null)[] = [null, null];
  private readonly emotes: ({ kind: Emote; until: number } | null)[] = [null, null];
  /** How many emotes each has made. */
  private readonly made: [number, number] = [0, 0];
  /** The tick on which GO falls. */
  private go: number | null = null;
  private readonly bubbles: Bubbles;
  /** How far they have come in this room since the last failure: which of its hints counts, 0 for `hint`. */
  private reached = { since: '', hint: 0 };
  private readonly sending: () => boolean;
  private readonly taking: () => boolean;

  /** `now` is in ms. `words` are those of the rooms' bubbles. */
  constructor(
    private readonly player: 0 | 1,
    private readonly rooms: Room[],
    private readonly send: (s: PlayerSignal) => void,
    now: () => number,
    words: Readonly<Record<string, string>>,
  ) {
    this.bubbles = new Bubbles(rooms, words);
    this.sending = atMost(MOST, SEND_MS, now);
    this.taking = atMost(MOST, TAKE_MS, now);
  }

  /** This player signals. `place` is where to point; without it, it is where the own hero is. */
  press(kind: SignalKind, place?: Vec): void {
    const { world, player } = this;
    if (!world) return;
    // One count at a time.
    if (kind === 'count' && this.go !== null && this.go > world.tick) return;
    if (!this.sending()) return;
    const { x, y } = place ?? world.heroes[player].pos;
    const signal: PlayerSignal =
      kind === 'point' ? { kind, at: { room: world.room, x, y } } : kind === 'count' ? { kind, at: world.tick + COUNT_TICKS } : { kind };
    this.use(player, signal);
    this.send(signal);
  }

  /** A hero has something to say of what just happened. */
  comment(who: 0 | 1, words: string): void {
    this.bubbles.say({ who, words });
  }

  /** The partner signals. */
  take(signal: PlayerSignal): void {
    if (this.world && this.taking()) this.use(this.player === 0 ? 1 : 0, signal);
  }

  /** Call every frame with the world as it is and as it is shown. No guess can change the world of tick `certain` any more. */
  see(world: WorldView, shown: WorldView, certain: number): Signs {
    const { tick } = world;
    if (this.world && tick < this.world.tick) this.beginAnew();
    this.world = world;
    const { fails, failedAt } = shown;
    return {
      marks: this.marks.flatMap((m, who) => (m && tick < m.until && m.room === shown.room ? [{ who: who as 0 | 1, ...m.at }] : [])),
      count: this.countAt(tick),
      emotes: this.emotes.map((e) => (e && tick < e.until ? e.kind : null)) as Signs['emotes'],
      made: [...this.made],
      bubble: this.bubbles.see(shown),
      crow: failedAt !== null && fails - (failedAt <= certain ? 0 : 1) >= FAILS,
      hint: this.hintFor(shown),
    };
  }

  /** Where the crow sits. */
  private hintFor({ room, fails, heroes }: WorldView): Vec {
    const { hint, hints = [] } = this.rooms[room];
    const since = `${room} ${fails}`;
    if (since !== this.reached.since) this.reached = { since, hint: 0 };
    const now = hints.findLastIndex(({ inside }) => heroes.some(({ pos }) => distanceTo(inside, pos) === 0)) + 1;
    this.reached.hint = Math.max(this.reached.hint, now);
    return this.reached.hint === 0 ? hint : hints[this.reached.hint - 1].at;
  }

  private use(who: 0 | 1, signal: PlayerSignal): void {
    const { tick } = this.world!;
    if (signal.kind === 'point') {
      const { room, x, y } = signal.at;
      this.marks[who] = { room, at: { x, y }, until: tick + POINT_TICKS };
    } else if (signal.kind === 'count') {
      // One that is over, or too far ahead to be meant.
      if (signal.at <= tick || signal.at > tick + COUNT_TICKS + APART_TICKS) return;
      // If both have pressed at the same time, the earlier one counts, for both.
      const isOn = this.go !== null && this.go > tick;
      this.go = isOn ? Math.min(this.go!, signal.at) : signal.at;
    } else {
      this.emotes[who] = { kind: signal.kind, until: tick + EMOTE_TICKS };
      this.made[who]++;
    }
  }

  private countAt(tick: number): string | null {
    const left = this.go === null ? -Infinity : this.go - tick;
    if (left > 0) return String(Math.min(3, Math.ceil(left / BEAT_TICKS)));
    return left > -BEAT_TICKS ? 'GO!' : null;
  }

  /** Ticks are counted from 0 again, as a page was loaded anew. */
  private beginAnew(): void {
    this.marks.fill(null);
    this.emotes.fill(null);
    this.go = null;
  }
}

/** Allows something at most `most` times in any `ms`. */
function atMost(most: number, ms: number, now: () => number): () => boolean {
  let times: number[] = [];
  return () => {
    times = times.filter((at) => now() - at < ms);
    if (times.length >= most) return false;
    times.push(now());
    return true;
  };
}
