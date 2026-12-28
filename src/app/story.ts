import type { Chapter } from '../sim/levels';
import { DT } from '../sim/tuning';
import type { HeroView, WorldView } from '../sim/world';

/** What the ending tells: seconds of play, falls, and how many metres Wren was dragged by Bodkin, and he by her. */
export type Tale = { seconds: number; falls: number; dragged: [wren: number, bodkin: number] };

const keyOf = ({ id }: Chapter): string => `strange-turn-tale-${id}`;
/** In m/s. Slower than this nobody is dragged, but only leans. */
const DRAGS_FROM = 0.4;
const isAmount = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0;

/** Counts what happens in a chapter, from its first room to its end. It goes on after a reload: this browser keeps it. */
export class Story {
  private tale: Tale = { seconds: 0, falls: 0, dragged: [0, 0] };
  private last: { tick: number; room: number } | null = null;

  constructor(private readonly chapter: Chapter) {}

  /** Call with the world at every tick that is certain. The same one may come again. */
  see(view: WorldView): void {
    const { tick, room, since, finished } = view;
    const { last } = this;
    if (last?.tick === tick) return;
    // A new start, or the first look at the game: only what begins in the first room begins anew.
    if (!last || tick < last.tick || (room === 0 && last.room > 0)) {
      if (room === 0 && since <= 1) this.tale = { seconds: 0, falls: 0, dragged: [0, 0] };
      else if (!last) this.load();
    }
    if (last && room !== last.room) this.save();
    this.last = { tick, room };
    if (finished) return;
    this.tale.seconds += DT;
    if (view.chained && view.taut) this.pull(view);
  }

  /** Somebody fell. */
  fell(): void {
    this.tale.falls++;
  }

  get told(): Tale {
    return { ...this.tale, dragged: [...this.tale.dragged] };
  }

  save(): void {
    try {
      localStorage.setItem(keyOf(this.chapter), JSON.stringify(this.tale));
    } catch {
      // Then a reload begins to count anew.
    }
  }

  private load(): void {
    try {
      const { seconds, falls, dragged } = Object(JSON.parse(localStorage.getItem(keyOf(this.chapter)) ?? 'null')) as Partial<Tale>;
      if (!isAmount(seconds) || !isAmount(falls) || !Array.isArray(dragged) || dragged.length !== 2 || !dragged.every(isAmount)) return;
      this.tale = { seconds, falls, dragged: [dragged[0], dragged[1]] };
    } catch {
      // Blocked or damaged.
    }
  }

  /** Along a tight chain, whoever moves away from it drags the one who is drawn into it. */
  private pull({ heroes: [wren, bodkin], bends }: WorldView): void {
    const intoChain = (hero: HeroView, next: { x: number; y: number }): number => {
      const [dx, dy] = [next.x - hero.pos.x, next.y - hero.pos.y];
      return (hero.vel.x * dx + hero.vel.y * dy) / (Math.hypot(dx, dy) || 1);
    };
    const [a, b] = [intoChain(wren, bends[0] ?? bodkin.pos), intoChain(bodkin, bends.at(-1) ?? wren.pos)];
    if (a > DRAGS_FROM && b < 0) this.tale.dragged[0] += a * DT;
    if (b > DRAGS_FROM && a < 0) this.tale.dragged[1] += b * DT;
  }
}
