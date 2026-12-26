import { bell } from '../../../src/sim/levels/bell';
import { firstSteps } from '../../../src/sim/levels/firstSteps';
import { ghostStairs } from '../../../src/sim/levels/ghostStairs';
import { rottenFloors } from '../../../src/sim/levels/rottenFloors';
import { snap } from '../../../src/sim/levels/snap';
import type { Room } from '../../../src/sim/room';
import { asFarAsItGoes, brace, climb, glow, heavy, jump, on, runOff, stay, swapped, swing, until, upStairs, wait, walk, type Act, type Leg, type Spot, type Stair } from '../steps';

/** How each room of the chapter is solved, in words. `record` makes of it what is pressed. */

const theSnap = (): Leg[] => [
  {
    name: 'to the cauldron and up the stairs',
    from: [on(-8, 9, 0), on(-8, -3.8, 2.6)],
    steps: [
      [walk(-1.2), jump(-3)],
      [wait, walk(-1.6)],
      [jump(1.4), jump(1)],
      [walk(2.8), walk(2.6)],
      [jump(4.4), jump(4.2)],
      [jump(6.8), jump(6.6)],
      [walk(7.4), walk(7)],
      [stay, stay],
    ],
  },
];

/** Whoever does which: the same legs, and those with the heroes in each other's place. */
const eitherWay = (...legs: Leg[]): Leg[] => legs.flatMap((leg) => [swapped(leg), leg]);

/** Anywhere on these steps. */
const onStair = (stair: Stair): Spot => {
  const xs = stair.map(([x]) => x);
  return on(Math.min(...xs) - 0.7, Math.max(...xs) + 0.7, stair[0][1], stair[stair.length - 1][1]);
};

/** The second one across: off the edge into the arms of who stands on the stairs already, and up the chain. */
const follow = (stair: Stair, way: -1 | 1, off: Act = runOff(way)): Leg['steps'] => [
  [wait, asFarAsItGoes(upStairs(stair))],
  [wait, brace],
  [off, brace],
  [climb(stair[0][1]), brace],
  [upStairs(stair), wait],
];

/** A gap from `edge` to a stair. Wren braces `back` from the edge, Bodkin swings; then he holds and she comes after. */
const across = (name: string, near: Spot, edge: number, back: number, stair: Stair): Leg[] =>
  eitherWay(
    {
      name,
      from: [near, near],
      steps: [
        [walk(edge - back), walk(edge - 0.6)],
        [brace, runOff(1)],
        [brace, swing(stair)],
        ...follow(stair, 1),
      ],
    },
    { name: `${name}: the other follows`, from: [near, onStair(stair)], steps: follow(stair, 1) },
  );

const firstStair: Stair = [[2.75, -4.2], [3.45, -3], [4.4, -1.8]];
const secondStair: Stair = [[14.75, -2.8], [15.45, -1.6], [16.4, -0.4]];
const steps = (): Leg[] => [
  ...across('the first gap', on(-6, 0.3, 0), 0, 0.6, firstStair),
  {
    name: 'up the first stairs',
    from: [onStair(firstStair), onStair(firstStair)],
    steps: [[upStairs([...firstStair, [5.6, -0.6], [6.8, 0.6]]), upStairs([...firstStair, [5.6, -0.6], [6.8, 0.6]])]],
  },
  ...across('the second gap', on(6.1, 12.1, 0.6), 11.8, 1.1, secondStair),
  {
    name: 'to the way out',
    from: [onStair(secondStair), onStair(secondStair)],
    steps: [[upStairs([...secondStair, [17.6, 0.8], [19.6, 2]]), upStairs([...secondStair, [17.6, 0.8], [19.6, 2]])], [stay, stay]],
  },
];

/** Until the floor gives way. */
const smash: Act = until(heavy(), (me) => !me.grounded);
/** Off the edge at the hole, wherever on the floor that is. */
const intoHole = (x: number): Act => until(walk(x), (me) => !me.grounded);

