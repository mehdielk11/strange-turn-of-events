import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { networkOf } from '../../server/site';
import { Visitors } from '../../server/visitors';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const ask = async (visitors: Visitors, network: string, what = 'rooms') =>
  (await visitors.fetch(new Request(`https://visitors/${what}`, { method: 'POST', body: network }))).status;

test('ten rooms a minute for each', async () => {
  const visitors = new Visitors();
  for (let i = 0; i < 10; i++) expect(await ask(visitors, 'a')).toBe(204);
  expect(await ask(visitors, 'a')).toBe(429);
  expect(await ask(visitors, 'b')).toBe(204);
  vi.advanceTimersByTime(59_999);
  expect(await ask(visitors, 'a')).toBe(429);
  vi.advanceTimersByTime(1);
  expect(await ask(visitors, 'a')).toBe(204);
});

test('asking for the relay is counted apart from making rooms', async () => {
  const visitors = new Visitors();
  for (let i = 0; i < 10; i++) expect(await ask(visitors, 'a', 'relay')).toBe(204);
  expect(await ask(visitors, 'a', 'relay')).toBe(429);
  for (let i = 0; i < 10; i++) expect(await ask(visitors, 'a')).toBe(204);
  expect(await ask(visitors, 'b', 'relay')).toBe(204);
  vi.advanceTimersByTime(60_000);
  expect(await ask(visitors, 'a', 'relay')).toBe(204);
});

test('an address is forgotten after a minute, though nobody asks again', async () => {
  const visitors = new Visitors();
  await ask(visitors, 'a');
  vi.advanceTimersByTime(30_000);
  await ask(visitors, 'a');
  await ask(visitors, 'b');
  const held = () => [...visitors['asked'].keys()];
  expect(held()).toEqual(['rooms a', 'rooms b']);
  vi.advanceTimersByTime(30_000);
  expect(held()).toEqual(['rooms b']);
  vi.advanceTimersByTime(30_000);
  expect(held()).toEqual([]);
  expect(vi.getTimerCount()).toBe(0);
});

test.each([
  ['203.0.113.7', '203.0.113.7'],
  ['', ''],
  ['2001:db8:1:2:3:4:5:6', '2001:db8:1:2'],
  ['2001:0DB8:0001:0002::1', '2001:db8:1:2'],
  ['2001:db8::1', '2001:db8:0:0'],
  ['2001:db8:0:0:1::', '2001:db8:0:0'],
  ['2001::3:4:5:6:7', '2001:0:0:3'],
  ['::1', '0:0:0:0'],
  ['::', '0:0:0:0'],
  // An IPv4 address in the form of an IPv6 one.
  ['::ffff:203.0.113.7', '203.0.113.7'],
])('%s counts as %s', (address, network) => {
  expect(networkOf(address)).toBe(network);
});
