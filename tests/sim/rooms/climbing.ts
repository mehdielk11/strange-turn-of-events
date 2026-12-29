import { Btn, type Buttons } from '../../../src/sim/buttons';
import { heightOf, hoistOf, placesOf, STONE, stuffOf, type Climb, type Place, type Side } from '../../../src/sim/levels/tall';
import type { Vec } from '../../../src/sim/math';
import { windAt } from '../../../src/sim/props';
import { SimWorld, type Way, type WorldView } from '../../../src/sim/world';

const { Left, Right, Jump, Tug, Skill } = Btn;
export const HOLD = Btn.Brace | Btn.Grab;
export const to = (d: number): Buttons => (d > 0 ? Right : Left);
const FEET = 0.5;

/** Two players who see where they are and press only what there is a key for. Wren carries her light wherever a leg has ghosts. */
export class Pair {
  readonly w: SimWorld;
  /** All that was pressed. */
  readonly script: [Buttons, Buttons][] = [];
  steps = 0;
  /** What Wren holds down all the time. */
  light: Buttons = 0;

  constructor(readonly climb: Climb, at?: [Vec, Vec], way?: Way) {
    this.w = new SimWorld([at ? { ...climb.room, spawns: at } : climb.room], 0, way);
  }

  get view(): WorldView {
    return this.w.view();
  }
  get heroes() {
    return this.view.heroes;
  }
  press(wren: Buttons, bodkin: Buttons, times = 1): void {
    for (let i = 0; i < times; i++, this.steps++) {
      this.script.push([wren | this.light, bodkin]);
      this.w.step(this.script.at(-1)!);
    }
  }
  where(): string {
    return this.heroes.map(({ pos, grounded }) => `${pos.x.toFixed(1)}, ${(pos.y - FEET).toFixed(1)}${grounded ? '' : ' in the air'}`).join('; ');
  }

  /** Hero `i` does one thing and the other another, until something is so. */
  until(is: () => boolean, i: 0 | 1, mine: () => Buttons, other: () => Buttons, what: string, most = 900): void {
    for (let t = 0; !is(); t++) {
      if (t > most) throw new Error(`${what}: ${this.where()} after ${this.steps} steps`);
      if (i === 0) this.press(mine(), other());
      else this.press(other(), mine());
    }
  }
  stands(i: 0 | 1, y: number): boolean {
    const { grounded, pos, vel } = this.heroes[i];
    return grounded && Math.abs(pos.y - FEET - y) < 0.12 && Math.abs(vel.x) < 0.8;
  }
  goTo(i: 0 | 1, x: number, other: () => Buttons = () => 0): void {
    let steady = 0;
    this.until(() => (steady = Math.abs(this.heroes[i].pos.x - x) < 0.1 ? steady + 1 : 0) > 3, i, () => {
      const d = x - this.heroes[i].pos.x;
      // Tapped, close to it.
      return Math.abs(d) < 0.07 ? 0 : Math.abs(d) < 0.5 && this.steps % 5 > 1 ? 0 : to(d);
    }, other, `hero ${i} goes to ${x}`, 400);
  }

  /** One jumps up to `x`, `y` from `from`, with the hands on the edge if it is too high. Whoever lands below tries it again. */
  up(i: 0 | 1, from: number, x: number, y: number): void {
    this.goTo(i, from);
    const start = this.heroes[i].pos.y;
    const isThere = (): boolean => this.stands(i, y) && Math.abs(this.heroes[i].pos.x - x) < 0.35;
    for (let tries = 1; !isThere(); tries++) {
      let t = 0;
      const missed = (): boolean => t > 50 && this.heroes[i].grounded && Math.abs(this.heroes[i].pos.y - start) < 0.1 && start < y + 0.3;
      this.until(() => isThere() || missed(), i, () => {
        const me = this.heroes[i];
        const d = x - me.pos.x;
        t++;
        if (me.bracing) return to(d);
        if (me.grabbing) return to(d) | (t % 12 < 2 ? Jump : HOLD);
        if (me.grounded && Math.abs(me.pos.y - FEET - y) < 0.12) return Math.abs(d) > 0.3 ? to(d) : 0;
        const falls = me.vel.y < 1 && !me.grounded && me.pos.y < y + 0.45;
        return (Math.abs(d) > 0.2 ? to(d) : 0) | (falls && !(i === 0 && this.light) ? HOLD : t < 20 ? Jump : 0);
      }, () => 0, `hero ${i} jumps up to ${x}, ${y}`, 300);
      if (isThere()) return;
      if (tries === 4) throw new Error(`hero ${i} cannot jump up to ${x}, ${y}: ${this.where()}`);
      this.goTo(i, from);
    }
  }

