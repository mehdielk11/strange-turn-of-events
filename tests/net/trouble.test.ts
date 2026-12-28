import { beforeAll, expect, test } from 'vitest';
import type { Message } from '../../src/net/link';
import { Btn } from '../../src/sim/buttons';
import { fingerprint } from '../../src/sim/math';
import { initSim } from '../../src/sim/world';
import { junkSaves } from '../sim/helpers';
import { Duel, expectSame, start, type Side } from './helpers';

beforeAll(initSim);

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
    undefined, null, 7, 'inputs', [], {}, { t: 'inputs' }, { t: 'hello', run: 'x', room: 0 },
    { t: 'hello', run: -5, room: 0 }, { t: 'hello', run: Infinity, room: 0, way: 'lanterns' }, { t: 'hello', run: 1e300, room: 0, way: 'lanterns' },
    { t: 'hello', run: run + 1 }, { t: 'hello', run: run + 1, room: -1, way: 'lanterns' }, { t: 'hello', run: run + 1, room: 1e9, way: 'lanterns' },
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

/** Player 0 claims at its next comparison that this is the world, and sends it. */
function claim(d: Duel, data: Uint8Array): void {
  let done = false;
  d.tap = (m): Message[] => {
    if (done || m.t !== 'print' || m.tick <= d.sides[0].world.tick - 60 || d.sides[1].world.tick <= m.tick) return [m];
    done = true;
    return [{ ...m, value: fingerprint(data) }, { t: 'state', run: m.run, tick: m.tick, data }];
  };
  d.run(1500);
  expect(done).toBe(true);
  d.tap = (m) => [m];
}

test('a partner who sends junk for a world, with the print that belongs to it, does not stop the game', () => {
  const d = start({ oneWayMs: 50 }, 27);
  d.run(3000);
  const { session, world } = d.sides[1];
  const all = junkSaves(world);
  for (const [i, { name, data }] of all.entries()) {
    expect(() => claim(d, data), name).not.toThrow();
    expect(session.stats.mismatches, name).toBe(i + 1);
    expect(session.status, name).toBe('playing');
  }
  expectSame(d, 2100);
}, 30_000);

test('a world that breaks only when it is played on is given back as well', () => {
  const d = start({ oneWayMs: 50 }, 28);
  d.run(3000);
  const { session, world } = d.sides[1];
  const other = start();
  for (let i = 0; i < world.tick; i++) other.sides[0].world.step([Btn.Right, Btn.Right]);
  const data = other.sides[0].world.save();
  const { restore, step } = world;
  let breaksAt = Infinity;
  let broke = 0;
  let used = world.used;
  world.restore = (save) => {
    // In the last tick, when all before it, guesses too, have been run in the wrong world.
    breaksAt = fingerprint(save) === fingerprint(data) ? session['run'].tick - 1 : Infinity;
    used = [...world.used];
    restore.call(world, save);
  };
  world.step = (buttons) => {
    if (session['run'].tick === breaksAt) {
      broke++;
      breaksAt = Infinity;
      // Ticks run in the world that is thrown away do not count, and may have been guessed otherwise.
      world.used = used;
      throw new WebAssembly.RuntimeError('unreachable');
    }
    step.call(world, buttons);
  };
  for (let i = 1; i <= 10; i++) {
    claim(d, data);
    expect(broke).toBe(i);
    expect(session.status).toBe('playing');
    expect(session.stats.mismatches).toBe(i);
  }
  expectSame(d, 1500);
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
