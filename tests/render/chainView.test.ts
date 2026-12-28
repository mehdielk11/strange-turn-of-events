import { expect, test } from 'vitest';
import { ChainView, LINKS, layLinks } from '../../src/render/chainView';
import type { Vec } from '../../src/sim/math';
import { turned } from '../../src/sim/room';
import { CHAIN_LENGTH, DT } from '../../src/sim/tuning';
import { block } from '../sim/helpers';

const isAt = (a: Vec, b: Vec): boolean => a.x === b.x && a.y === b.y;
const distance = (a: Vec, b: Vec): number => Math.hypot(a.x - b.x, a.y - b.y);
const length = (path: Vec[]): number => path.slice(1).reduce((sum, p, i) => sum + distance(path[i], p), 0);
const lowest = (path: Vec[]): number => Math.min(...path.map((p) => p.y));

/** The point half way along. */
function middle(path: Vec[]): Vec {
  const links = layLinks(path, 2);
  return { x: links[0].x + Math.cos(links[0].angle) * (links[0].length / 2), y: links[0].y + Math.sin(links[0].angle) * (links[0].length / 2) };
}

/** Runs the same ends for a while. */
function settle(view: ChainView, points: Vec[], taut: boolean, seconds: number): Vec[] {
  let path: Vec[] = [];
  for (let t = 0; t < seconds; t += DT) path = view.update(points, taut, DT);
  return path;
}

test('chain view starts and ends exactly at the heroes and passes through every bend', () => {
  const view = new ChainView();
  for (let i = 0; i < 600; i++) {
    // Both heroes move, and bends come and go, also while the chain slides over them.
    const wren = { x: -1 - Math.sin(i / 40), y: Math.cos(i / 30) };
    const bodkin = { x: 1.5 + Math.sin(i / 25), y: -1 + Math.sin(i / 35) };
    const bends = [{ x: 0, y: 1.5 }, { x: 0.4, y: 1.5 }, { x: 0.4, y: 1.1 }].slice(0, Math.floor(i / 50) % 4);
    const path = view.update([wren, ...bends, bodkin], i % 90 > 45, i % 7 === 0 ? 0 : DT);
    expect(isAt(path[0], wren)).toBe(true);
    expect(isAt(path.at(-1)!, bodkin)).toBe(true);
    let from = 0;
    for (const bend of bends) {
      const found = path.findIndex((p, k) => k > from && isAt(p, bend));
      expect(found, `bend at frame ${i}`).toBeGreaterThan(from);
      from = found;
    }
    expect(from).toBeLessThan(path.length - 1);
  }
});

test('chain view stays finite when both ends are at the same point', () => {
  const view = new ChainView([block(-3, 3, -2, -0.5)]);
  const spot = { x: 0, y: 0 };
  for (let i = 0; i < 240; i++) {
    const path = view.update(i % 60 < 30 ? [spot, spot] : [spot, spot, spot], i % 2 === 0, i % 5 === 0 ? 0 : DT);
    const links = layLinks(path, LINKS);
    expect(links).toHaveLength(25);
    for (const l of links) expect([l.x, l.y, l.angle, l.length].every(Number.isFinite)).toBe(true);
    for (const p of path) expect(distance(p, spot)).toBeLessThanOrEqual(CHAIN_LENGTH / 2 + 1e-6);
  }
});

test('a tight chain is a straight line from bend to bend', () => {
  const view = new ChainView();
  const points = [{ x: -2.5, y: 0 }, { x: 0, y: 0 }, { x: 0, y: -2.49 }];
  settle(view, points, false, 1);
  const path = settle(view, points, true, 0.3);
  expect(view.tightness).toBe(1);
  expect(length(path)).toBeCloseTo(4.99, 5);
  for (const p of path) expect(Math.min(Math.abs(p.x), Math.abs(p.y))).toBeLessThan(1e-6);
});

test('a slack chain hangs down between the heroes, all of its length', () => {
  const view = new ChainView();
  const path = settle(view, [{ x: -1.5, y: 0 }, { x: 1.5, y: 0 }], false, 4);
  expect(view.tightness).toBe(0);
  expect(length(path)).toBeGreaterThan(CHAIN_LENGTH * 0.97);
  expect(length(path)).toBeLessThan(CHAIN_LENGTH * 1.03);
  // A 5 m rope hung over 3 m sags 1.8 m.
  expect(lowest(path)).toBeLessThan(-1.7);
  expect(lowest(path)).toBeGreaterThan(-1.95);
});

test('a slack chain lies on the floor, not in it', () => {
  const view = new ChainView([block(-10, 10, -5, 0)]);
  const path = settle(view, [{ x: -0.5, y: 0.5 }, { x: 0.5, y: 0.5 }], false, 3);
  expect(lowest(path)).toBeGreaterThan(0);
  expect(lowest(path)).toBeLessThan(0.1);
});

