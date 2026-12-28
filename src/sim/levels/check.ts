import { chainAtFirst, pathLength } from '../chainPath';
import type { Vec } from '../math';
import { crosses, distanceTo, isClear, isInside, toppled, type Box, type Room } from '../room';
import { CHAIN_LENGTH, HERO_HALF_HEIGHT, HERO_RADIUS } from '../tuning';

/** What heroes say, by its key. It comes from outside, as the simulation knows nothing of the page. */
type Words = Readonly<Record<string, string>>;

/** From a hero's middle to the feet. */
const HEIGHT = HERO_HALF_HEIGHT + HERO_RADIUS;
const HEROES = ['Wren', 'Bodkin'] as const;
/** A bubble has fewer words than this. */
const WORDS = 10;
/** What is this many metres beyond all boxes is far outside. */
const FAR = 5;
/** Heroes may start a little above the floor. */
const ABOVE_FLOOR = 0.3;
/**
 * Floor that a hero needs on either side to start from, unless a wall comes sooner. Who holds a key has moved up to 1.5 m
 * before the new room is seen.
 */
const START_FLOOR = 2;
/** A step down of this much still is no fall. */
const STEP_DOWN = 0.5;

/** What is wrong with a room, in plain words; empty when it is fine. */
export function checkRoom(room: Room, words: Words): string[] {
  // All else is worked out with these.
  const gaps = missing(room);
  if (gaps.length > 0) return gaps;
  const { boxes, ghosts, cracked, bell, bubbles, spawns, exit, chainFrom, fallY, hint, hints = [], winds = [], chimes = [], tall } = room;

  const problems: string[] = [];
  const check = (isFine: boolean, problem: string): void => void (isFine || problems.push(problem));

  check(room.name.trim() !== '', 'it has no name');
  check(boxes.length > 0, 'it has no boxes');
  const props: [string, Box][] = [
    ...ghosts.map((b, i): [string, Box] => [`ghost platform ${i + 1}`, b]),
    ...cracked.map((b, i): [string, Box] => [`cracked floor ${i + 1}`, b]),
    ...(bell ? [['the clapper', bell.clapper] satisfies [string, Box]] : []),
  ];
  const sized: [string, Box][] = [
    ...boxes.map((b, i): [string, Box] => [`box ${i + 1}`, b]),
    ...props,
    ['the exit', exit],
    ...(chainFrom ? [['chainFrom', chainFrom] satisfies [string, Box]] : []),
    ...bubbles.flatMap(({ when }, i): [string, Box][] => (when === 'start' ? [] : [[`the place of bubble ${i + 1}`, when.inside]])),
  ];
  winds.forEach(({ inside, push, every, lasts }, i) => {
    sized.push([`the place of wind ${i + 1}`, inside]);
    check(push !== 0, `wind ${i + 1} does not blow`);
    check(lasts > 0 && lasts < every, `wind ${i + 1} lasts ${lasts} of every ${every} steps, and never begins or never ends`);
  });
  check(winds.length === 0 || tall === true, 'it has wind, and only a tall room can');
  for (const [what, b] of sized) check(b.hw > 0 && b.hh > 0, `${what} has no size`);
  if (bell) check(bell.swings > 0, `the bell rings after ${bell.swings} swings`);
  bubbles.forEach(({ words: key }, i) => {
    const said = Object.hasOwn(words, key) ? words[key].trim() : '';
    check(said !== '', `bubble ${i + 1} says "${key}", and there are no such words`);
    const count = said.split(/\s+/).length;
    check(count < WORDS, `bubble ${i + 1} has ${count} words, and there must be under ten`);
  });
  // Where a hero could be cannot be told in a room of boxes that are none.
  if (problems.length > 0) return problems;

  const buried = (what: string) => (b: Box, i: number): void => {
    const around = boxes.findIndex((o) => Math.abs(b.x - o.x) <= o.hw - b.hw && Math.abs(b.y - o.y) <= o.hh - b.hh);
    check(around < 0, `${what} ${i + 1} is buried in box ${around + 1}`);
  };
  ghosts.forEach(buried('ghost platform'));
  cracked.forEach(buried('cracked floor'));

  props.forEach(([what, b], i) => {
    for (const [other, o] of props.slice(i + 1)) check(!overlap(b, o), `${what} and ${other} overlap`);
  });

  const [left, right] = [Math.min(...boxes.map((b) => b.x - b.hw)), Math.max(...boxes.map((b) => b.x + b.hw))];
  const [bottom, ceiling] = [Math.min(...boxes.map((b) => b.y - b.hh)), Math.max(...boxes.map(top))];
  const isNear = ({ x, y }: Vec): boolean => x > left - FAR && x < right + FAR && y > bottom - FAR && y < ceiling + FAR;
  const marks: [string, Vec][] = [
    ['the hint', hint],
    ...hints.flatMap(({ inside, at }, i): [string, Vec][] => [[`hint ${i + 2}`, at], [`the place of hint ${i + 2}`, inside]]),
    ...(bell ? ([['the bell', bell.at], ['the clapper', bell.clapper]] satisfies [string, Vec][]) : []),
    ...bubbles.flatMap(({ when }, i): [string, Vec][] => (when === 'start' ? [] : [[`the place of bubble ${i + 1}`, when.inside]])),
    ...winds.map(({ inside }, i): [string, Vec] => [`the place of wind ${i + 1}`, inside]),
    ...chimes.map((at, i): [string, Vec] => [`hidden bell ${i + 1}`, at]),
  ];
  for (const [what, at] of marks) check(isNear(at), `${what} is far outside the room`);
  chimes.forEach((at, i) => check(!boxes.some((b) => distanceTo(b, at) < 0.15), `hidden bell ${i + 1} is inside a box`));
  // Nobody is put back there.
  const isFloor = (b: Box): boolean =>
    top(b) <= Math.min(...spawns.map(({ y }) => y)) &&
    [b.x - b.hw, b.x + b.hw].every((x) => boxes.some((wall) => wall !== b && top(wall) > top(b) + 2 * STEP_DOWN && Math.abs(wall.x - x) < wall.hw + 1e-6));
  check(!tall || boxes.some(isFloor), 'it is tall, and has no floor from wall to wall to fall on');

  const solid = [...boxes, ...cracked, ...(bell && !bell.loose ? [bell.clapper] : [])];
  const lowest = Math.min(...[...solid, ...ghosts].map(top));
  check(fallY <= lowest, `fallY is ${fallY}, above the lowest floor at ${lowest}`);
  spawns.forEach((at, i) => {
    const isFree = isClear(solid, at, at);
    check(isFree, `${HEROES[i]} starts inside a box`);
    const hasFloor = solid.some((b) => Math.abs(at.x - b.x) < b.hw + HERO_RADIUS && top(b) < at.y);
    check(!isFree || hasFloor, `${HEROES[i]} starts with no floor below`);
    if (isFree && hasFloor) for (const problem of badStart(at, solid)) check(false, `${HEROES[i]} ${problem}`);
    ghosts.forEach((b, g) => check(!isInside(b, at), `${HEROES[i]} starts inside ghost platform ${g + 1}`));
    check(Math.abs(at.x - exit.x) > exit.hw || Math.abs(at.y - exit.y) > exit.hh, `${HEROES[i]} starts in the exit`);
  });
  const chain = chainAtFirst(room);
  const apart = pathLength(chain);
  if (chainFrom) {
    const holdsExit = Math.abs(exit.x - chainFrom.x) <= chainFrom.hw - exit.hw && Math.abs(exit.y - chainFrom.y) <= chainFrom.hh - exit.hh;
    check(holdsExit, 'the exit is not inside chainFrom, so they could get there without the chain');
  } else {
    check(apart <= CHAIN_LENGTH, `the heroes start ${inTenths(apart)} m apart, and the chain is only ${CHAIN_LENGTH} m long`);
    check(!chain.some((p, i) => i > 0 && solid.some((b) => crosses(chain[i - 1], p, b))), 'there is a box between the heroes where they start, and the chain would run through it');
  }
  // It ends when the bell has rung.
  if (room.topples) check(bell !== undefined, 'it topples when its bell rings, and has none');
  else check([...solid, ...ghosts].some((b) => canStandOn(b, exit, solid)), 'nobody can stand in the exit');
  return problems;
}

