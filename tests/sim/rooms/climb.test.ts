import { beforeAll, describe, expect, test } from 'vitest';
import { Btn, type Buttons } from '../../../src/sim/buttons';
import { climb, TOP } from '../../../src/sim/levels/climb';
import { checkRoom } from '../../../src/sim/levels/check';
import type { Vec } from '../../../src/sim/math';
import type { Room } from '../../../src/sim/room';
import { initSim, SimWorld } from '../../../src/sim/world';
import { bubbles } from '../../../src/ui/words';

beforeAll(initSim);

const { Left, Right, Jump, Tug } = Btn;
const HOLD = Btn.Brace | Btn.Grab;
type Way = -1 | 1;
const to = (d: number): Buttons => (d > 0 ? Right : Left);

/** Two players who see where they are and press only what there is a key for. */
class Pair {
  readonly w: SimWorld;
  steps = 0;
  constructor(at?: [Vec, Vec], room: Room = climb) {
    this.w = new SimWorld([at ? { ...room, spawns: at } : room]);
    this.press(0, 0, 20);
  }
  get heroes() { return this.w.view().heroes; }
  press(a: Buttons, b: Buttons, times = 1): void {
    for (let i = 0; i < times; i++, this.steps++) this.w.step([a, b]);
  }
  /** Hero `i` does one thing and the other another, until something is so. */
  until(is: () => boolean, i: 0 | 1, mine: () => Buttons, other: () => Buttons, what: string, most = 900): void {
    for (let t = 0; !is(); t++) {
      const [a, b] = this.heroes;
      if (t > most) throw new Error(`${what}: ${[a, b].map(({ pos, grounded }) => `${pos.x.toFixed(1)}, ${(pos.y - 0.5).toFixed(1)}${grounded ? '' : ' in the air'}`).join('; ')}`);
      if (i === 0) this.press(mine(), other());
      else this.press(other(), mine());
    }
  }
  stands(i: 0 | 1, y: number): boolean {
    const { grounded, pos, vel } = this.heroes[i];
    return grounded && Math.abs(pos.y - 0.5 - y) < 0.12 && Math.abs(vel.x) < 0.5;
  }
  goTo(i: 0 | 1, x: number, other: () => Buttons = () => 0): void {
    this.until(() => Math.abs(this.heroes[i].pos.x - x) < 0.12, i, () => to(x - this.heroes[i].pos.x), other, `hero ${i} walks to ${x}`);
    this.until(() => Math.abs(this.heroes[i].vel.x) < 0.2, i, () => 0, other, 'stops');
  }
  /** One jumps onto the ledge at `x`, `y`, from the near edge `from`, holding on to its edge if it is too high. */
  up(i: 0 | 1, from: number, x: number, y: number): void {
    this.goTo(i, from);
    let t = 0;
    this.until(() => this.stands(i, y) && Math.abs(this.heroes[i].pos.x - x) < 0.6, i, () => {
      const me = this.heroes[i];
      const d = x - me.pos.x;
      t++;
      if (me.bracing) return to(d);
      if (me.grabbing) return to(d) | (t % 12 < 2 ? Jump : HOLD);
      if (me.grounded && Math.abs(me.pos.y - 0.5 - y) < 0.12) return Math.abs(d) > 0.3 ? to(d) : 0;
      const falls = me.vel.y < 1 && !me.grounded && me.pos.y < y + 0.45;
      return (Math.abs(d) > 0.2 ? to(d) : 0) | (falls ? HOLD : t < 20 ? Jump : 0);
    }, () => 0, `hero ${i} jumps up to ${x}, ${y}`, 300);
  }
  climbUp(i: 0 | 1, y: number): void {
    this.until(() => this.stands(i, y), i, () => (this.heroes[i].grounded ? (this.steps % 20 < 10 ? Jump : 0) : Tug), () => HOLD, `hero ${i} climbs the chain to ${y}`);
  }
}

/** The ledges of a part, from where both stand to its slab: the middle of each and its height. */
type Part = { side: Way; stair: [x: number, y: number][]; from: number };
const zigzag = (side: Way, slab: number, ...ys: number[]): [number, number][] => [
  ...ys.map((y, n): [number, number] => [side * (n % 2 === 0 ? 4.15 : 7), y]),
  [side * 0.4, slab],
];
const parts: Part[] = [
  { side: 1, from: 0, stair: zigzag(1, 7.4, 1.2, 2.5, 3.8, 5.1, 6.4) },
  { side: -1, from: 8.6, stair: zigzag(-1, 16.5, 10.5, 11.6, 12.9, 14.2, 15.5) },
  { side: 1, from: 17.6, stair: zigzag(1, 25.5, 19.5, 20.6, 21.9, 23.2, 24.5) },
  { side: -1, from: 26.7, stair: zigzag(-1, 32.8, 28.6, 30.1, 31.8) },
  { side: 1, from: 33.9, stair: [...zigzag(1, 39, 35.8, 37, 38.1), [-4, TOP]] },
];

function goUp(pair: Pair, { stair, from, side }: Part): void {
  if (from === 0) for (const i of [0, 1, 0, 1] as const) pair.goTo(i, Math.min(1.5 + i * 0.5, pair.heroes[i].pos.x + 3.5));
  let last: [number, number] = from === 0 ? [2, 0] : [side * 6.9, from];
  for (const [x, y] of stair) {
    // From the edge that is nearest. One goes first, and the other comes after.
    const edge = from === 0 && last[1] === 0 ? 2.6 : last[0] + Math.sign(x - last[0]) * 0.55;
    pair.up(0, edge, x + 0.35 * Math.sign(x - last[0]), y);
    pair.up(1, edge, x - 0.2 * Math.sign(x - last[0]), y);
    last = [x, y];
  }
}