test('the middle of a slack chain lags behind the heroes and swings on after they stop', () => {
  const view = new ChainView();
  const at = (x: number): Vec[] => [{ x: x - 1.5, y: 0 }, { x: x + 1.5, y: 0 }];
  settle(view, at(0), false, 3);
  let x = 0;
  let most = 0;
  for (let i = 0; i < 20; i++) most = Math.max(most, (x += 5 * DT) - middle(view.update(at(x), false, DT)).x);
  expect(most).toBeGreaterThan(0.2);
  let past = 0;
  for (let i = 0; i < 90; i++) past = Math.max(past, middle(view.update(at(x), false, DT)).x - x);
  expect(past).toBeGreaterThan(0.1);
});

test('slack does not leap over a corner that the chain comes to lie on', () => {
  const view = new ChainView();
  // Nearly all the slack hangs in a loop below Bodkin.
  const [wren, bodkin] = [{ x: 0, y: 0 }, { x: 0.3, y: -3 }];
  let before = layLinks(settle(view, [wren, bodkin], false, 4), LINKS);
  for (let i = 0; i < 60; i++) {
    const links = layLinks(view.update([wren, { x: 0.1, y: -1 }, bodkin], false, DT), LINKS);
    links.forEach((l, k) => expect(distance(l, before[k]), `link ${k}, frame ${i}`).toBeLessThan(0.15));
    before = links;
  }
});

test('when the heroes are put elsewhere the chain is there at once, already hanging', () => {
  const view = new ChainView();
  settle(view, [{ x: 0, y: 0 }, { x: 3, y: 0 }], false, 2);
  const path = view.update([{ x: -20, y: 5 }, { x: -17, y: 5 }], false, DT);
  for (const p of path) expect(Math.abs(p.x + 18.5)).toBeLessThan(2.5);
  expect(lowest(path)).toBeLessThan(5 - 1.4);
});

test('a copy hangs as the chain did, and neither moves the other', () => {
  const ends = [{ x: 0, y: 0 }, { x: 3, y: 0 }];
  const view = new ChainView([block(-5, 5, -3, -1)]);
  const hung = view.update(ends, false, 0);
  const copy = view.copy();
  expect(copy.update(ends, false, 0)).toEqual(hung);
  const swung = settle(copy, [{ x: 1, y: 0 }, { x: 3, y: 1 }], false, 1);
  expect(distance(middle(swung), middle(hung))).toBeGreaterThan(0.3);
  expect(view.update(ends, false, 0)).toEqual(hung);
});

test('links are laid end to end over the whole path, and slide smoothly over a bend', () => {
  let before = layLinks([{ x: 0, y: 0 }, { x: 0, y: 2 }, { x: 0, y: 2 }, { x: 3, y: 2 }], 25);
  expect(before[0]).toMatchObject({ x: 0, y: 0.1 });
  expect(before[24].x).toBeCloseTo(2.9);
  for (let i = 1; i <= 100; i++) {
    const links = layLinks([{ x: 0, y: i / 100 }, { x: 0, y: 2 }, { x: 3 + i / 100, y: 2 }], 25);
    links.forEach((l, k) => expect(distance(l, before[k])).toBeLessThan(0.02));
    before = links;
  }
});

test('a platform that goes soft lets the chain on it fall, and one that is solid again holds it', () => {
  const platform = block(-3, 3, 0, 0.5);
  const view = new ChainView([platform]);
  const ends = [{ x: -1, y: 1 }, { x: 1, y: 1 }];
  const lowest = (boxes: (typeof platform)[]): number => {
    let line = view.update(ends, false, 1 / 60, boxes);
    for (let i = 0; i < 90; i++) line = view.update(ends, false, 1 / 60, boxes);
    return Math.min(...line.map((p) => p.y));
  };
  expect(lowest([platform])).toBeGreaterThan(0.5);
  expect(lowest([])).toBeLessThan(0);
});

// `turn` turns the points of `pins` twice, as `drawn` holds the same ones: the chain leaps. Once each is turned only once, `.fails` goes.
test('a quarter turn of the room takes the chain along as it hangs', () => {
  const view = new ChainView();
  const ends = [{ x: 0, y: 4 }, { x: 2, y: 4 }];
  const before = settle(view, ends, false, 0.5);
  view.turn();
  const after = view.update(ends.map(turned), false, 0);
  // It hangs to the side now, not down.
  expect(distance(turned(middle(before)), middle(after))).toBeLessThan(0.1);
});

test('with a hand on it, the chain is straight from there on, and all the slack hangs below the hand', () => {
  for (const by of [0, 1] as const) {
    const view = new ChainView();
    const [me, hand, partner] = [{ x: -0.15, y: 0 }, { x: 0, y: 0.6 }, { x: 0, y: 2.6 }];
    let path: Vec[] = [];
    for (let i = 0; i < 120; i++) path = view.update(by === 0 ? [me, partner] : [partner, me], false, DT, [], { by, at: hand });
    if (by === 1) path.reverse();
    const from = path.findIndex((p) => isAt(p, hand));
    expect(from).toBeGreaterThan(1);
    for (const p of path.slice(from)) expect(Math.abs(p.x)).toBeLessThan(0.01);
    expect(length(path.slice(from))).toBeCloseTo(2, 1);
    expect(lowest(path)).toBeLessThan(-0.7);
  }
});
