import { expect, test } from 'vitest';
import { noiseFrom } from '../../src/render/palette';
import { besideOf, placeOver, type Rect } from '../../src/render/signalsArt';

const screen = { width: 800, height: 600 };
const size = { width: 200, height: 40 };
const covers = (a: Rect, b: Rect): boolean => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

test('words over a hero cover neither a name nor the exit label, and stay on the screen', () => {
  const name = { x: 370, y: 300, width: 60, height: 18 };
  const free = placeOver({ x: 400, y: 330 }, size, [name], screen);
  expect(free.x).toBe(300);
  expect(free.y + free.height).toBeLessThan(name.y);

  for (const x of [5, 100, 400, 700, 795]) {
    for (const y of [20, 60, 90, 200, 580]) {
      const exit = { x: x - 40, y: y - 60, width: 80, height: 18 };
      const own = { x: x - 30, y: y - 38, width: 60, height: 18 };
      const at = placeOver({ x, y }, size, [exit, own], screen);
      expect(covers(at, exit), `${x}, ${y}`).toBe(false);
      expect(at.x).toBeGreaterThanOrEqual(0);
      expect(at.x + at.width).toBeLessThanOrEqual(800);
      expect(at.y).toBeGreaterThanOrEqual(0);
    }
  }
});

test('words and faces cover neither hero nor name if there is any room, are always on the screen, and stay near', () => {
  const chance = noiseFrom(5);
  const between = (low: number, high: number): number => low + chance() * (high - low);
  let tight = 0;
  for (let i = 0; i < 3000; i++) {
    const area = [{ width: 1920, height: 960 }, { width: 1280, height: 600 }, { width: 400, height: 700 }, { width: 330, height: 180 }][i % 4];
    const zoom = Math.min(area.width / 11.5, area.height / 7.8);
    const heads = [0, 1].map(() => ({ x: between(20, area.width - 20), y: between(30, area.height - 20) }));
    const taken = heads.flatMap(({ x, y }): Rect[] => [
      { x: x - 0.42 * zoom, y: y - 0.78 * zoom, width: 0.84 * zoom, height: 1.3 * zoom },
      { x: x - 25, y: y - 0.86 * zoom - 18, width: 50, height: 18 },
    ]);
    const words = i % 3 ? { width: between(80, 268), height: between(40, 85) } : { width: 60, height: 58 };
    const at = placeOver(heads[0], words, taken, area);
    expect(at.x).toBeGreaterThanOrEqual(0);
    expect(at.y).toBeGreaterThanOrEqual(0);
    expect(at.x + at.width).toBeLessThanOrEqual(area.width + 1e-6);
    expect(at.y + at.height).toBeLessThanOrEqual(area.height + 1e-6);
    const hides = (r: Rect): boolean => taken.some((o) => covers({ x: r.x + 0.01, y: r.y + 0.01, width: r.width - 0.02, height: r.height - 0.02 }, o));
    if (!hides(at)) {
      // Not at the other end of a wide screen.
      if (area.width > 1000) expect(Math.hypot(at.x + at.width / 2 - heads[0].x, at.y + at.height / 2 - heads[0].y)).toBeLessThan(500);
      continue;
    }
    tight++;
    for (let x = 0; x <= area.width - words.width; x += 5) {
      for (let y = 0; y <= area.height - words.height; y += 5) expect(hides({ x, y, ...words }), `${i}: free at ${x}, ${y}`).toBe(true);
    }
  }
  // It is only in the smallest window that there may be none.
  expect(tight).toBeLessThan(750);
});

test('what would cover a hero goes to the nearer side of them, if there is room', () => {
  const screen = { width: 800, height: 600 };
  const at = { x: 300, y: 100, width: 200, height: 60 };
  expect(besideOf(at, [{ x: 100, y: 100, width: 60, height: 100 }], screen)).toEqual(at);
  expect(besideOf(at, [{ x: 320, y: 100, width: 60, height: 100 }], screen).x).toBe(388);
  expect(besideOf(at, [{ x: 440, y: 100, width: 60, height: 100 }], screen).x).toBe(232);
  // At the edge there is only one side.
  expect(besideOf({ ...at, x: 8 }, [{ x: 40, y: 100, width: 60, height: 100 }], screen).x).toBe(108);
});

test('stepping aside for one hero never covers the other if there is room', () => {
  const screen = { width: 1280, height: 600 };
  const at = { x: 510, y: 0, width: 260, height: 170 };
  const bodies = [320, 640].map((x) => ({ x: x - 32, y: 60, width: 64, height: 100 }));
  const free = besideOf(at, bodies, screen);
  expect(bodies.some((b) => covers(free, b))).toBe(false);
});