/** The rooms themselves, if they are all fine. Otherwise it throws, and names each bad room and what is wrong with it. */
export function checked(rooms: Room[], words: Words): Room[] {
  const bad = rooms.flatMap((room, i) => {
    const problems = checkRoom(room, words);
    if (problems.length === 0 && room.topples && rooms[i + 1] && !isToppled(rooms[i + 1], room)) {
      problems.push('it topples, and the next room is not this one turned on its side');
    }
    const name = typeof room?.name === 'string' ? room.name.trim() : '';
    return problems.length > 0 ? [`${name || `room ${i + 1}`}: ${problems.join('; ')}`] : [];
  });
  if (bad.length > 0) throw new Error(`Damaged level.\n${bad.join('\n')}`);
  return rooms;
}

/** Whether `room` is what `standing` becomes when it topples: heroes and chain go on in it from where they are. */
function isToppled(room: Room, standing: Room): boolean {
  const { boxes, ghosts, cracked, bell, turns } = toppled(standing);
  return JSON.stringify([boxes, ghosts, cracked, bell, turns]) === JSON.stringify([room.boxes, room.ghosts, room.cracked, room.bell, room.turns]);
}

/** What a room must have, but does not: levels are plain data, and a typing mistake may leave out anything. */
function missing(room: unknown): string[] {
  const problems: string[] = [];
  type Check = (value: unknown, path: string) => void;
  const number: Check = (value, path) => void (Number.isFinite(value) || problems.push(`${path} is not a number`));
  const text: Check = (value, path) => void (typeof value === 'string' || problems.push(`${path} is missing`));
  const fields = (checks: Record<string, Check>): Check => (value, path) => {
    if (typeof value !== 'object' || value === null) return void problems.push(`${path || 'the room'} is missing`);
    for (const [key, check] of Object.entries(checks)) check((value as Record<string, unknown>)[key], path ? `${path}.${key}` : key);
  };
  const list = (check: Check, length?: number): Check => (value, path) => {
    if (value === undefined || value === null) problems.push(`${path} is missing`);
    else if (!Array.isArray(value)) problems.push(`${path} is not a list`);
    else if (length !== undefined && value.length !== length) problems.push(`${path} has ${value.length} entries instead of ${length}`);
    else value.forEach((entry, i) => check(entry, `${path}.${i}`));
  };
  const place = fields({ x: number, y: number });
  const sized = fields({ x: number, y: number, hw: number, hh: number });
  const bell = fields({ at: place, clapper: sized, swings: number });
  fields({
    name: text,
    boxes: list(sized),
    ghosts: list(sized),
    cracked: list(sized),
    bell: (value, path) => void (value === undefined || bell(value, path)),
    chainFrom: (value, path) => void (value === undefined || sized(value, path)),
    noReturn: (value, path) => void (value === undefined || list(sized)(value, path)),
    chainOver: (value, path) => void (value === undefined || place(value, path)),
    spawns: list(place, 2),
    exit: sized,
    fallY: number,
    bubbles: list(
      fields({
        who: (value, path) => void (value === 0 || value === 1 || problems.push(`${path} is neither 0 nor 1`)),
        words: text,
        when: (value, path) => void (value === 'start' || fields({ inside: sized })(value, path)),
      }),
    ),
    hint: place,
    up: (value, path) => void (value === undefined || number(value, path)),
    winds: (value, path) => void (value === undefined || list(fields({ inside: sized, push: number, every: number, lasts: number }))(value, path)),
    chimes: (value, path) => void (value === undefined || list(place)(value, path)),
    hints: (value, path) => void (value === undefined || list(fields({ inside: sized, at: place }))(value, path)),
  })(room, '');
  return problems;
}