  climbUp(i: 0 | 1, y: number): void {
    this.until(() => this.stands(i, y), i, () => {
      const { grounded, pos } = this.heroes[i];
      if (grounded) return this.steps % 20 < 10 ? Jump : 0;
      // Up to the edge, and in a wind with a hop onto it.
      const isWindy = this.view.winds.length > 0 && pos.y - FEET > y - 1;
      return isWindy ? to(this.heroes[i === 0 ? 1 : 0].pos.x - pos.x) | (this.steps % 14 < 3 ? Jump : Tug) : Tug;
    }, () => HOLD, `hero ${i} climbs the chain to ${y}`);
  }
}

const nearest = (x: number, { x0, x1 }: Place, inside: number): number => Math.max(x0 + inside, Math.min(x1 - inside, x));

/** Whoever leads goes first, and the other comes after. */
export function hopTo(pair: Pair, last: Place, next: Place): void {
  const way = Math.sign((next.x0 + next.x1) / 2 - (last.x0 + last.x1) / 2);
  const [from, there] = [nearest(way * 1e3, last, 0.2), nearest(-way * 1e3, next, 0)];
  // Where the ledge is partly above, a little before it.
  const start = way * Math.min(way * from, way * there - 0.8);
  // On a wide floor they walk there by turns, as far as the chain lets them.
  for (let t = 0; t < 8 && last.x1 - last.x0 > 4; t++) {
    const i = t % 2 === 0 ? 0 : 1;
    const { x } = pair.heroes[i].pos;
    const d = start - way * (1 - i) * 0.4 - x;
    // A gust would blow whoever stands there with empty hands off the ledge.
    waitForCalm(pair, [last]);
    pair.goTo(i, x + Math.sign(d) * Math.min(Math.abs(d), 3));
  }
  for (const i of [0, 1] as const) {
    waitForCalm(pair, [last, next]);
    pair.up(i, start, there + way * (1 - i * 0.6), next.y);
  }
}

/** Both hold on until no wind comes for as long as it takes them. */
function waitForCalm(pair: Pair, places: Place[]): void {
  const { room } = pair.climb;
  const blows = (since: number): boolean => places.some(({ x0, x1, y }) => [x0, (x0 + x1) / 2, x1].some((x) => [0.5, 2].some((up) => windAt(room, { x, y: y + up }, since) !== 0)));
  const isCalm = (): boolean => Array.from({ length: 13 }, (_, i) => pair.view.since + i * 10).every((since) => !blows(since));
  while (!isCalm()) pair.press(HOLD, HOLD);
}

/** Where the way up from a landing begins: a ghost is only there with her light. */
export function stoneOf(climb: Climb, n: number): Place {
  const { landing } = placesOf(climb, n);
  if (climb.legs[n].landing !== 'ghost') return landing;
  const { half } = climb;
  return climb.legs[n].side > 0 ? { ...landing, x0: half - STONE } : { ...landing, x1: STONE - half };
}

