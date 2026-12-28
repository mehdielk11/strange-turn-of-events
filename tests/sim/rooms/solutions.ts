import { bellLift } from '../../../src/sim/levels/bellLift';
import { firstSteps } from '../../../src/sim/levels/firstSteps';
import { ghostStairs } from '../../../src/sim/levels/ghostStairs';
import { greatBell } from '../../../src/sim/levels/greatBell';
import { topple } from '../../../src/sim/levels/topple';
import { lastBeam } from '../../../src/sim/levels/lastBeam';
import { rottenFloors } from '../../../src/sim/levels/rottenFloors';
import { sidewaysStair } from '../../../src/sim/levels/sidewaysStair';
import { snap } from '../../../src/sim/levels/snap';
import type { Room } from '../../../src/sim/room';
import type { HeroView, WorldView } from '../../../src/sim/world';
import { Btn } from '../../../src/sim/buttons';
import { brace, clamber, climb, glow, hanging, heavy, jump, letGo, on, pause, ring, runOff, stay, swapped, swing, towards, until, upStairs, wait, walk, zigzag, type Act, type Leg, type Spot, type Stair, type Step } from '../steps';
import { beams, sideways } from './lastRooms';

const { Jump, Grab } = Btn;

/** How each room of the chapter is solved, in words. `record` makes of it what is pressed. */

