import { expect, test } from 'vitest';
import { Slow } from '../../src/app/slow';
import type { Status } from '../../src/net/session';

/** Whether it says slow, looked at every 100 ms. */
function look(...spans: [status: Status, ping: number, ms: number][]): boolean[] {
  const slow = new Slow();
  const seen: boolean[] = [];
  let now = 5000;
  for (const [status, ping, ms] of spans) for (let t = 0; t < ms; t += 100, now += 100) seen.push(slow.see(status, ping, now));
  return seen;
}

test('a ping over 200 ms is slow, and one of 200 is not', () => {
  expect(look(['playing', 200, 5000])).not.toContain(true);
  expect(look(['playing', 201, 5000])).not.toContain(false);
});

test('a game that stands still for more than a second is slow; shorter stops, however many, are not', () => {
  const stop: [Status, number, number][] = [['stalled', 50, 900], ['playing', 50, 100]];
  expect(look(...stop, ...stop, ...stop, ...stop)).not.toContain(true);
  // When nothing at all is heard, it goes from one to the other.
  const seen = look(['playing', 50, 1000], ['stalled', 50, 800], ['waiting', 50, 1000]);
  expect(seen.indexOf(true)).toBe(10 + 11);
});

test('it goes away when all is well, but not at once', () => {
  const seen = look(['stalled', 50, 2000], ['playing', 50, 5000]).slice(20);
  expect(seen.lastIndexOf(true)).toBeGreaterThan(15);
  expect(seen.lastIndexOf(true)).toBeLessThan(25);
});

test('a pause is no slow connection', () => {
  expect(look(['stalled', 50, 500], ['paused', 900, 60_000], ['stalled', 50, 800])).not.toContain(true);
});
