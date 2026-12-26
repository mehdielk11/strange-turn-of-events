import { afterEach, beforeAll, expect, test } from 'vitest';
import type { Message } from '../../src/net/link';
import { Btn } from '../../src/sim/buttons';
import { initSim } from '../../src/sim/world';
import { Duel, straightRun, type Side } from './helpers';

beforeAll(initSim);

const duels: Duel[] = [];
afterEach(() => {
  for (const d of duels.splice(0)) d.dispose();
});

function start(...args: ConstructorParameters<typeof Duel>): Duel {
  const d = new Duel(...args);
  duels.push(d);
  return d;
}

function expectSame(d: Duel, ticks: number): void {
  d.runUntilConfirmed(ticks);
  const [a, b] = d.sides.map((s) => s.world);
  expect(a.used.slice(0, ticks)).toEqual(b.used.slice(0, ticks));
  expect(a.prints.get(ticks)).toBe(straightRun(d.room, a.used, ticks));
  expect(b.prints.get(ticks)).toBe(a.prints.get(ticks));
}

/** Moves a side's world somewhere it should not be, behind its session's back. */
function corrupt(side: Side): void {
  const { world } = side;
  const { tick } = world;
  const good = world.save();
  const spare = new Duel();
  const wrong = spare.sides[0].world;
  for (let i = 0; i < tick; i++) wrong.step([Btn.Right, Btn.Right | Btn.Skill]);
  const bad = wrong.save();
  spare.dispose();
  expect(bad).not.toEqual(good);
  world.restore(bad);
}

test('every message sent twice, and all out of order: same result', () => {
  const d = start({ oneWayMs: 50, jitterMs: 100 }, 21);
  d.tap = (m) => [m, m];
  expectSame(d, 900);
  expect(d.sides.map((s) => s.session.stats.mismatches)).toEqual([0, 0]);
});

test.each([0, 1] as const)('a connection that is dead one way for 2 seconds recovers (from player %i)', (deaf) => {
  // The one who still hears runs on the longest without being heard: more ticks than one message holds.
  const d = start({ oneWayMs: 50 }, 22);
  d.run(3000);
  d.tap = (m, from) => (from === deaf ? [] : [m]);
  d.run(2000);
  d.tap = (m) => [m];
  d.run(1000);
  expect(d.sides.map((s) => s.session.status)).toEqual(['playing', 'playing']);
  for (const s of d.sides) expect(s.world.restoredTo).not.toContain(0);
  expectSame(d, 600);
});

test.each([0, 1] as const)('a lost state is made up for by the next mismatch (player %i corrupted)', (p) => {
  const d = start({ oneWayMs: 50 }, 23);
  for (const s of d.sides) s.holds(() => 0);
  let states = 0;
  d.tap = (m) => (m.t === 'state' && states++ === 0 ? [] : [m]);
  d.run(3000);
  corrupt(d.sides[p]);
  d.run(2000);
  expect(states).toBe(2);
  const settled = d.sides.map((s) => s.session.stats.mismatches);
  expect(settled).toEqual([2, 2]);
  d.run(2000);
  expect(d.sides.map((s) => s.session.stats.mismatches)).toEqual(settled);
});

test.each([0, 1] as const)('repairs work at 150 ms and 10 percent loss, in full play (player %i corrupted)', (p) => {
  const d = start({ oneWayMs: 150, loss: 0.1, jitterMs: 50 }, 24);
  let states = 0;
  d.tap = (m) => {
    if (m.t === 'state') states++;
    return [m];
  };
  d.run(3000);
  let repairs = 0;
  for (let i = 0; i < 8; i++) {
    const before = states;
    corrupt(d.sides[p]);
    d.run(3000);
    // A wrong guess may have put the world back to before the damage first.
    if (states > before) repairs++;
    // No mismatches once it is repaired.
    const { mismatches } = d.sides[0].session.stats;
    d.run(1500);
    expect(d.sides[0].session.stats.mismatches).toBe(mismatches);
  }
  expect(repairs).toBeGreaterThan(0);
  const last = Math.ceil((d.sides[0].world.tick + 60) / 300) * 300;
  d.runUntilConfirmed(last);
  expect(d.sides[0].world.prints.get(last)).toBe(d.sides[1].world.prints.get(last));
}, 20_000);