/** What is wrong with a start that has a floor somewhere below. */
function badStart(at: Vec, solid: Box[]): string[] {
  const feet = at.y - HEIGHT;
  const under = solid.filter((b) => Math.abs(at.x - b.x) < b.hw + HERO_RADIUS && top(b) < at.y);
  const height = feet - Math.max(...under.map(top));
  if (height > ABOVE_FLOOR) return [`starts ${inTenths(height)} m above the floor`];
  return ([-1, 1] as const).flatMap((way) => {
    const floor = floorBeside(at.x, feet - height, way, solid);
    // Numbers such as 0.1 are not exact.
    if (floor > START_FLOOR - 1e-6) return [];
    return [`has only ${inTenths(floor)} m of floor on the ${way < 0 ? 'left' : 'right'} to start from`];
  });
}

/** How far a hero with the feet at `y` can walk from `x` to one side and not fall; endless if it ends at a wall. */
function floorBeside(x: number, y: number, way: -1 | 1, solid: Box[]): number {
  const near = (b: Box): number => way * b.x - b.hw;
  const walls = solid.filter((b) => top(b) > y + 0.05 && b.y - b.hh < y + 2 * HEIGHT && near(b) >= way * x);
  const wall = Math.min(...walls.map(near));
  const floors = solid.filter((b) => top(b) <= y + 0.05 && top(b) >= y - STEP_DOWN);
  let end = way * x;
  for (;;) {
    const next = Math.max(...floors.filter((b) => near(b) <= end + 1e-6).map((b) => way * b.x + b.hw));
    if (!(next > end)) break;
    end = next;
  }
  return wall <= end + 1e-6 ? Infinity : end - way * x;
}

const inTenths = (metres: number): number => Math.floor(metres * 10 + 0.5) / 10;

/** Whether two boxes share some room. Those that only touch do not; numbers such as 0.1 are not exact. */
const overlap = (a: Box, b: Box): boolean =>
  Math.abs(a.x - b.x) < a.hw + b.hw - 1e-6 && Math.abs(a.y - b.y) < a.hh + b.hh - 1e-6;

const top = (b: Box): number => b.y + b.hh;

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
