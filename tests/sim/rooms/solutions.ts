import { bell } from '../../../src/sim/levels/bell';
import { firstSteps } from '../../../src/sim/levels/firstSteps';
import { ghostStairs } from '../../../src/sim/levels/ghostStairs';
import { rottenFloors } from '../../../src/sim/levels/rottenFloors';
import { snap } from '../../../src/sim/levels/snap';
import type { Room } from '../../../src/sim/room';
import { asFarAsItGoes, brace, climb, glow, heavy, jump, on, runOff, stay, swapped, swing, until, upStairs, wait, walk, type Act, type Leg, type Spot, type Step } from '../steps';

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

/** The other side of a gap: where its slope begins, on which side that is, and the floor that the slope leads up to. */
type Far = { from: number; way: -1 | 1; lowest: number; x: number; y: number };
/** Anywhere on it. */
const onFar = ({ from, way, lowest, x, y }: Far): Spot => on(Math.min(from - way * 0.3, x + way * 0.8), Math.max(from - way * 0.3, x + way * 0.8), lowest, y);
const up = ({ x, y }: Far, by = 0): Act => upStairs([[x + by, y]]);

/** The second one across: off the edge into the arms of who stands on the slope already, and up the chain. */
const follow = (far: Far, off: Act): Leg['steps'] => [
  [wait, asFarAsItGoes(up(far))],
  [wait, brace],
  [off, brace],
  [climb(far.lowest), brace],
  [up(far), wait],
];

/** Both up on a block at `edge`, with the top at `top`. */
const onBlock = (edge: number, top: number): Step => [upStairs([[edge - 0.8, top]]), upStairs([[edge - 0.5, top]])];

/** A gap beside a block. Wren braces, Bodkin swings; then he holds and she comes after. Or the other way round. */
const across = (name: string, near: Spot, edge: number, far: Far): Leg[] =>
  eitherWay(
    {
      name,
      from: [near, near],
      steps: [onBlock(edge, near.top), [brace, runOff(1)], [brace, swing(far.from)], ...follow(far, runOff(1))],
    },
    { name: `${name}: the other follows`, from: [near, onFar(far)], steps: follow(far, runOff(1)) },
  );
/** From the slope to the floor above it. */
const upSlope = (name: string, far: Far): Leg => ({ name, from: [onFar(far), onFar(far)], steps: [[up(far), up(far, 0.4)]] });

const island: Far = { from: 2, way: 1, lowest: -4, x: 4.4, y: 0.5 };
const stairs: Far = { from: 8.9, way: 1, lowest: -3.5, x: 11.1, y: 1 };
const steps = (): Leg[] => [
  ...across('the first gap', on(-6.6, 0.3, 0, 1.2), 0, island),
  upSlope('up the island', island),
  ...across('the second gap', on(3.7, 7.2, 0.5, 1.7), 6.9, stairs),
  {
    name: 'to the way out',
    from: [on(8.6, 16.6, -3.5, 3.2), on(8.6, 16.6, -3.5, 3.2)],
    steps: [[upStairs([[11.1, 1], [12.5, 2.1], [15, 3.2]]), upStairs([[11.4, 1], [12.6, 2.1], [15.6, 3.2]])], [stay, stay]],
  },
];

/** Until the floor gives way. */
const smash: Act = until(heavy(), (me) => !me.grounded);
/** Off the edge at the hole, wherever on the floor that is. */
const intoHole = (x: number): Act => until(walk(x), (me) => !me.grounded);

const cellar = on(-1.8, 6, -4, -2.8);
const upper = on(8.7, 15.6, -2.3, -1.1);
const slope: Far = { from: 6, way: 1, lowest: -8, x: 8.2, y: -3.5 };
const cave: Far = { from: 12.3, way: -1, lowest: -5.6, x: 11.2, y: -4.1 };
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
      [upStairs([[3.3, -2.8]]), upStairs([[3.3, -2.8]])],
      [brace, walk(5)],
      [brace, smash],
      [brace, swing(slope.from)],
      ...follow(slope, intoHole(5)),
    ],
  },
  { name: 'through the cellar floor: Wren follows', from: [cellar, onFar(slope)], steps: follow(slope, intoHole(5)) },
  { name: 'up again', from: [on(5.7, 8.9, -8, -3.5), on(5.7, 8.9, -8, -3.5)], steps: [[upStairs([[8.2, -3.5], [10.2, -2.3]]), upStairs([[8.4, -3.5], [10.6, -2.3]])]] },
  {
    name: 'down the shaft',
    from: [upper, upper],
    steps: [
      [upStairs([[12.9, -1.1]]), upStairs([[12.9, -1.1]])],
      [brace, walk(14.6)],
      [brace, smash],
      [brace, until(heavy(), (me) => me.pos.y < -2.6)],
      [brace, swing(cave.from, -1)],
      ...follow(cave, intoHole(14.6)),
    ],
  },
  { name: 'down the shaft: Wren follows', from: [upper, onFar(cave)], steps: follow(cave, intoHole(14.6)) },
  { name: 'to the way out', from: [on(8.8, 12.6, -5.6, -4.1), on(8.8, 12.6, -5.6, -4.1)], steps: [[upStairs([[10, -4.1]]), upStairs([[10.4, -4.1]])], [stay, stay]] },
];

const ledge: Far = { from: 6.9, way: 1, lowest: -1.55, x: 9, y: 1.95 };
const landing = on(8.2, 16, 1.95);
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
    from: [on(-0.2, 5.3, 3.75), on(-0.2, 5.3, 3.75)],
    steps: [
      [glow(walk(2)), walk(1.4)],
      [glow(jump(4.6)), jump(4.2)],
      [glow(wait), brace],
      [glow(runOff(1)), brace],
      [glow(swing(ledge.from)), brace],
      [glow(brace), brace],
      [glow(brace), runOff(1)],
      [glow(brace), climb(ledge.lowest)],
      [up(ledge), up(ledge, 0.4)],
    ],
  },
  { name: 'up the slope', from: [onFar(ledge), onFar(ledge)], steps: [[up(ledge), up(ledge, 0.4)]] },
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
