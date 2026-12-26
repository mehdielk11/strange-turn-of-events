import type { Vec } from '../math';
import { isClear, type Box, type Room } from '../room';
import { CHAIN_LENGTH, HERO_HALF_HEIGHT, HERO_RADIUS } from '../tuning';

/** What heroes say, by its key. It comes from outside, as the simulation knows nothing of the page. */
type Words = Readonly<Record<string, string>>;

/** From a hero's middle to the feet. */
const HEIGHT = HERO_HALF_HEIGHT + HERO_RADIUS;
const HEROES = ['Wren', 'Bodkin'] as const;

/** What is wrong with a room, in plain words; empty when it is fine. */
export function checkRoom(room: Room, words: Words): string[] {
  const { boxes, ghosts, cracked, bell, bubbles, spawns, exit, fallY } = room;
  // All else is worked out with these.
  const numbers = badNumbers({ ...room, fallY });
  if (numbers.length > 0) return numbers;

  const problems: string[] = [];
  const check = (isFine: boolean, problem: string): void => void (isFine || problems.push(problem));

  check(room.name.trim() !== '', 'it has no name');
  check(boxes.length > 0, 'it has no boxes');
  const sized: [string, Box][] = [
    ...boxes.map((b, i): [string, Box] => [`box ${i + 1}`, b]),
    ...ghosts.map((b, i): [string, Box] => [`ghost platform ${i + 1}`, b]),
    ...cracked.map((b, i): [string, Box] => [`cracked floor ${i + 1}`, b]),
    ['the exit', exit],
    ...bubbles.flatMap(({ when }, i): [string, Box][] => (when === 'start' ? [] : [[`the place of bubble ${i + 1}`, when.inside]])),
    ...(bell ? [['the clapper', bell.clapper] satisfies [string, Box]] : []),
  ];
  for (const [what, b] of sized) check(b.hw > 0 && b.hh > 0, `${what} has no size`);
  if (bell) check(bell.swings > 0, `the bell rings after ${bell.swings} swings`);
  bubbles.forEach(({ words: key }, i) => {
    check(Object.hasOwn(words, key) && words[key].trim() !== '', `bubble ${i + 1} says "${key}", and there are no such words`);
  });
  // Where a hero could be cannot be told in a room of boxes that are none.
  if (problems.length > 0) return problems;

  const solid = [...boxes, ...cracked];
  const lowest = Math.min(...[...solid, ...ghosts].map(top));
  check(fallY <= lowest, `fallY is ${fallY}, above the lowest floor at ${lowest}`);
  spawns.forEach((at, i) => {
    const isFree = isClear(solid, at, at);
    check(isFree, `${HEROES[i]} starts inside a box`);
    const hasFloor = solid.some((b) => Math.abs(at.x - b.x) < b.hw + HERO_RADIUS && top(b) < at.y);
    check(!isFree || hasFloor, `${HEROES[i]} starts with no floor below`);
  });
  const [wren, bodkin] = spawns;
  const x = bodkin.x - wren.x;
  const y = bodkin.y - wren.y;
  const apart = Math.sqrt(x * x + y * y);
  check(apart <= CHAIN_LENGTH, `the heroes start ${Math.floor(apart * 10 + 0.5) / 10} m apart, and the chain is only ${CHAIN_LENGTH} m long`);
  check(!solid.some((b) => crosses(wren, bodkin, b)), 'there is a box between the heroes where they start, and the chain would run through it');
  check([...solid, ...ghosts].some((b) => canStandOn(b, exit, solid)), 'nobody can stand in the exit');
  return problems;
}

/** The rooms themselves, if they are all fine. Otherwise it throws, and names each bad room and what is wrong with it. */
export function checked(rooms: Room[], words: Words): Room[] {
  const bad = rooms.flatMap((room, i) => {
    const problems = checkRoom(room, words);
    return problems.length > 0 ? [`${String(room.name).trim() || `room ${i + 1}`}: ${problems.join('; ')}`] : [];
  });
  if (bad.length > 0) throw new Error(`Damaged level.\n${bad.join('\n')}`);
  return rooms;
}

/** The path to each number in `value` that is missing or endless. */
function badNumbers(value: unknown, path = ''): string[] {
  if (typeof value === 'object' && value !== null) {
    return Object.entries(value).flatMap(([key, inner]) => badNumbers(inner, path ? `${path}.${key}` : key));
  }
  return typeof value === 'string' || Number.isFinite(value) ? [] : [`${path} is not a number`];
}

const top = (b: Box): number => b.y + b.hh;

/** Whether the straight line from `a` to `b` runs through the box, not only along it. */
function crosses(a: Vec, b: Vec, { x, y, hw, hh }: Box): boolean {
  let from = 0;
  let to = 1;
  for (const [start, way, half] of [
    [a.x - x, b.x - a.x, hw],
    [a.y - y, b.y - a.y, hh],
  ]) {
    if (way === 0) {
      if (Math.abs(start) >= half) return false;
      continue;
    }
    const [one, other] = [(-half - start) / way, (half - start) / way];
    from = Math.max(from, Math.min(one, other));
    to = Math.min(to, Math.max(one, other));
  }
  return from < to;
}

/** Whether a hero whose feet are on top of `b` can have the middle in `exit`, without being in a box. */
function canStandOn(b: Box, exit: Box, solid: Box[]): boolean {
  const y = top(b) + HEIGHT;
  if (Math.abs(y - exit.y) > exit.hh) return false;
  const from = Math.max(b.x - b.hw, exit.x - exit.hw);
  const to = Math.min(b.x + b.hw, exit.x + exit.hw);
  // If there is any room, there is some at one end of it or right beside a box.
  const beside = solid.flatMap((o) => [o.x - o.hw - HERO_RADIUS, o.x + o.hw + HERO_RADIUS]);
  return [from, to, ...beside].some((x) => x >= from && x <= to && isClear(solid, { x, y }, { x, y }));
}
