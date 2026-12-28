import type { Chapter } from '../sim/levels';
import type { Way } from '../sim/world';
import { keep, kept, keyOf, type Mode } from './keep';

/** The furthest room that was reached; the first, if what the browser holds is damaged. */
export function savedRoom(chapter: Chapter, mode: Mode = 'online', way?: Way): number {
  const found = kept(keyOf('room', chapter, mode, way)) ?? '';
  const room = /^\d+$/.test(found) ? Number(found) : 0;
  return room < chapter.rooms.length ? room : 0;
}

/** Both have come into this room. An earlier one than before changes nothing, except the first: they start over. */
export function saveRoom(chapter: Chapter, into: number, mode: Mode = 'online', way?: Way): void {
  // Nobody can begin in the middle of a fall: that is for who has just rung the bell.
  const room = chapter.rooms[into - 1]?.topples ? into - 1 : into;
  if (room !== 0 && room <= savedRoom(chapter, mode, way)) return;
  keep(keyOf('room', chapter, mode, way), String(room));
}
