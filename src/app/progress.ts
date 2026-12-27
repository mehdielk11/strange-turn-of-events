import type { Chapter } from '../sim/levels';

/** How far a player has come. This browser keeps it, as the number of a room for each chapter. */
const keyOf = ({ id }: Chapter): string => `strange-turn-room-${id}`;
/** For when the browser keeps nothing. */
const reached = new Map<string, number>();

/** The furthest room that was reached; the first, if what the browser holds is damaged. */
export function savedRoom(chapter: Chapter): number {
  let kept: string | null = null;
  try {
    kept = localStorage.getItem(keyOf(chapter));
  } catch {
    // Storage is blocked.
  }
  if (kept === null) return reached.get(chapter.id) ?? 0;
  const room = /^\d+$/.test(kept) ? Number(kept) : 0;
  return room < chapter.rooms.length ? room : 0;
}

/** Both have come into this room. An earlier one than before changes nothing, except the first: they start over. */
export function saveRoom(chapter: Chapter, into: number): void {
  // Nobody can begin in the middle of a fall: that is for who has just rung the bell.
  const room = chapter.rooms[into - 1]?.topples ? into - 1 : into;
  if (room !== 0 && room <= savedRoom(chapter)) return;
  reached.set(chapter.id, room);
  try {
    localStorage.setItem(keyOf(chapter), String(room));
  } catch {
    // Then it lasts as long as this page.
  }
}