/** From where leg `n` begins to its slab. */
export function goUp(pair: Pair, n: number): void {
  const { climb } = pair;
  const leg = climb.legs[n];
  const at = placesOf(climb, n);
  const stuffs = [leg.landing ?? 'stone', ...leg.stairs.map(stuffOf), stuffOf(leg.slab)];
  let last = at.landing;
  if (leg.landing === 'ghost') {
    last = stoneOf(climb, n);
    pair.light = Skill;
    for (const i of [0, 1] as const) {
      waitForCalm(pair, [at.landing]);
      pair.goTo(i, leg.side * (climb.half - 1.2 + i * 0.5));
    }
  }
  at.stairs.forEach((place, i) => {
    // Only where it must be: with a lantern the hands are full. Beside a landing of ghosts there is stone.
    pair.light = (i > 0 && stuffs[i] === 'ghost') || stuffs[i + 1] === 'ghost' ? Skill : 0;
    hopTo(pair, last, place);
    last = place;
  });
  const slab = heightOf(leg.slab);
  pair.light = stuffs[at.stairs.length] === 'ghost' || stuffOf(leg.slab) === 'ghost' ? Skill : 0;
  if (leg.gate === 'trapdoor') throughFloor(pair, leg.side, slab);
  else if (leg.gate === 'hoist') hoist(pair, leg.side, slab);
  else hopTo(pair, last, at.slab);
}

/** Bodkin breaks the floor, and both fall through. */
function throughFloor(pair: Pair, side: Side, slab: number): void {
  const x = side * (pair.climb.half - 5.7);
  pair.goTo(1, x + side * 0.3);
  pair.goTo(0, x - side * 0.3);
  pair.until(() => pair.stands(0, slab) && pair.stands(1, slab), 1, () => (pair.heroes[1].pos.y - FEET > slab + 1.5 ? Skill : 0), () => 0, 'both fall through the floor', 200);
}

/** One on each side of the wall below, he sinks, she goes up and holds, and he comes after. */
export function hoist(pair: Pair, side: Side, slab: number, he: 'in' | 'out' = 'in'): void {
  const { wall, cells } = hoistOf(pair.climb.half, slab);
  const middle = (wall.x0 + wall.x1) / 2;
  const [far, near] = [side * (wall.x0 - 0.45), side * (wall.x1 + 0.45)];
  pair.goTo(0, he === 'in' ? near : far);
  pair.goTo(1, he === 'in' ? far : near);
  const down = (): boolean => [0, 1].every((i) => pair.stands(i as 0 | 1, cells.y));
  pair.until(down, 1, () => (pair.heroes[1].pos.y - FEET > cells.y + 2 ? Skill : 0), () => 0, 'both fall, one on each side', 300);
  const top = (): boolean => pair.stands(0, wall.y);
  let t = 0;
  pair.until(top, 1, () => Skill, () => {
    t++;
    const { pos, vel, grounded } = pair.heroes[0];
    // Above the wall she steers so as to come down on it, and holds on there.
    const isOver = pos.y - FEET > wall.y - 0.05;
    const d = side * middle - pos.x - (isOver ? vel.x * 0.15 : 0);
    if (isOver) return grounded ? HOLD : Math.abs(d) > 0.05 ? to(d) : 0;
    return (Math.abs(d) > 0.1 ? to(d) : 0) | (!grounded && pos.y > wall.y - 0.55 && t % 14 < 3 ? Jump : 0);
  }, 'she goes up as he goes down', 600);
  pair.press(HOLD, 0, 5);
  pair.until(() => !pair.heroes[1].grounded || pair.stands(1, wall.y), 1, () => (he === 'in' ? to(-side) : to(side)), () => HOLD, 'he steps off', 200);
  if (!pair.stands(1, wall.y)) pair.climbUp(1, wall.y);
  // Down from the wall to the slab, one after the other.
  for (const i of [0, 1] as const) pair.up(i, side * (wall.x0 + 0.15), side * (pair.climb.half - 9.2 - (1 - i) * 0.7), slab);
}

/** The holder stands at the edge at `x`, and the other hangs below. */
export function hang(pair: Pair, way: Side, x: number, holder: 0 | 1): void {
  const swinger = holder === 0 ? 1 : 0;
  pair.goTo(holder, x - way * 0.15);
  pair.until(() => !pair.heroes[swinger].grounded, swinger, () => to(way), () => HOLD, 'steps off');
}

export const pump = (pair: Pair, i: 0 | 1, way: Side): Buttons => to(Math.abs(pair.heroes[i].vel.x) < 0.3 ? way : pair.heroes[i].vel.x);

