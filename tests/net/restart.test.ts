import { afterEach, beforeAll, expect, test } from 'vitest';
import type { Message } from '../../src/net/link';
import { initSim } from '../../src/sim/world';
import { Duel, straightRun } from './helpers';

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

/** Notes the runs that each player's messages other than hello belong to. */
function watchRuns(d: Duel): [number, number] {
  const runs: [number, number] = [-1, -1];
  const { tap } = d;
  d.tap = (m, from) => {
    if (m.t !== 'hello') runs[from] = m.run;
    return tap(m, from);
  };
  return runs;
}

/** Both play on to `ticks` in one run, and their worlds are the ones their buttons give from tick 0. */
function expectInStep(d: Duel, ticks: number, mismatches = 0): void {
  const runs = watchRuns(d);
  d.runUntilConfirmed(ticks);
  expect(runs[0]).toBe(runs[1]);
  const [a, b] = d.sides.map((s) => s.world);
  expect(a.used.slice(0, ticks)).toEqual(b.used.slice(0, ticks));
  expect(a.prints.get(ticks)).toBe(straightRun(d.room, a.used, ticks));
  expect(b.prints.get(ticks)).toBe(a.prints.get(ticks));
  expect(d.sides.map((s) => s.session.stats.mismatches)).toEqual([mismatches, mismatches]);
}

test('nothing runs until the partner is heard', () => {
  const d = start();
  d.sides[1].paused = true;
  d.run(3000);
  expect(d.sides[0].session.status).toBe('waiting');
  expect(d.sides[0].world.tick).toBe(0);
  d.sides[1].paused = false;
  d.run(200);
  expect(d.sides.map((s) => s.session.status)).toEqual(['playing', 'playing']);
  expectInStep(d, 300);
});

test.each([
  ['the first player', [0]],
  ['the second player', [1]],
  ['both', [0, 1]],
])('lost hellos from %s do not hang the start', (_name, from) => {
  const d = start({ oneWayMs: 50 });
  d.reload(1, 500);
  const lost = [0, 0];
  d.tap = (m, player) => (from.includes(player) && m.t === 'hello' && lost[player]++ < 20 ? [] : [m]);
  d.run(1500);
  for (const player of from) expect(lost[player]).toBeGreaterThan(0);
  expect(d.sides.map((s) => s.session.status)).toEqual(['playing', 'playing']);
  expectInStep(d, 300);
});

// A reloaded window's clock may be ahead, behind, or read just what the first one did.
test.each([
  ['ahead', 1e6],
  ['a little behind', -6000],
  ['far behind', -1e6],
])('a partner whose clock is %s reloads: one new shared start', (_name, clockAhead) => {
  for (const player of [0, 1] as const) {
    const d = start({ oneWayMs: 75, loss: 0.05, jitterMs: 30 }, 11);
    d.run(5000);
    const stayed = d.sides[1 - player];
    expect(stayed.world.tick).toBeGreaterThan(200);
    d.reload(player, clockAhead);
    d.run(2500);
    expect(stayed.world.restoredTo).toContain(0);
    expect(d.sides.map((s) => s.session.status)).toEqual(['playing', 'playing']);
    expectInStep(d, 300);
  }
});

test('a partner that proposes the very number being played still gets a new start', () => {
  for (const player of [0, 1] as const) {
    const d = start({ oneWayMs: 50 }, 12);
    const runs = watchRuns(d);
    d.run(5000);
    const before = runs[0];
    const reloaded = d.reload(player, before - d.ms);
    const sent: Message[] = [];
    const { tap } = d;
    d.tap = (m, from) => {
      if (from === player) sent.push(m);
      return tap(m, from);
    };
    reloaded.nextFrameAt = d.ms;
    d.run(2000);
    expect(sent.find((m) => m.t === 'hello')).toEqual({ t: 'hello', run: before });
    expect(runs[0]).toBeGreaterThan(before);
    expectInStep(d, 300);
  }
});

test.each([
  [0, 0],
  [1e6, -1e6],
  [-1e6, -2e6],
])('both reload at once, clocks off by %i and %i', (first, second) => {
  const d = start({ oneWayMs: 150, loss: 0.1, jitterMs: 60 }, 13);
  d.run(5000);
  d.reload(0, first);
  d.reload(1, second);
  d.run(4000);
  expect(d.sides.map((s) => s.session.status)).toEqual(['playing', 'playing']);
  expectInStep(d, 300);
});

test('one after the other reloads, again and again', () => {
  const d = start({ oneWayMs: 75, loss: 0.05, jitterMs: 30 }, 14);
  for (let i = 0; i < 8; i++) {
    d.run(300 + i * 170);
    d.reload(i % 3 === 0 ? 0 : 1, (i % 2 === 0 ? -1 : 1) * i * 1000);
  }
  d.run(3000);
  expectInStep(d, 600);
});

test('messages of an old run that arrive after a restart change nothing', () => {
  const d = start({ oneWayMs: 50 }, 15);
  const old: [0 | 1, Message][] = [];
  d.tap = (m, from) => {
    old.push([from === 0 ? 1 : 0, m]);
    return [m];
  };
  d.run(3000);
  d.reload(1);
  d.run(100);
  d.tap = (m) => [m];
  d.run(1000);
  const [a, b] = d.sides;
  const restarts = () => d.sides.map((s) => s.world.restoredTo.filter((t) => t === 0).length);
  const before = restarts();
  const tick = a.world.tick;
  // A few at a time, between the messages of the new run.
  expect(old.length).toBeGreaterThan(300);
  while (old.length > 0) {
    for (const [to, m] of old.splice(0, 4)) d.deliver(to, m);
    d.run(17);
  }
  expect(restarts()).toEqual(before);
  expect(b.world.tick).toBeGreaterThan(tick);
  expectInStep(d, 900);
});

test('a stray hello from long ago, coming while the partner is away, does not end the game', () => {
  const d = start({ oneWayMs: 50 }, 16);
  const hellos: Message[] = [];
  d.tap = (m) => {
    if (m.t === 'hello') hellos.push(m);
    return [m];
  };
  d.run(3000);
  d.sides[1].paused = true;
  d.run(3000);
  for (const m of hellos.slice(0, 5)) d.deliver(0, m);
  d.sides[1].paused = false;
  d.run(1000);
  expect(d.sides[0].world.restoredTo).not.toContain(0);
  expectInStep(d, 600);
});

test('two sides that each believe in another run find each other again', () => {
  const d = start({}, 17);
  d.run(2000);
  // Player 0 is told of a higher run by a hello and buttons left over from before both reloaded.
  const run = 9e6;
  d.deliver(0, { t: 'hello', run });
  d.deliver(0, { t: 'inputs', run, last: 3, buttons: [0, 0, 0, 0], ack: 1 });
  d.run(3000);
  expect(d.sides.map((s) => s.session.status)).toEqual(['playing', 'playing']);
  expectInStep(d, 300);
});

test('whoever takes up a higher run passes it on at once', () => {
  const d = start({}, 18);
  d.run(2000);
  const runs = watchRuns(d);
  d.deliver(0, { t: 'hello', run: 9e6 });
  d.run(100);
  expect(runs).toEqual([9e6, 9e6]);
  expectInStep(d, 300);
});
