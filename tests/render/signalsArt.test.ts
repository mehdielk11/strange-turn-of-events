import { expect, test } from 'vitest';
import { placeOver, type Rect } from '../../src/render/signalsArt';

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