const cellar = on(-1.8, 8.2, -2.8);
const upper = on(10.2, 20.2, -3.6);
const sideStair: Stair = [[8.35, -7], [9.05, -5.8], [9.9, -4.6]];
const lastStair: Stair = [[13.45, -7.8], [12.75, -6.6], [11.4, -5.4]];
const floors = (): Leg[] => [
  {
    name: 'down into the cellar',
    from: [on(-6, 0.8, 0), on(-6, 0.8, 0)],
    steps: [
      [walk(-0.2), walk(-0.6)],
      [until(wait, (me) => !me.grounded), smash],
      [wait, wait],
    ],
  },
  {
    name: 'through the cellar floor',
    from: [cellar, cellar],
    steps: [
      [walk(6.2), walk(4.4)],
      [brace, smash],
      [brace, swing(sideStair)],
      ...follow(sideStair, 1, intoHole(4.4)),
    ],
  },
  { name: 'through the cellar floor: Wren follows', from: [cellar, onStair(sideStair)], steps: follow(sideStair, 1, intoHole(4.4)) },
  { name: 'up again', from: [onStair(sideStair), onStair(sideStair)], steps: [[upStairs([...sideStair, [11.4, -3.6]]), upStairs([...sideStair, [11, -3.6]])]] },
  {
    name: 'through two floors',
    from: [upper, upper],
    steps: [
      [walk(15.6), walk(17.6)],
      [brace, smash],
      [brace, until(heavy(), (me) => me.pos.y < -5.7)],
      [brace, swing(lastStair, -1)],
      ...follow(lastStair, -1, intoHole(17.4)),
    ],
  },
  { name: 'through two floors: Wren follows', from: [upper, onStair(lastStair)], steps: follow(lastStair, -1, intoHole(17.4)) },
  { name: 'to the way out', from: [onStair(lastStair), onStair(lastStair)], steps: [[upStairs(lastStair), upStairs(lastStair)], [stay, stay]] },
];

const pitStair: Stair = [[8.35, -0.05], [9.05, 0.95], [10, 1.95]];
const landing = on(9.2, 16, 1.95);
const ghosts = (): Leg[] => [
  {
    name: 'the first stairs',
    from: [on(-6, 0, 0), on(-6, 0, 0)],
    steps: [
      [glow(walk(-4)), walk(-4.4)],
      [glow(jump(-2.6)), jump(-3)],
      [glow(jump(-0.9)), jump(-1.2)],
      [glow(jump(1)), jump(0.6)],
    ],
  },
  {
    name: 'over the pit',
    from: [on(-0.2, 5.8, 3.75), on(-0.2, 5.8, 3.75)],
    steps: [
      [glow(walk(2)), walk(1.4)],
      [glow(jump(5.2)), jump(4.9)],
      [glow(wait), brace],
      [glow(runOff(1)), brace],
      [glow(swing(pitStair)), brace],
      [glow(brace), brace],
      [glow(brace), runOff(1)],
      [glow(brace), climb(-0.05)],
      [upStairs(pitStair), upStairs(pitStair)],
    ],
  },
  {
    name: 'up without her',
    from: [landing, landing],
    steps: [
      [glow(walk(12.8)), walk(12.6)],
      [glow(wait), jump(14.1)],
      [glow(wait), jump(11.8)],
      [glow(jump(13.8)), wait],
      [glow(wait), jump(9.9)],
      [glow(wait), walk(9.3)],
      [glow(jump(11.7)), brace],
      [jump(9.8), brace],
      [walk(8.4), walk(8)],
      [stay, stay],
    ],
  },
];

/** The way out is open. */
const pastTheBell = (): Leg[] => [{ name: 'to the way out', from: [on(-9, 7, 0), on(-9, 7, 0)], steps: [[walk(5.2), walk(5.8)], [stay, stay]] }];

/** A room and what solves it: made anew for each pair, as some words remember what they have done. */
export type Solution = { room: Room; legs: () => Leg[] };
export const solved = {
  snap: { room: snap, legs: theSnap },
  firstSteps: { room: firstSteps, legs: steps },
  rottenFloors: { room: rottenFloors, legs: floors },
  ghostStairs: { room: ghostStairs, legs: ghosts },
  bell: { room: bell, legs: pastTheBell },
} satisfies Record<string, Solution>;
