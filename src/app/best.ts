import type { Chapter } from '../sim/levels';
import type { Room } from '../sim/room';
import type { HeroView, Way } from '../sim/world';
import { keep, kept, keyOf, type Mode } from './keep';

/** Metres of tower that each part of it has. */
export const PART = 50;
/** From a hero's middle to the feet. */
const FEET = 0.5;

/** How high up the tower the higher of the two is, in whole metres. In a room that is no climb it is the same everywhere. */
export function heightIn({ up = 0, tall }: Room, { heroes }: { heroes: readonly Pick<HeroView, 'pos'>[] }): number {
  if (!tall) return up;
  const above = Math.max(...heroes.map(({ pos }) => pos.y)) - FEET;
  return up + Math.floor(Math.max(0, Math.min(PART, above + 0.05)));
}

/** How high the tower is. */
export const topOf = ({ rooms }: Chapter): number => Math.max(...rooms.map(({ up = 0 }) => up)) + PART;
/** How many small bells are hidden in it. */
export const bellsIn = ({ rooms }: Chapter): number => rooms.reduce((sum, { chimes = [] }) => sum + chimes.length, 0);

/** What a pair has to be proud of: how high they have been, the least time to the top in seconds, and the bells they have found. */
export class Best {
  height = 0;
  seconds: number | null = null;
  private readonly found = new Set<string>();
  private readonly key: string;
  /** Bells count together, however they were found. */
  private readonly bellsKey: string;

  constructor(
    private readonly chapter: Chapter,
    mode: Mode,
    way: Way,
  ) {
    this.key = keyOf('best', chapter, mode, way);
    this.bellsKey = keyOf('bells', chapter, 'online', 'lanterns');
    const { height, seconds } = read(this.key) as Partial<Record<'height' | 'seconds', unknown>>;
    if (Number.isInteger(height) && (height as number) >= 0) this.height = Math.min(height as number, topOf(chapter));
    if (Number.isFinite(seconds) && (seconds as number) > 0) this.seconds = seconds as number;
    const bells = read(this.bellsKey);
    if (Array.isArray(bells)) for (const bell of bells) if (this.exists(bell)) this.found.add(bell);
  }

  get bells(): number {
    return this.found.size;
  }

  /** They are this high and stand there, for certain. */
  reach(height: number): void {
    if (height <= this.height) return;
    this.height = height;
    this.save();
  }

  /** They have come to the top in this time. Whether that is a new record: the first time is none. */
  finish(seconds: number): boolean {
    const last = this.seconds;
    this.height = topOf(this.chapter);
    if (last === null || seconds < last) this.seconds = seconds;
    this.save();
    return last !== null && seconds < last;
  }

  /** The bell with this number in its room was touched. Whether it is a new one. */
  find(room: number, n: number): boolean {
    const bell = `${room}:${n}`;
    if (this.found.has(bell)) return false;
    this.found.add(bell);
    keep(this.bellsKey, JSON.stringify([...this.found]));
    return true;
  }

  private save(): void {
    keep(this.key, JSON.stringify({ height: this.height, seconds: this.seconds }));
  }

  private exists(bell: unknown): bell is string {
    const [, room, n] = /^(\d+):(\d+)$/.exec(String(bell)) ?? [];
    return n !== undefined && this.chapter.rooms[Number(room)]?.chimes?.[Number(n)] !== undefined;
  }
}

/** What is kept there; an empty object if it is nothing, or damaged. */
function read(key: string): object {
  try {
    const found: unknown = JSON.parse(kept(key) ?? '{}');
    return typeof found === 'object' && found !== null ? found : {};
  } catch {
    return {};
  }
}
