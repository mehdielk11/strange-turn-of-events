import type { Bubble, Room } from '../sim/room';
import { distanceTo } from '../sim/room';
import type { WorldView } from '../sim/world';

/** Ticks for which a bubble is there. */
const SHOWN_TICKS = 210;

/** What a hero says at the moment. */
export type Saying = { who: 0 | 1; words: string };

/** What the heroes say in a room: each bubble once in a visit, and one at a time. */
export class Bubbles {
  private visit = '';
  private tick = 0;
  /** Not said yet. */
  private left: Bubble[] = [];
  /** Due, but another one is there. */
  private waiting: Bubble[] = [];
  private shown: { saying: Saying; until: number } | null = null;

  /** `words` has what each of the rooms' keys stands for. */
  constructor(
    private readonly rooms: Room[],
    private readonly words: Readonly<Record<string, string>>,
  ) {}

  /** Something that is said now, whatever else is said. */
  say(saying: Saying): void {
    this.shown = { saying, until: this.tick + SHOWN_TICKS };
  }

  /** Call every frame with the world that is shown. */
  see({ room, tick, since, heroes }: WorldView): Saying | null {
    const visit = `${room} ${tick - since}`;
    // Ticks are counted from 0 again when the game begins anew.
    if (visit !== this.visit || tick < this.tick) {
      this.visit = visit;
      this.left = this.rooms[room].bubbles;
      this.waiting = [];
      this.shown = null;
    }
    this.tick = tick;
    const isDue = ({ who, when }: Bubble): boolean => when === 'start' || distanceTo(when.inside, heroes[who].pos) === 0;
    this.waiting.push(...this.left.filter(isDue));
    this.left = this.left.filter((b) => !this.waiting.includes(b));
    if (this.shown && tick >= this.shown.until) this.shown = null;
    const next = this.shown ? undefined : this.waiting.shift();
    if (next) this.shown = { saying: { who: next.who, words: this.words[next.words] }, until: tick + SHOWN_TICKS };
    return this.shown?.saying ?? null;
  }
}
