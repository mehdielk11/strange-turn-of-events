import type { Chapter } from '../sim/levels';
import type { Way } from '../sim/world';

/** Who plays: two friends far away from each other, or two at this keyboard. Each kind of game goes on for itself. */
export type Mode = 'online' | 'here';

/** Where something about a chapter is kept. Each way to play goes on for itself, too. */
export const keyOf = (what: 'room' | 'tale' | 'best' | 'bells', { id }: Chapter, mode: Mode, way: Way = 'lanterns'): string =>
  `strange-turn-${what}-${id}${mode === 'here' ? '-one-keyboard' : ''}${way === 'lanterns' ? '' : `-${way}`}`;

/** What the browser would not keep, as it is blocked or full. It lasts as long as this page. */
const unkept = new Map<string, string>();

/** What is kept there; null if nothing is. */
export function kept(key: string): string | null {
  const here = unkept.get(key);
  if (here !== undefined) return here;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Keeps it in this browser, from one page to the next. */
export function keep(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
    unkept.delete(key);
  } catch {
    // What the browser holds is older.
    unkept.set(key, value);
  }
}
