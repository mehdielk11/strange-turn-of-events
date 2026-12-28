import { isTale, MAX_TOLD, type Tale } from '../net/link';
import type { Chapter } from '../sim/levels';
import { DT } from '../sim/tuning';
import type { HeroView, Way, WorldView } from '../sim/world';
import { keep, kept, keyOf, type Mode } from './keep';

export type { Tale };

/** In m/s. Slower than this nobody is dragged, but only leans. */
const DRAGS_FROM = 0.4;
const NOTHING: Tale = { seconds: 0, falls: 0, dragged: [0, 0] };
const copy = (tale: Tale): Tale => ({ ...tale, dragged: [...tale.dragged] });

/** The one with more time in it. If that is the same in both, whoever compares them still finds the same one. */
function longer(a: Tale, b: Tale): Tale {
  const [x, y] = [a, b].map(({ seconds, falls, dragged }) => [seconds, falls, ...dragged]);
  const i = x.findIndex((n, i) => n !== y[i]);
  return i < 0 || x[i] > y[i] ? a : b;
}

/** Counts what happens in a chapter, from its first room to its end. It goes on after a reload: this browser keeps it. */
export class Story {
  private tale: Tale;
  private last: { tick: number; room: number } | null = null;

  private readonly key: string;

  constructor(chapter: Chapter, mode: Mode = 'online', way?: Way) {
    this.key = keyOf('tale', chapter, mode, way);
    this.tale = this.load();
  }

  /**
   * Two players begin a run in this room, and these are their tales: both go on with the longer one, or begin a new one
   * if they start in the first room. From there on both count the same, as they see the same ticks.
   */
  agree(mine: Tale, theirs: Tale, room: number): void {
    this.tale = copy(room === 0 ? NOTHING : longer(mine, theirs));
    this.last = null;
  }

  /** Call with the world at every tick that is certain. The same one may come again. */
  see(view: WorldView): void {
    const { tick, room, since, finished } = view;
    const { last } = this;
    if (last?.tick === tick) return;
    // A new start, or the first look at the game: only what begins in the first room begins anew.
    if ((!last || tick < last.tick || last.room > 0) && room === 0 && since <= 1) this.tale = copy(NOTHING);
    if (last && room !== last.room) this.save();
    this.last = { tick, room };
    // Where a run begins no time has passed, and not everybody gets to see it.
    if (finished || tick === 0) return;
    this.tale.seconds += DT;
    if (view.chained && view.taut) this.pull(view);
  }

  /** Somebody fell. */
  fell(): void {
    this.tale.falls++;
  }

  get told(): Tale {
    const { seconds, falls, dragged } = this.tale;
    const most = (n: number): number => Math.min(n, MAX_TOLD);
    return { seconds: most(seconds), falls: most(falls), dragged: [most(dragged[0]), most(dragged[1])] };
  }

  save(): void {
    keep(this.key, JSON.stringify(this.told));
  }

  private load(): Tale {
    try {
      const tale: unknown = JSON.parse(kept(this.key) ?? 'null');
      if (isTale(tale)) return copy(tale);
    } catch {
      // Damaged.
    }
    return copy(NOTHING);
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