test('malformed and out-of-range messages are ignored', () => {
  const d = start({ oneWayMs: 50 }, 25);
  let run = 0;
  d.tap = (m) => {
    run = m.run;
    return [m];
  };
  d.run(2000);
  const tick = d.sides[0].world.tick;
  const junk = new Uint8Array(500).map((_, i) => i * 37);
  const bad: unknown[] = [
    undefined, null, 7, 'inputs', [], {}, { t: 'inputs' }, { t: 'hello', run: 'x' }, { t: 'hello', run: -5 },
    { t: 'hello', run: Infinity }, { t: 'hello', run: 1e300 },
    { t: 'inputs', run, last: 1e9, buttons: [1], ack: 5 },
    { t: 'inputs', run, last: tick, buttons: [999], ack: 5 },
    { t: 'inputs', run, last: tick + 1, buttons: [1, 'a', 3], ack: 5 },
    { t: 'inputs', run, last: tick + 100, buttons: Array(20).fill(1), ack: 5 },
    { t: 'inputs', run, last: tick, buttons: [1], ack: 1e9 },
    { t: 'inputs', run, last: tick, buttons: [1], ack: -1 },
    { t: 'inputs', run, last: tick, buttons: [1], ack: 5, lead: NaN },
    { t: 'print', run, tick: 1e9, value: 1 }, { t: 'print', run, tick: -30, value: 1 },
    { t: 'print', run, tick: 31, value: 1 }, { t: 'print', run, tick: 30, value: 'x' },
    { t: 'state', run, tick: 30, data: junk }, { t: 'state', run, tick: tick - 5, data: junk },
    { t: 'state', run, tick: Math.floor(tick / 30) * 30, data: junk },
    { t: 'state', run, tick: Math.floor(tick / 30) * 30, data: new Uint8Array() },
    { t: 'state', run, tick: 1e9, data: junk }, { t: 'state', run, tick: 60, data: 'x' }, { t: 'state', run, tick: 60 },
  ];
  for (let round = 0; round < 3; round++) {
    for (const m of bad) {
      for (const to of [0, 1] as const) expect(() => d.deliver(to, m)).not.toThrow();
      d.run(17);
    }
  }
  expect(d.sides.map((s) => s.session.stats.mismatches)).toEqual([0, 0]);
  for (const s of d.sides) expect(s.world.restoredTo).not.toContain(0);
  expectSame(d, 600);
});

test('a state that was damaged on its way is not used', () => {
  const d = start({ oneWayMs: 50 }, 26);
  for (const s of d.sides) s.holds(() => 0);
  let damaged = 0;
  d.tap = (m): Message[] => {
    if (m.t !== 'state' || damaged > 1) return [m];
    // First cut short, then with one byte changed.
    const data = damaged++ === 0 ? m.data.slice(0, 900) : m.data.map((b, i) => (i === 900 ? b ^ 1 : b));
    return [{ ...m, data }];
  };
  d.run(3000);
  corrupt(d.sides[1]);
  d.run(3000);
  expect(damaged).toBe(2);
  const { mismatches } = d.sides[0].session.stats;
  expect(mismatches).toBe(3);
  d.run(2000);
  expect(d.sides[0].session.stats.mismatches).toBe(3);
});

test('ping is the round trip, give or take the frames it waits for', () => {
  for (const oneWayMs of [0, 50, 150]) {
    const d = start({ oneWayMs }, 27);
    d.run(5000);
    for (const { session } of d.sides) {
      expect(session.stats.pingMs).toBeGreaterThanOrEqual(oneWayMs * 2);
      expect(session.stats.pingMs).toBeLessThan(oneWayMs * 2 + 50);
    }
  }
});

test('never more than 3 ticks in a frame, however long the frame', () => {
  const d = start({}, 28);
  d.run(1000);
  for (const gap of [40, 60, 100, 700, 5000]) {
    d.sides[0].nextFrameAt = d.ms + gap;
    d.run(gap + 500);
  }
  expect(d.sides[0].mostTicksInFrame).toBe(3);
  expectSame(d, 300);
});
