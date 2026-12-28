import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { Delivery } from '../../src/app/delivery';
import { LagLink, type Link, type Message } from '../../src/net/link';
import { Session } from '../../src/net/session';
import { flatRoom } from '../../src/sim/room';
import { initSim, SimWorld } from '../../src/sim/world';

beforeAll(initSim);
beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const now = (): number => performance.now();

test.each([0, 50, 100, 150, 200, 300])('the session measures the ping that the slider says: %i ms', (ping) => {
  const receivers: ((m: Message) => void)[] = [];
  const sides = ([0, 1] as const).map((player) => {
    const wire: Link = {
      send: (m) => void setTimeout(() => receivers[1 - player]?.(structuredClone(m))),
      onMessage: (cb) => void (receivers[player] = cb),
      close: () => {},
    };
    const link = new LagLink(wire, now, player + 1);
    link.oneWayMs = ping / 2;
    const world = new SimWorld([flatRoom]);
    const session = new Session({ world, link, player, now });
    const delivery = new Delivery(link, now);
    const frame = (): void => {
      session.frame(0);
      delivery.pump();
    };
    return { world, session, delivery, frame };
  });
  // The windows draw at the same moments, one after the other.
  for (let i = 0; i < 400; i++) {
    for (const { frame } of sides) frame();
    vi.advanceTimersByTime(i % 3 === 0 ? 16 : 17);
  }
  for (const { session, delivery, world } of sides) {
    // The answer waits for the other window's next frame, so up to a frame is added.
    expect(session.stats.pingMs).toBeGreaterThanOrEqual(ping);
    expect(session.stats.pingMs).toBeLessThanOrEqual(ping + 18);
    delivery.stop();
    world.dispose();
  }
  // Only what was already on the wire is left.
  vi.advanceTimersByTime(1);
  expect(vi.getTimerCount()).toBe(0);
});

test('messages go out when they are due although no frame comes, and none after stop', () => {
  const sent: [number, number][] = [];
  const wire: Link = { send: (m) => sent.push([m.run, now()]), onMessage: () => {}, close: () => {} };
  const link = new LagLink(wire, now, 1);
  const delivery = new Delivery(link, now);
  const from = now();
  const send = (run: number, oneWayMs: number): void => {
    link.oneWayMs = oneWayMs;
    link.send({ t: 'hello', run, room: 0, way: 'lanterns' });
  };
  send(1, 50);
  send(2, 80);
  delivery.pump();
  vi.advanceTimersByTime(10);
  // One that is due before those already under way.
  send(3, 10);
  delivery.pump();
  vi.advanceTimersByTime(200);
  expect(sent.map(([run, at]) => [run, at - from])).toEqual([[3, 20], [1, 50], [2, 80]]);

  send(4, 50);
  delivery.pump();
  delivery.stop();
  vi.advanceTimersByTime(200);
  expect(sent).toHaveLength(3);
});
