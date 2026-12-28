import type { WorldView } from '../../../src/sim/world';
import { brace, climb, glow, hanging, heavy, jump, letGo, on, runOff, stay, swing, until, upStairs, wait, walk, type Act, type Leg, type Spot, type Stair } from '../steps';
import { across, eitherWay, follow, helpUp, inBalance, onBlock, onFar, onto, up, upSlope, type Far } from './solutions';

/** How the last two rooms of the chapter are solved. In functions, as `solutions.ts` and this file need each other. */

export function sideways(): Leg[] {
  const between: Far = { from: 2, way: 1, lowest: -4, x: 4.4, y: 0.5 };
  const slope: Far = { from: 22.5, way: 1, lowest: -3.5, x: 24.8, y: 0.5 };
  const near = on(3.7, 6.4, 0.5);
  const below = on(5.7, 9.4, -1.3, -0.4);
  const behind = on(11.2, 15.6, -1.3, -0.4);
  const ontoIt = (x: number): Act => climbOut([11.6, -0.4], [x, 0.5]);
  const chandelier = on(9.2, 11.4, 0.5);
  const beyond = on(15.2, 20.8, 0.5, 1.7);
  const back: Leg['steps'] = [[upStairs([[6.2, -0.4], [5.2, 0.5]]), upStairs([[6.2, -0.4], [4.7, 0.5]])]];
  return [
    ...across('the first window', on(-9.1, 0.3, 0, 1.2), 0, between),
    upSlope('up between the windows', between),
    ...helpUp('between the windows', on(3.7, 9.4, -1.3, 0.5), onto([6.2, -0.4], [4.6, 0.5]), hanging(1.5, 3.8, 0.5), 0.5),
    ...eitherWay(
      { name: 'down again to the other', from: [on(3.7, 15.6, -1.3, 0.5), beyond], steps: [[wait, walk(16)], [wait, runOff(-1)], [wait, wait]] },
      { name: 'down from the chandelier', from: [on(3.7, 9.4, -1.3, 0.5), chandelier], steps: [[wait, runOff(-1)], [wait, wait]] },
      { name: 'up to the chandelier', from: [on(3.7, 11.4, -1.3, 0.5), behind], steps: [[wait, ontoIt(10)]] },
      { name: 'out of the broad window, after the other', from: [below, near], steps: back },
    ),
    ...eitherWay({ name: 'up the slope to the other', from: [on(3.7, 9.4, -1.3, 0.5), on(1.9, 3.8, -4, 0.4)], steps: [[wait, up(between)]] }),
    { name: 'both up to the chandelier', from: [behind, behind], steps: [[ontoIt(10.6), ontoIt(10)]] },
    { name: 'out of the broad window', from: [below, below], steps: back },
    {
      name: 'to the chandelier',
      from: [near, near],
      steps: [
        [walk(5.4), walk(5)],
        [glow(jump(7.8)), jump(7.3)],
        [glow(jump(10.5)), jump(9.9)],
      ],
    },
    {
      name: 'from the chandelier',
      from: [chandelier, chandelier],
      steps: [
        [glow(walk(10.8)), walk(10.4)],
        [glow(jump(13.8)), jump(13.2)],
        [glow(jump(16.4)), jump(15.9)],
      ],
    },
    ...inBalance('the last window', hanging(18, 19.2, 1.7), hanging(19.2, 26.8, 1.7), 1.7),
    ...helpUp('the last window', beyond, onto([19.7, 1.7]), hanging(15.5, 26.8, 1.7), 1.7),
    ...helpUp('the last stairs', on(26.6, 33.4, 1, 3.2), walk(27.2), hanging(20.5, 26.8, 1), 1),
    {
      name: 'the last window',
      from: [beyond, beyond],
      steps: [
        [onto([20, 1.7]), onto([19.7, 1.7])],
        [glow(runOff(1)), brace],
        [glow(swing(slope.from)), brace],
        [glow(brace), brace],
        [glow(brace), runOff(1)],
        [glow(brace), climb(slope.lowest)],
        [glow(up(slope)), up(slope, 0.3)],
        [glow(onto([27.6, 1])), onto([27.4, 1])],
      ],
    },
    {
      name: 'to the way out',
      from: [on(26.6, 33.4, 1, 3.2), on(26.6, 33.4, 1, 3.2)],
      steps: [[upStairs([[27.5, 1], [28.9, 2.1], [32, 3.2]]), upStairs([[27.8, 1], [29.2, 2.1], [31.4, 3.2]])], [stay, stay]],
    },
  ];
}

/** Hangs on the taut chain and has come to rest. */
const hangs = (me: { vel: { x: number; y: number }; grounded: boolean }, { taut }: WorldView): boolean =>
  taut && !me.grounded && Math.hypot(me.vel.x, me.vel.y) < 0.6;

/** Up a stair, a step after the other: from the hole below each jump goes to the next one only. */
function climbOut(...stair: Stair): Act {
  let feet = 0;
  return (me, t, view) => {
    if (t === 0 || me.grounded) feet = me.pos.y - 0.5;
    const next = stair.findIndex(([, y]) => feet < y - 0.1);
    const isUp = next < 0 && me.grounded;
    return { press: upStairs(next < 0 ? stair.slice(-1) : [stair[next]])(me, t, view).press, done: isUp };
  };
}