/** The holder stands at the far edge of the slab at `y`, and the other hangs below. */
function hang(pair: Pair, way: Way, holder: 0 | 1): void {
  const swinger = holder === 0 ? 1 : 0;
  pair.goTo(holder, way * 0.35);
  pair.until(() => !pair.heroes[swinger].grounded, swinger, () => to(way), () => HOLD, 'steps off');
}
const pump = (pair: Pair, i: 0 | 1, way: Way): Buttons => to(Math.abs(pair.heroes[i].vel.x) < 0.3 ? way : pair.heroes[i].vel.x);

/** The holder lets go once the partner swings upwards and fast, holds on where they land, and the partner climbs up. */
function flingOver(pair: Pair, way: Way, y: number, holder: 0 | 1): void {
  const swinger = holder === 0 ? 1 : 0;
  hang(pair, way, holder);
  const isGood = (): boolean => {
    const { vel } = pair.heroes[swinger];
    return vel.x * way > 7.5 && vel.y > 2.5;
  };
  pair.until(isGood, swinger, () => pump(pair, swinger, way), () => HOLD, 'swings', 1500);
  let t = 0;
  pair.until(() => t > 10 && pair.heroes[holder].grounded, holder, () => (t++, to(way)), () => to(way), 'flies', 200);
  pair.until(() => pair.heroes[holder].bracing, holder, () => HOLD, () => 0, 'holds on after the flight', 5);
  if (!pair.stands(swinger, y)) pair.climbUp(swinger, y);
  expect(pair.stands(holder, y)).toBe(true);
}

/** Both on the slab at the end of a part. */
const onSlab = (part: Part): [Vec, Vec] => [{ x: part.side * 0.6, y: part.stair.at(-1)![1] + 0.52 }, { x: part.side * 0.1, y: part.stair.at(-1)![1] + 0.52 }];

test('nothing is wrong with the climb', () => expect(checkRoom(climb, bubbles)).toEqual([]));

describe('each part of the climb can be done with the keys that there are', () => {
  test.each(parts.map((part, n) => [n + 1, part] as const))('part %i, up its ledges', (_, part) => {
    const x = part.from === 0 ? 1 : part.side * 6.9;
    const pair = new Pair([{ x, y: part.from + 0.52 }, { x: x + 0.5 * part.side, y: part.from + 0.52 }]);
    goUp(pair, part);
  });
  for (const holder of [0, 1] as const) {
    test.each([0, 1, 2, 3])(`fling %i, with hero ${holder} holding`, (n) => flingOver(new Pair(onSlab(parts[n])), parts[n].side === 1 ? -1 : 1, parts[n + 1].from, holder));
  }
});

test('from the floor to the way out in one go', () => {
  const pair = new Pair();
  parts.forEach((part, n) => {
    goUp(pair, part);
    if (parts[n + 1]) flingOver(pair, part.side === 1 ? -1 : 1, parts[n + 1].from, 0);
  });
  pair.goTo(0, -5);
  pair.goTo(1, -5.5);
  pair.until(() => pair.w.view().finished, 0, () => 0, () => 0, 'the way out', 60);
  console.log(`RES ${(pair.steps / 60).toFixed(0)} s without a mistake`);
});

test('a fling need not be perfect: the good moment comes with every swing, and lasts', () => {
  for (const n of [0, 1, 2, 3]) {
    const [part, next] = [parts[n], parts[n + 1]];
    const way = part.side === 1 ? -1 : 1;
    const pair = new Pair(onSlab(part));
    hang(pair, way, 0);
    let moments = 0;
    let longest = 0;
    for (let t = 0, now = 0; t < 420; t++) {
      pair.press(HOLD, pump(pair, 1, way));
      if (t < 120) continue;
      const fly = new SimWorld([climb]);
      fly.restore(pair.w.save());
      let lands = false;
      for (let i = 0; i < 80 && !lands; i++) {
        fly.step([to(way), to(way)]);
        const { grounded, pos } = fly.view().heroes[0];
        lands = grounded && i > 10 && Math.abs(pos.y - 0.5 - next.from) < 0.12;
      }
      fly.dispose();
      if (lands) longest = Math.max(longest, ++now);
      else now = 0;
      if (now === 1) moments++;
    }
    console.log(`RES fling ${n}: ${moments} good moments in 5 s, the longest ${(longest / 60).toFixed(2)} s`);
    expect(moments).toBeGreaterThan(0);
    expect(longest).toBeGreaterThanOrEqual(9);
  }
});

test('a fall is real: nobody is put back, and it ends where there is something below', () => {
  const pair = new Pair(onSlab(parts[2]));
  for (let t = 0; t < 200; t++) pair.press(Left, Left);
  const { fails, heroes } = pair.w.view();
  expect(fails).toBe(0);
  for (const { pos, grounded } of heroes) {
    expect(grounded).toBe(true);
    expect(pos.y).toBeLessThan(20);
  }
});

test('whoever holds on in time saves a partner who falls, and who does not falls too', () => {
  for (const holds of [true, false]) {
    const pair = new Pair([{ x: 0.9, y: 25.5 + 0.52 }, { x: 0.2, y: 25.5 + 0.52 }]);
    pair.until(() => pair.heroes[1].pos.y < 24.5, 1, () => Left, () => 0, 'falls off');
    pair.press(holds ? HOLD : 0, 0, 200);
    expect(pair.heroes[0].pos.y > 25.5).toBe(holds);
    expect(pair.heroes[1].pos.y > 20).toBe(holds);
  }
});