const theSnap = (): Leg[] => [
  {
    name: 'over the cauldron and up, from anywhere',
    from: [on(-8, 8.6, 0, 1.8), on(-8, 8.6, 0, 2.6)],
    steps: [[upStairs([[4.3, 0.9], [7.4, 1.8]]), upStairs([[4.3, 0.9], [7, 1.8]])], [stay, stay]],
  },
  {
    name: 'to the cauldron and up the stairs',
    from: [on(-8, -0.8, 0), on(-8, -3.8, 2.6)],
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
export const eitherWay = (...legs: Leg[]): Leg[] => legs.flatMap((leg) => [swapped(leg), leg]);

/** The other side of a gap: where its slope begins, on which side that is, and the floor that the slope leads up to. */
export type Far = { from: number; way: -1 | 1; lowest: number; x: number; y: number };
/** Anywhere on it. */
export const onFar = ({ from, way, lowest, x, y }: Far): Spot => on(Math.min(from - way * 0.3, x + way * 0.8), Math.max(from - way * 0.3, x + way * 0.8), lowest, y);
export const up = ({ x, y }: Far, by = 0): Act => upStairs([[x + by, y]]);

/** The second one across: off the edge into the arms of who stands on the slope already, and up the chain. */
export const follow = (far: Far, off: Act): Leg['steps'] => [
  [brace, brace],
  [off, brace],
  [climb(far.lowest), brace],
  [up(far), wait],
];

/**
 * One hangs on the chain and the other stands, as the two may come to rest when they let go. Who stands goes to where the
 * chain runs over one edge only, and braces.
 */
export const helpUp = (name: string, stands: Spot, go: Act, hangs: Spot, top: number): Leg[] =>
  eitherWay({ name: `${name}: up the chain`, from: [stands, hangs], steps: [[go, letGo], [brace, letGo], [brace, climb(top)]] });

/**
 * Both hang, one on either side of a block or a landing, and neither is heavier. Until he makes himself heavy: down he goes,
 * and up she comes, whichever side she is on.
 */
export const inBalance = (name: string, near: Spot, far: Spot, top: number): Leg[] => [
  { name: `${name}: she goes up on the near side`, from: [near, far], steps: [[clamber(1, top), heavy()], [brace, letGo]] },
  { name: `${name}: she goes up on the far side`, from: [far, near], steps: [[clamber(-1, top), heavy()], [brace, letGo]] },
];

/** Up on something, by the steps named first if there are any, and wherever on it that is. */
export const onto = (...stair: Stair): Act => until(upStairs(stair), (me) => me.grounded && me.pos.y - 0.5 > stair[stair.length - 1][1] - 0.1);

/** Both up on a block at `edge`, with the top at `top`. */
export const onBlock = (edge: number, top: number): Step => [upStairs([[edge - 0.8, top]]), upStairs([[edge - 0.5, top]])];

/** A gap beside a block. Wren braces, Bodkin swings; then he holds and she comes after. Or the other way round. */
export const across = (name: string, near: Spot, edge: number, far: Far): Leg[] => [
  ...inBalance(name, hanging(edge - 1.9, edge - 1.5, near.top), hanging(edge - 1.4, far.from, near.top), near.top),
  ...helpUp(name, near, onto([edge - 0.8, near.top]), hanging(edge - 5, far.from, near.top), near.top),
  ...helpUp(`${name}, other side`, onFar(far), letGo, hanging(edge - 1, far.from, far.y), far.lowest),
  ...eitherWay(
    {
      name,
      from: [near, near],
      steps: [onBlock(edge, near.top), [brace, runOff(1)], [brace, swing(far.from)], ...follow(far, runOff(1))],
    },
    { name: `${name}: the other follows`, from: [near, onFar(far)], steps: follow(far, runOff(1)) },
  ),
];
/** From the slope to the floor above it. */
export const upSlope = (name: string, far: Far): Leg => ({ name, from: [onFar(far), onFar(far)], steps: [[up(far), up(far, 0.4)]] });

const island: Far = { from: 2, way: 1, lowest: -4, x: 4.4, y: 0.5 };
const stairs: Far = { from: 8.9, way: 1, lowest: -3.5, x: 11.1, y: 1 };
const steps = (): Leg[] => [
  ...helpUp('back on the island', onFar(island), onto([4.4, 0.5], [6.1, 1.7]), hanging(5.4, 8.9, 1.7), 1.7),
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
/** To a place on the floor at the height `y`, or down the hole if that floor is gone already. */
const ontoFloor = (x: number, y: number): Act => (me, t, view) => {
  const { press, done } = walk(x)(me, t, view);
  return { press, done: done || me.pos.y - 0.5 < y - 0.3 };
};

const cellar = on(-1.8, 6, -4, -2.8);
const upper = on(8.7, 15.6, -2.3, -1.1);
const slope: Far = { from: 6, way: 1, lowest: -8, x: 8.2, y: -3.5 };
const cave: Far = { from: 12.3, way: -1, lowest: -5.6, x: 11.2, y: -4.1 };
const floors = (): Leg[] => [
  ...eitherWay({ name: 'down again to the other', from: [upper, on(5.7, 8.9, -8, -3.5)], steps: [[runOff(-1), wait], [wait, wait]] }),
  ...eitherWay({ name: 'after the other into the cellar', from: [on(-6, 0.8, 0), cellar], steps: [[intoHole(-0.4), letGo], [wait, wait]] }),
  ...inBalance('the cellar', hanging(2, 2.4, -2.8), hanging(2.4, 6, -3), -2.8),
  ...inBalance('the shaft', hanging(11.9, 12.3, -1.1), hanging(12.3, 18, -2.8), -1.1),
  ...helpUp('the cellar', cellar, onto([3.2, -2.8]), hanging(0.9, 6, -2.8), -2.8),
  ...helpUp('the pit', on(5.7, 8.9, -8, -3.5), letGo, hanging(2.4, 6, -3.5), slope.lowest),
  ...helpUp('the shaft', upper, onto([12.9, -1.1]), hanging(12.3, 18, -1.1), -1.1),
  ...helpUp('the way out', on(8.8, 12.6, -5.6, -4.1), letGo, hanging(12.3, 18, -4.1), cave.lowest),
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
      [brace, ontoFloor(5, -2.8)],
      [brace, smash],
      [brace, swing(slope.from)],
      ...follow(slope, intoHole(5)),
    ],
  },
  { name: 'through the cellar floor: Wren follows', from: [cellar, onFar(slope)], steps: follow(slope, intoHole(5)) },
  // Not on the cracked floor, which is above the lowest steps of the slope.
  ...[on(5.7, 8.9, -8, -3.5), on(7.7, 13.9, -8, -1.1)].map((from): Leg => ({
    name: 'up again',
    from: [from, from],
    steps: [[upStairs([[8.2, -3.5], [10.2, -2.3]]), upStairs([[8.4, -3.5], [10.6, -2.3]])]],
  })),
  {
    name: 'down the shaft',
    from: [upper, upper],
    steps: [
      [upStairs([[12.9, -1.1]]), upStairs([[12.9, -1.1]])],
      [brace, ontoFloor(14.6, -1.1)],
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
  ...eitherWay({ name: 'down again to the other', from: [on(-0.2, 2.8, 3.75), on(-6, 0, 0)], steps: [[runOff(-1), wait], [wait, wait]] }),
  ...inBalance('the first landing', hanging(-0.4, 0, 3.75), hanging(2.6, 7, 3.75), 3.75),
  ...helpUp('the pit', on(-0.2, 2.8, 3.75), letGo, hanging(2.6, 7, 3.75), 3.75),
  ...helpUp('the slope', on(6.6, 16, -1.55, 1.95), letGo, hanging(2.6, 7, 1.95), ledge.lowest),
  { name: 'she comes down again', from: [on(6.4, 10.4, 5.4), on(6.6, 16, 1.95)], steps: [[runOff(1), wait], [wait, wait]] },
  {
    name: 'the first stairs',
    from: [on(-6, 0, 0), on(-6, 0, 0)],
    steps: [
      [walk(-4), walk(-4.4)],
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
  { name: 'up the slope', from: [on(6.6, 16, -1.55, 1.95), on(6.6, 16, -1.55, 1.95)], steps: [[up(ledge), up(ledge, 0.4)]] },
  {
    name: 'she follows him up',
    from: [on(8.2, 16, 1.95), on(6.4, 10.4, 5.4)],
    steps: [[walk(12.6), walk(9.3)], [glow(jump(13.8)), brace], [glow(jump(11.7)), brace], [jump(9.8), brace], [walk(8.4), walk(8)], [stay, stay]],
  },
  { name: 'to the way out', from: [on(6.4, 10.4, 5.4), on(6.4, 10.4, 5.4)], steps: [[walk(8.4), walk(8)], [stay, stay]] },
  {
    name: 'up without her',
    from: [landing, landing],
    steps: [
      [walk(12.8), walk(12.6)],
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

/** A wall with a cell on either side: its middle, its top, and how far down one stands beside it once the floor is gone. */
type Lift = { x: number; top: number; low: number; left: number; right: number };
const lifts: Lift[] = [
  { x: 0, top: 2.5, low: -2.05, left: -3.2, right: 2.2 },
  { x: 8.9, top: 2.8, low: -1.75, left: 6.9, right: 14.1 },
];
/** Beside the wall in the left (-1) or right (1) cell, or under it. */
const inCell = ({ x, top, left, right }: Lift, side: -1 | 1, { pos }: HeroView): boolean =>
  (pos.x - x) * side > 0.4 && pos.x > left && pos.x < right && pos.y < top + 0.3;
const onWall = ({ x, top }: Lift): Spot => on(x - 0.55, x + 0.55, top);
/** Breaks what he stands on and sinks beside the wall, as deep as he can. */
const sink = ({ x, low }: Lift, side: -1 | 1): Act => until(heavy(walk(x + side * 0.65)), (me, { taut }) => (me.grounded || taut) && me.pos.y < low + 0.7);
/** Onto the wall from the side, and no further. */
const getOnto = ({ x, top }: Lift, side: -1 | 1): Act => {
  const up = clamber(side === 1 ? -1 : 1, top);
  return (me, t, view) => (me.pos.y - 0.5 > top - 0.05 ? walk(x)(me, t, view) : { ...up(me, t, view), done: false });
};
/** Until one of them is so far down that both are about to be brought back. */
const untilDeep = (act: Act): Act => (me, t, view) => ({ press: act(me, t, view).press, done: view.heroes.some(({ pos }) => pos.y < -3.8) });
/**
 * Lets her down again: each jump of his, and each hop along the wall, gives her chain. He holds on only once he goes up no
 * more, as that stops both.
 */
const letDown = ({ x }: Lift): Act => (me, t, { heroes: [wren] }) => {
  if (wren.grounded) return { press: 0, done: wren.grip > 0.9 };
  const hops = me.grounded || me.grabbing ? (t % 10 < 2 ? Jump : Grab) : me.vel.y > 1 ? 0 : Grab;
  return { press: towards(x - me.pos.x) | hops, done: false };
};
const hoist = (name: string, lift: Lift): Leg[] => [
  ...([1, -1] as const).map((side): Leg => ({
    name: `${name}: she goes up on the ${side === 1 ? 'right' : 'left'}`,
    from: [onWall(lift), onWall(lift)],
    when: ({ heroes: [wren, bodkin], bends }) =>
      inCell(lift, side, wren) && inCell(lift, side === 1 ? -1 : 1, bodkin) && bends.some((b) => Math.abs(b.x - lift.x) < 0.4 && b.y > lift.top),
    steps: [
      [letGo, sink(lift, side === 1 ? -1 : 1)],
      // Close to the wall, or the chain is too short for her to get onto it.
      [getOnto(lift, side), heavy(walk(lift.x - side * 0.65))],
    ],
  })),
  // He stands below already, and her hands are too tired to get her over the edge: they rest only on the ground.
  ...([1, -1] as const).map((side): Leg => ({
    name: `${name}: down again to rest, on the ${side === 1 ? 'right' : 'left'}`,
    from: [onWall(lift), onWall(lift)],
    when: ({ heroes: [wren, bodkin], taut }) =>
      taut && !wren.grounded && wren.grip < 0.3 && bodkin.grounded && bodkin.pos.y < lift.low + 0.7 && inCell(lift, side, wren) && inCell(lift, side === 1 ? -1 : 1, bodkin),
    steps: [[(me, _, view) => ({ press: 0, done: view.heroes[0].grip > 0.9 || me.grip > 0.9 }), letDown(lift)]],
  })),
  // Too close together to be of use to each other: down with both, and once more from above.
  ...([1, -1] as const).map((side): Leg => ({
    name: `${name}: both in one cell`,
    from: [onWall(lift), onWall(lift)],
    when: ({ heroes }) => heroes.every((h) => inCell(lift, side, h)),
    steps: [[untilDeep(walk(lift.x + side * 1.45)), untilDeep(heavy(walk(lift.x + side * 1.45)))], [pause(60), pause(60)]],
  })),
];
/** Where the floors of the cells are open down to the deep, once they are broken. */
const pits: [left: number, right: number][] = [[-3.2, -1], [0.3, 2.2], [6.9, 7.9], [9.9, 12], [12.6, 14.1]];
/** Off whatever is underfoot, to hang on the chain: only a tight one can be climbed. */
const dangle: Act = (me, t, view) => {
  const middles = pits.map(([left, right]) => (left + right) / 2);
  const x = middles.reduce((best, m) => (Math.abs(m - me.pos.x) < Math.abs(best - me.pos.x) ? m : best));
  return { press: heavy(walk(x))(me, t, view).press, done: !me.grounded && view.taut };
};
/** One stands on something with the feet at `top`, the other is anywhere below, and can get to hang there. */
const comeUp = (name: string, stands: Spot, x: number, top: number, isBelow: (me: HeroView) => boolean): Leg[] =>
  ([0, 1] as const).map((i): Leg => {
    const steps: Step[] = [[walk(x), letGo], [brace, dangle], [brace, climb(top)]];
    return {
      name: `${name}: ${i === 0 ? 'he' : 'she'} comes up the chain`,
      from: [stands, stands],
      when: ({ heroes }) => {
        const { grounded, pos } = heroes[i];
        const other = heroes[1 - i];
        const isAbove = grounded && pos.x > stands.left && pos.x < stands.right && Math.abs(pos.y - 0.5 - stands.y) < 0.1;
        // She cannot break a floor.
        return isAbove && isBelow(other) && (i === 0 || !other.grounded || other.pos.y < 0);
      },
      steps: i === 0 ? steps : steps.map(([a, b]): Step => [b, a]),
    };
  });
/** He is on the wall and she in a cell with its floor still whole: he goes down on the other side. */
const goDown = (name: string, lift: Lift): Leg[] =>
  ([1, -1] as const).map((side): Leg => ({
    name: `${name}: he goes down as well`,
    from: [onWall(lift), onWall(lift)],
    when: ({ heroes: [wren, { pos, grounded }] }) =>
      grounded && Math.abs(pos.x - lift.x) < 0.55 && pos.y > lift.top && inCell(lift, side, wren) && wren.grounded && wren.pos.y > 0,
    steps: [[letGo, runOff(side === 1 ? -1 : 1)], [wait, wait]],
  }));
/** The same from firm ground on the right of the lift, down to her. */
const goBackDown = (name: string, stands: Spot, lift: Lift): Leg => ({
  name: `${name}: he goes back down to her`,
  from: [stands, stands],
  when: ({ heroes: [wren, { pos, grounded }] }) =>
    grounded && pos.x > stands.left && pos.x < stands.right && Math.abs(pos.y - 0.5 - stands.y) < 0.1 && inCell(lift, 1, wren) && wren.grounded && wren.pos.y > 0,
  steps: [[letGo, runOff(-1)], [wait, wait]],
});
const [firstLift, secondLift] = lifts;
const upstairs = on(2, 10.1, 2.3, 4.8);
const theLift = (): Leg[] => [
  ...hoist('the first lift', firstLift),
  ...comeUp('the first landing', on(2, 4.9, 2.3), 2.6, 2.3, ({ pos }) => pos.x < 2.3 && pos.y < 2.8),
  ...comeUp('the first wall', onWall(firstLift), 0, 2.5, ({ pos }) => pos.x < 2.3 && pos.y < 2.8),
  ...goDown('the first wall', firstLift),
  goBackDown('the first landing', on(2, 4.9, 2.3), firstLift),
  { name: 'over to the landing', from: [on(-0.6, 4.9, 2.3, 2.5), on(-0.6, 4.9, 2.3, 2.5)], steps: [[wait, jump(3.6)], [jump(3.1), wait]] },
  ...([0, 1] as const).map((i): Leg => {
    const step: Step = [until(upStairs([[5.4, 3.6], [6.6, 4.8], [8.2, 4.8]]), ({ pos }) => pos.x > 7.5 && pos.y < 4.4), letGo];
    return {
      name: `after the other, ${i}`,
      from: [upstairs, upstairs],
      when: ({ heroes }) => heroes[i].grounded && heroes[i].pos.x > 2 && heroes[i].pos.x < 10.1 && (heroes[i].pos.y > 4 || heroes[1 - i].pos.x > 10) && heroes[1 - i].pos.x > 6.7 && heroes[1 - i].pos.y < 3.4 && Math.abs(heroes[i].pos.x - 8.9) > 0.7,
      steps: [i === 0 ? step : [step[1], step[0]]],
    };
  }),
  {
    name: 'down through the floor',
    from: [upstairs, upstairs],
    steps: [
      [upStairs([[5.4, 3.6], [6.6, 4.8], [9.6, 4.8]]), upStairs([[5.4, 3.6], [6.6, 4.8], [8.2, 4.8]])],
      [letGo, until(heavy(walk(8.2)), (me) => me.pos.y < 4)],
      [pause(60), pause(60)],
    ],
  },
  ...hoist('the second lift', secondLift),
  ...comeUp('the second wall', onWall(secondLift), 8.9, 2.8, ({ pos }) => pos.y < 2.9 && pos.x > 6.8 && pos.x < 14.1),
  ...goDown('the second wall', secondLift),
  goBackDown('the way out', on(13.9, 17, 2.6), secondLift),
  {
    name: 'over in her light',
    from: [on(8.3, 13.1, 2.6, 2.8), on(8.3, 13.1, 2.6, 2.8)],
    steps: [
      [glow(wait), jump(12.3, 9)],
      [glow(jump(11.9, 9)), wait],
      [glow(wait), jump(15.2)],
      [glow(jump(14.9)), wait],
    ],
  },
  { name: 'she comes after him', from: [on(8.3, 13.1, 2.6, 2.8), on(13.9, 17, 2.6)], steps: [[glow(jump(11.9, 9)), walk(14.6)], [glow(jump(14.9)), walk(15.4)]] },
  ...comeUp('the way out', on(13.9, 17, 2.6), 14.5, 2.6, ({ pos }) => pos.y < 2.9 && pos.x < 14.1),
  { name: 'to the way out', from: [on(13.9, 17, 2.6), on(13.9, 17, 2.6)], steps: [[walk(15.4), walk(16)], [stay, stay]] },
];

const belfry = on(-6.6, -1, 4.1);
const underTheBell = on(-9, 5.3, 0, 3);
const anywhere = on(-9, 5.3, 0, 6);
/** From the floor to the ledge, up the stairs beside the wall. */
const backUp = (x: number): Act => {
  const up = zigzag([[-5.9, 1], [-7.1, 2], [-8, 3], [-5.6, 4.1]], x);
  return (me, t, view) => (me.grounded && me.pos.y < 0.7 && Math.abs(me.pos.x + 4.8) > 0.3 ? { ...walk(-4.8)(me, t, view), done: false } : up(me, t, view));
};
/** Whether the chain hangs over the clapper with both on it, however uneven that is. */
const onTheBell = ({ heroes, bends, taut }: WorldView): boolean =>
  taut && heroes.every((h) => !h.grounded) && bends.some((b) => Math.abs(b.x) < 0.3 && b.y > 4.4);
const isOnClapper = ({ pos, grounded }: HeroView): boolean => grounded && Math.abs(pos.x) < 0.45 && pos.y > 5.4;
const offTheClapper: Act = (me, t, view) => (isOnClapper(me) ? runOff(me.pos.x < 0 ? -1 : 1) : letGo)(me, t, view);
const theBell = (): Leg[] => [
  { name: 'back up', from: [underTheBell, underTheBell], steps: [[backUp(-3), backUp(-4)]] },
  // Whoever has not fallen off comes down as well.
  ...eitherWay({ name: 'down to the other', from: [belfry, underTheBell], steps: [[runOff(1), wait]] }),
  ...eitherWay({ name: 'up to the other', from: [belfry, on(-9, -5, 1, 3)], steps: [[walk(-5), backUp(-4)]] }),
  ...eitherWay({ name: 'down to who hangs', from: [belfry, hanging(-6, 5, 4)], steps: [[runOff(1), letGo]] }),
  ...eitherWay({ name: 'under who hangs', from: [underTheBell, hanging(-6, 5, 4)], steps: [[walk(-1), letGo], [wait, wait]] }),
  {
    name: 'over the clapper, and ring',
    from: [belfry, belfry],
    steps: [
      [until(jump(1.2, -1.5), (me) => me.pos.x > 0.3), wait],
      [letGo, runOff(1)],
      [ring, ring],
    ],
  },
  { name: 'off the clapper', from: [anywhere, anywhere], when: ({ heroes }) => heroes.some(isOnClapper), steps: [[offTheClapper, offTheClapper]] },
  { name: 'ring', from: [anywhere, anywhere], when: onTheBell, steps: [[ring, ring]] },
];

const [lowest] = [topple.exit.y - topple.exit.hh];
/** From wherever they landed. */
const outOfTheTower = (): Leg[] => [
  { name: 'out through the skylight', from: [on(-0.3, 16, lowest, lowest + 5), on(-0.3, 16, lowest, lowest + 5)], steps: [[walk(topple.exit.x + 0.4), walk(topple.exit.x - 0.4)], [stay, stay]] },
];

/** A room and what solves it: made anew for each pair, as some words remember what they have done. */
export type Solution = { room: Room; legs: () => Leg[] };
export const solved = {
  snap: { room: snap, legs: theSnap },
  firstSteps: { room: firstSteps, legs: steps },
  rottenFloors: { room: rottenFloors, legs: floors },
  ghostStairs: { room: ghostStairs, legs: ghosts },
  bellLift: { room: bellLift, legs: theLift },
  greatBell: { room: greatBell, legs: theBell },
  topple: { room: topple, legs: outOfTheTower },
  sidewaysStair: { room: sidewaysStair, legs: sideways },
  lastBeam: { room: lastBeam, legs: beams },
} satisfies Record<string, Solution>;