/** Swings onto the edge that begins at `edge`, and holds on to it with the feet. */
const landAt = (edge: number): Act => (me, t, view) =>
  me.bracing || (t > 0 && me.grounded && me.pos.x > edge - 0.1) ? brace(me, t, view) : { press: swing(edge)(me, t, view).press, done: false };

/** A beam at `x`, on a floor at the height `y`. Beyond its chimney the way goes on to `far`, for which `light` is needed or not. */
function overBeam(name: string, near: Spot, x: number, y: number, far: number, light: (act: Act) => Act): Leg[] {
  const top = y + 0.7;
  const ledge = y - 2.25;
  const left = { ...near, right: x + 0.85, y: y - 1.4, top };
  const besideHole = { ...left, right: x, top: y };
  const chimney = hanging(x + 0.6, far, y - 1);
  const overHole = hanging(x - 1.6, x, y + 0.2);
  const onBeam = climbOut([x - 1.25, y - 0.5], [x + 0.3, top]);
  /** To the cracked floor, or down where it was. */
  const toHole: Act = until(walk(x - 1), (me) => me.grounded && me.pos.x > x - 1.4 && me.pos.x < x);
  const hoist: Leg['steps'] = [
    [light(landAt(x + 1.6)), heavy()],
    [light(brace), climbOut([x - 1.3, y - 0.5], [x + 0.3, top])],
    // She stays at the edge: there he can climb however he swings.
    [light(brace), until(runOff(1), (me) => me.pos.y < y - 2)],
    [light(brace), climb(ledge)],
    [light(walk(far)), walk(far - 0.4)],
  ];
  return [
    ...helpUp(name, left, climbOut([x - 1.25, y - 0.5], [x + 0.3, top]), chimney, top),
    ...inBalance(name, overHole, chimney, top),
    {
      name: `${name}: she goes over it`,
      from: [left, left],
      steps: [
        [onBeam, toHole],
        [until(runOff(1), (me) => me.pos.y < y - 1.5), toHole],
        [until(letGo, hangs), letGo],
      ],
    },
    { name: `${name}: he hoists her up, from where both hang`, from: [chimney, overHole], steps: hoist },
    {
      name: `${name}: he hoists her up`,
      from: [chimney, besideHole],
      steps: [[letGo, until(walk(x - 0.5), (me) => me.pos.x > x - 0.9)], ...hoist],
    },
  ];
}

export function beams(): Leg[] {
  const [x, y] = [10.7, -2.35];
  const mouth = 23;
  // Under the wall there is no room to jump.
  const underWall = (to: number): Act => (me, t, view) =>
    me.pos.x < 5.2 ? { press: walk(5.4)(me, t, view).press, done: false } : upStairs([[6, -3.55], [to, y]])(me, t, view);
  const ledge = on(1.6, 4.6, -2.25);
  const under = on(2.6, 8.7, -4.75, -2.35);
  const left = on(-8, 0.85, -1.4, 0.7);
  const last = on(17, 23.3, -4.6, -3.4);
  const hill: Far = { from: mouth + 2, way: 1, lowest: -8.6, x: mouth + 4.4, y: -4.1 };
  const outside = on(hill.from - 0.3, mouth + 11, hill.lowest, -2.1);
  return [
    ...overBeam('the first beam', on(-8, 0, 0), 0, 0, 2.3, (act) => act),
    ...inBalance('the first floor', hanging(0.6, 1.6, -2.25), hanging(2.8, 4.4, -2.3), -2.25),
    ...helpUp('under the first beam', ledge, letGo, hanging(0.6, 1.8, -2.25), -2.25),
    ...eitherWay(
      { name: 'after the other over the first beam', from: [left, ledge], steps: [[climbOut([-1.25, -0.5], [0.3, 0.7]), walk(2)], [until(runOff(1), (me) => me.pos.y < -2), brace], [climb(-2.25), brace]] },
      { name: 'back to who hangs behind the first beam', from: [hanging(0.6, 1.6, -2.25), on(2.6, 5.7, -4.75, -3.5)], steps: [[letGo, climbOut([3.1, -3.5], [2.2, -2.25])], [letGo, brace], [climb(-2.25), brace]] },
      { name: 'after the other through the floor', from: [ledge, under], steps: [[runOff(1), wait], [wait, wait]] },
    ),
    {
      name: 'through the floor',
      from: [ledge, ledge],
      steps: [
        [walk(2.2), walk(3.7)],
        [walk(2.4), until(heavy(), (me) => me.pos.y < -3)],
        [until(runOff(1), (me) => me.pos.y < -3), wait],
        [wait, wait],
      ],
    },
    ...eitherWay({ name: 'up to the other', from: [under, on(6.3, x + 0.85, y - 1.4, y + 0.7)], steps: [[underWall(7.8), wait]] }),
    { name: 'up to the second floor', from: [under, under], steps: [[underWall(7.8), underWall(7.2)]] },
    ...overBeam('the second beam', on(6.3, x, y), x, y, 18, glow),
    ...helpUp('the end of the ghost', last, letGo, hanging(11, 17.1, -4.6), -4.6),
    ...across('the end of the tower', last, mouth, hill),
    upSlope('up the hill', hill),
    {
      name: 'to the way out',
      from: [outside, outside],
      steps: [
        [upStairs([[mouth + 4.4, -4.1], [mouth + 6.2, -3.1], [mouth + 9.6, -2.1]]), upStairs([[mouth + 4.6, -4.1], [mouth + 6.4, -3.1], [mouth + 9, -2.1]])],
        [stay, stay],
      ],
    },
  ];
}