/** The flings of leg `n`: where each begins, and the ledge that it leads to. */
export function flingsOf(climb: Climb, n: number): { way: Side; from: Place; next: Place; isGhost: boolean }[] {
  const leg = climb.legs[n];
  const after = climb.legs[n + 1];
  if (!after) return [];
  const { slab, perches } = placesOf(climb, n);
  const stops = [slab, ...perches, placesOf(climb, n + 1).landing];
  const stuffs = [leg.slab, ...(leg.perches ?? []), [0, after.landing ?? 'stone'] as const].map(stuffOf);
  return stops.slice(1).map((next, k) => ({ way: leg.side === 1 ? -1 : 1, from: stops[k], next, isGhost: stuffs[k] === 'ghost' || stuffs[k + 1] === 'ghost' }));
}

/** Whether both would land there if the holder let go now. */
export function wouldLand(pair: Pair, way: Side, next: Place, holder: 0 | 1): boolean {
  const fly = new SimWorld([pair.climb.room], 0, pair.view.way);
  fly.restore(pair.w.save());
  let lands = false;
  for (let i = 0; i < 90 && !lands; i++) {
    fly.step([to(way) | pair.light, to(way)]);
    const { grounded, pos } = fly.view().heroes[holder];
    lands = i > 10 && grounded && Math.abs(pos.y - FEET - next.y) < 0.12 && pos.x > next.x0 - 0.2 && pos.x < next.x1 + 0.2;
  }
  fly.dispose();
  return lands;
}

/** The holder lets go at a good moment, holds on where they land, and the partner climbs up. */
export function flingOver(pair: Pair, { way, from, next, isGhost }: ReturnType<typeof flingsOf>[number], holder: 0 | 1): void {
  const swinger = holder === 0 ? 1 : 0;
  pair.light = isGhost ? Skill : 0;
  hang(pair, way, way === 1 ? from.x1 : from.x0, holder);
  // A player sees it coming by how fast it goes; here it is tried out.
  const isGood = (): boolean => pair.heroes[swinger].vel.x * way > 6 && pair.heroes[swinger].vel.y > 1.5 && wouldLand(pair, way, next, holder);
  pair.until(isGood, swinger, () => pump(pair, swinger, way), () => HOLD, 'swings', 2400);
  let t = 0;
  pair.until(() => t > 10 && pair.heroes[holder].grounded, holder, () => (t++, to(way)), () => to(way), 'flies', 200);
  pair.until(() => pair.heroes[holder].bracing, holder, () => HOLD, () => 0, 'holds on after the flight', 5);
  if (swinger === 0) pair.light = 0;
  if (!pair.stands(swinger, next.y)) pair.climbUp(swinger, next.y);
  if (!pair.stands(holder, next.y)) throw new Error(`the holder let go: ${pair.where()}`);
  if (isGhost) pair.light = Skill;
}

/** Both on a ledge, side by side. */
export const bothOn = ({ x0, x1, y }: Place): [Vec, Vec] => {
  const middle = (x0 + x1) / 2;
  return [{ x: middle - 0.3, y: y + FEET + 0.02 }, { x: middle + 0.3, y: y + FEET + 0.02 }];
};

/** What the holder of fling `k` of leg `n` stands on. */
export const under = ({ legs }: Climb, n: number, k: number): string => stuffOf([legs[n].slab, ...(legs[n].perches ?? [])][k]);

/** From the floor to the way out in one go, after standing there for so many steps. */
export function goAllTheWay(climb: Climb, after = 0): Pair {
  const { room, legs } = climb;
  const pair = new Pair(climb);
  pair.press(0, 0, after);
  legs.forEach((_, n) => {
    goUp(pair, n);
    flingsOf(climb, n).forEach((fling, k) => flingOver(pair, fling, fling.isGhost || under(climb, n, k) === 'ghost' || k % 2 === 0 ? 0 : 1));
  });
  pair.light = 0;
  const { exit } = room;
  const y = exit.y - exit.hh;
  hopTo(pair, placesOf(climb, legs.length - 1).slab, { x0: exit.x - exit.hw - 0.8, x1: exit.x + exit.hw + 0.8, y });
  for (const i of [0, 1] as const) pair.goTo(i, exit.x + (i - 0.5) * 0.6);
  pair.until(() => pair.view.finished, 0, () => 0, () => 0, 'the way out', 60);
  return pair;
}
