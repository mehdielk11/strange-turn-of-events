/** What the two heroes are called. An empty one leaves the hero the usual name. */
export type Names = readonly [wren: string, bodkin: string];

export const USUAL_NAMES: Names = ['Wren', 'Bodkin'];
export const NOT_NAMED: Names = ['', ''];
/** In letters. More would not fit over a hero's head. */
export const MAX_NAME = 12;

/** What is left of a text as a name: one line, no signs that can't be seen, not too long. */
export const cleanName = (text: string): string => [...text.replace(/[\p{C}\s]+/gu, ' ').trim()].slice(0, MAX_NAME).join('').trim();

/** Whether these are names as `cleanName` leaves them. They may come from the friend's computer. */
export const isNames = (names: unknown): names is Names =>
  Array.isArray(names) && names.length === 2 && Array.from(names).every((name) => typeof name === 'string' && cleanName(name) === name);

/** The names to show. */
export const shownNames = (names: Names): Names => [names[0] || USUAL_NAMES[0], names[1] || USUAL_NAMES[1]];

/** What two players far away from each other both see: whoever plays a hero names it, or else the other one does. */
export function agreedNames(mine: Names, theirs: Names, me: 0 | 1): Names {
  const name = (hero: 0 | 1): string => (hero === me ? mine[hero] || theirs[hero] : theirs[hero] || mine[hero]);
  return [name(0), name(1)];
}
