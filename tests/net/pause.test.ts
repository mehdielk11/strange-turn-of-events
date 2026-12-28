import { beforeAll, expect, test } from 'vitest';
import type { Message } from '../../src/net/link';
import { COUNTDOWN_MS, MAX_GUESSED } from '../../src/net/tuning';
import { Btn } from '../../src/sim/buttons';
import { initSim } from '../../src/sim/world';
import { expectInStep, FRAME_MS, start, straightRun, type Duel, type Lag, type Side } from './helpers';

beforeAll(initSim);

const statuses = (d: Duel) => d.sides.map((s) => s.session.status);
const ticks = (d: Duel) => d.sides.map((s) => s.world.tick);
/** The game was never begun again. */
const expectNoRestart = (d: Duel) => {
  for (const s of d.sides) expect(s.world.restoredTo).not.toContain(0);
};
const lags: [string, Lag][] = [
  ['no lag', {}],
  ['50 ms and 2% loss', { oneWayMs: 50, loss: 0.02 }],
  ['150 ms, jitter and 10% loss', { oneWayMs: 150, jitterMs: 50, loss: 0.1 }],
];

/** Lets time pass and returns when each side played again. */
function whenPlaying(d: Duel, ms: number): number[] {
  const from = ticks(d);
  const at = [NaN, NaN];
  d.run(ms, (p) => {
    if (Number.isNaN(at[p]) && d.sides[p].world.tick > from[p]) at[p] = d.ms;
  });
  return at;
}

test.each(lags.flatMap(([name, lag]) => ([0, 1] as const).map((p) => [p, name, lag] as const)))(
  'pausing on one side pauses both; resuming keeps the worlds matching (player %i, %s)',
  (p, _, lag) => {
    const d = start(lag, 31);
    d.run(5000);
    const [goes, stays] = [d.sides[p], d.sides[1 - p]];
    goes.hide();
    // Told twice, it is still hidden.
    goes.session.setAway(true);
    expect(goes.session.pause).toEqual({ mine: true, theirs: false, left: null });
    d.run(1000);
    expect(statuses(d)).toEqual(['paused', 'paused']);
    expect(stays.session.pause).toEqual({ mine: false, theirs: true, left: null });
    const stoodAt = ticks(d);
    expect(Math.abs(stoodAt[0] - stoodAt[1])).toBeLessThanOrEqual(MAX_GUESSED + 1);
    d.run(30_000);
    expect(statuses(d)).toEqual(['paused', 'paused']);
    expect(ticks(d)).toEqual(stoodAt);

    const backAt = d.ms;
    goes.hide(false);
    const again = whenPlaying(d, 6000);
    for (const at of again) {
      expect(at - backAt).toBeGreaterThanOrEqual(COUNTDOWN_MS);
      expect(at - backAt).toBeLessThan(COUNTDOWN_MS + 1000);
    }
    expect(Math.abs(again[0] - again[1])).toBeLessThan(400);
    expectNoRestart(d);
    expectInStep(d, 900);
    expectNoRestart(d);
  },
);

test('the countdown goes from 3 seconds to nothing on both sides', () => {
  const d = start({ oneWayMs: 40 }, 32);
  d.run(2000);
  d.sides[0].hide();
  d.run(500);
  d.sides[0].hide(false);
  const seen: [number[], number[]] = [[], []];
  d.run(4000, (p) => {
    const left = d.sides[p].session.pause?.left;
    if (left != null) seen[p].push(left);
  });
  for (const lefts of seen) {
    expect(lefts[0]).toBeGreaterThan(COUNTDOWN_MS - 100);
    expect(lefts.at(-1)).toBeLessThan(2 * FRAME_MS);
    expect(lefts.every((left, i) => i === 0 || left < lefts[i - 1])).toBe(true);
  }
  expect(d.sides.map((s) => s.session.pause)).toEqual([null, null]);
  expect(statuses(d)).toEqual(['playing', 'playing']);
});

test('with both tabs hidden the game waits for both', () => {
  const d = start({ oneWayMs: 50 }, 33);
  d.run(3000);
  d.sides[0].hide();
  d.run(500);
  d.sides[1].hide();
  d.run(5000);
  const stoodAt = ticks(d);
  d.sides[0].hide(false);
  d.run(5000);
  expect(d.sides[0].session.pause).toEqual({ mine: false, theirs: true, left: null });
  expect(ticks(d)).toEqual(stoodAt);
  d.sides[1].hide(false);
  d.run(COUNTDOWN_MS - 100);
  expect(ticks(d)).toEqual(stoodAt);
  d.run(1000);
  expect(statuses(d)).toEqual(['playing', 'playing']);
  expectInStep(d, 600);
  expectNoRestart(d);
});

test('with both tabs hidden at the same moment, and all of it lost, the game still waits for both', () => {
  const d = start({ oneWayMs: 50 }, 34);
  d.run(3000);
  d.tap = () => [];
  for (const s of d.sides) s.hide();
  d.run(3000);
  d.tap = (m) => [m];
  d.sides[1].hide(false);
  d.run(5000);
  expect(d.sides[1].session.pause).toEqual({ mine: false, theirs: true, left: null });
  d.sides[0].hide(false);
  d.run(5000);
  expect(statuses(d)).toEqual(['playing', 'playing']);
  expectInStep(d, 600);
  expectNoRestart(d);
});

test('hiding a tab during the countdown stops it, and it begins anew', () => {
  const d = start({ oneWayMs: 50 }, 35);
  d.run(3000);
  d.sides[0].hide();
  d.run(1000);
  const stoodAt = ticks(d);
  d.sides[0].hide(false);
  d.run(2000);
  d.sides[1].hide();
  d.run(3000);
  expect(ticks(d)).toEqual(stoodAt);
  expect(d.sides[0].session.pause).toEqual({ mine: false, theirs: true, left: null });
  d.sides[1].hide(false);
  d.run(COUNTDOWN_MS - 100);
  expect(ticks(d)).toEqual(stoodAt);
  d.run(1000);
  expectInStep(d, 600);
  expectNoRestart(d);
});

test('a tab hidden only for a moment still makes both count down', () => {
  const d = start({ oneWayMs: 50 }, 36);
  d.run(3000);
  let first = true;
  d.tap = (m) => (m.t === 'pause' && first ? ((first = false), []) : [m]);
  d.sides[0].hide();
  d.sides[0].hide(false);
  d.run(1000);
  expect(first, 'the news of the hiding was lost').toBe(false);
  expect(statuses(d)).toEqual(['paused', 'paused']);
  d.run(3500);
  expect(statuses(d)).toEqual(['playing', 'playing']);
  expectInStep(d, 600);
});

test.each([0, 1] as const)('news of a pause that gets lost is told again, both ways (from player %i)', (p) => {
  const d = start({ oneWayMs: 50 }, 37);
  d.run(3000);
  let lost = 0;
  const loseTen = (m: Message) => (m.t === 'pause' && lost < 10 ? (lost++, []) : [m]);
  d.tap = loseTen;
  d.sides[p].hide();
  d.run(1500);
  expect(lost).toBe(10);
  expect(statuses(d)).toEqual(['paused', 'paused']);
  lost = 0;
  d.sides[p].hide(false);
  d.run(5000);
  expect(lost).toBe(10);
  expect(statuses(d)).toEqual(['playing', 'playing']);
  expectInStep(d, 600);
  expectNoRestart(d);
});

test.each([0, 1] as const)('nobody is left in the pause when the line is dead one way at the end of it (from player %i)', (deaf) => {
  for (const goes of [0, 1] as const) {
    const d = start({ oneWayMs: 50 }, 38);
    d.run(3000);
    d.sides[goes].hide();
    d.run(1000);
    d.tap = (m, from) => (from === deaf ? [] : [m]);
    d.sides[goes].hide(false);
    d.run(6000);
    d.tap = (m) => [m];
    d.run(COUNTDOWN_MS + 1500);
    expect(statuses(d)).toEqual(['playing', 'playing']);
    expectNoRestart(d);
    expectInStep(d, 600);
  }
});

test('nobody starts before the partner knows that the pause is over', () => {
  const d = start({ oneWayMs: 50 }, 48);
  d.run(3000);
  d.sides[0].hide();
  d.run(1000);
  const stoodAt = ticks(d);
  d.tap = () => [];
  d.sides[0].hide(false);
  d.run(8000);
  expect(ticks(d)).toEqual(stoodAt);
  expect(d.sides[0].session.pause).toEqual({ mine: false, theirs: false, left: null });
  d.tap = (m) => [m];
  const again = whenPlaying(d, 5000);
  expect(Math.abs(again[0] - again[1])).toBeLessThan(200);
  expectInStep(d, 600);
  expectNoRestart(d);
});

test('old news that comes late, or twice, does not pause the game again', () => {
  const d = start({ oneWayMs: 50, jitterMs: 100 }, 39);
  const kept: Message[] = [];
  d.tap = (m, from) => {
    if (from === 0 && m.t === 'pause') kept.push(m);
    return [m, m];
  };
  d.run(3000);
  d.sides[0].hide();
  d.run(1000);
  d.sides[0].hide(false);
  d.run(5000);
  expect(kept.some((m) => m.t === 'pause' && m.turn === 1)).toBe(true);
  for (const m of kept) d.deliver(1, m);
  expect(statuses(d)).toEqual(['playing', 'playing']);
  d.run(1000);
  expect(statuses(d)).toEqual(['playing', 'playing']);
  expectInStep(d, 600);
});

test('once both know, nothing more is said of it', () => {
  const d = start({ oneWayMs: 50, loss: 0.05 }, 40);
  d.run(3000);
  d.sides[0].hide();
  d.run(1000);
  let said = 0;
  d.tap = (m) => {
    if (m.t === 'pause') said++;
    return [m];
  };
  d.run(5000);
  expect(said).toBe(0);
  d.sides[0].hide(false);
  d.run(5000);
  expect(said).toBeGreaterThan(0);
  said = 0;
  d.run(5000);
  expect(said).toBe(0);
});

test('guesses that prove wrong are put right while both stand still', () => {
  const d = start({ oneWayMs: 100 }, 41);
  const [wren, bodkin] = d.sides;
  let button: number = Btn.Right;
  wren.holds(() => button);
  bodkin.holds(() => 0);
  d.run(3000);
  // The last thing heard of Wren is that she turned round, after Bodkin has guessed that she had not.
  button = Btn.Left;
  d.run(40);
  const { replayed } = bodkin.session.stats;
  wren.hide();
  d.run(1000);
  expect(bodkin.session.stats.replayed).toBeGreaterThan(replayed);
  expect(bodkin.world.tick).toBeGreaterThan(wren.world.tick);
  const known = wren.world.tick;
  expect(bodkin.world.used.slice(0, known)).toEqual(wren.world.used.slice(0, known));
  expect(bodkin.world.fingerprint()).toBe(straightRun(d.rooms, bodkin.world.used, bodkin.world.tick));
  wren.hide(false);
  expectInStep(d, 600);
  expectNoRestart(d);
});

test('what is tapped during a pause does not count; what is held at its end does', () => {
  const d = start({ oneWayMs: 20 }, 42);
  const [wren, bodkin] = d.sides;
  wren.holds(() => 0);
  bodkin.holds(() => 0);
  d.run(2000);
  wren.hide();
  d.run(500);
  bodkin.holds(() => Btn.Jump);
  d.run(500);
  bodkin.holds(() => Btn.Right);
  wren.hide(false);
  const from = bodkin.world.tick;
  d.run(5000);
  const own = bodkin.world.used.slice(from).map(([, b]) => b);
  expect(own).not.toContain(Btn.Jump);
  expect(own[0]).toBe(0);
  expect(own.slice(2).every((b) => b === Btn.Right)).toBe(true);
});

test('the picture stands still during a pause', () => {
  const d = start({ oneWayMs: 50 }, 43);
  d.run(2000);
  d.sides[0].hide();
  d.run(500);
  const { session } = d.sides[1];
  // As on a screen with 144 Hz, where a frame is less than a tick.
  const shown = new Set<number>();
  for (let i = 0; i < 20; i++) {
    d.ms += 7;
    session.frame(0);
    shown.add(session.ahead);
  }
  expect(shown.size).toBe(1);
});

test.each([
  [0, 0],
  [1, 0],
  [0, 500],
  [1, 500],
  [0, -500],
  [1, -500],
] as const)('a game that begins while a tab is hidden waits for it (player %i, clock %i ms ahead)', (p, ahead) => {
  const d = start({ oneWayMs: 50 }, 44);
  // The later clock names the run, and a hidden tab has no frames in which to do so.
  d.reload(p, ahead).hide();
  d.run(3000);
  expect(d.sides[1 - p].session.pause).toEqual({ mine: false, theirs: true, left: null });
  d.sides[p].hide(false);
  d.run(5000);
  expect(statuses(d)).toEqual(['playing', 'playing']);
  expectInStep(d, 300);
});

test.each([0, 1] as const)('a partner whose page is loaded again while the game is paused is waited for no longer (player %i)', (p) => {
  const d = start({ oneWayMs: 50 }, 45);
  d.run(3000);
  d.sides[p].hide();
  d.run(1000);
  d.reload(p);
  d.run(8000);
  expect(statuses(d)).toEqual(['playing', 'playing']);
  expectInStep(d, 300);
});

test('who stays hidden while the other page is loaded again is waited for', () => {
  const d = start({ oneWayMs: 50 }, 46);
  d.run(3000);
  const stays: Side = d.sides[0];
  stays.hide();
  d.run(1000);
  const again = d.reload(1);
  d.run(5000);
  expect(again.session.pause).toEqual({ mine: false, theirs: true, left: null });
  stays.hide(false);
  d.run(5000);
  expect(statuses(d)).toEqual(['playing', 'playing']);
  expectInStep(d, 300);
});

test('impossible news of a pause is ignored', () => {
  const d = start({ oneWayMs: 50 }, 47);
  let run = 0;
  d.tap = (m) => {
    run = m.run;
    return [m];
  };
  d.run(2000);
  const good = { t: 'pause', run, turn: 1, heard: 0, known: true };
  const bad: unknown[] = [
    { ...good, heard: 1 },
    { ...good, turn: -1 },
    { ...good, turn: 1.5 },
    { ...good, turn: 2 ** 32 },
    { ...good, turn: undefined },
    { ...good, heard: '0' },
    { ...good, known: 1 },
    { ...good, run: run - 1 },
  ];
  for (const m of bad) d.deliver(0, m);
  expect(statuses(d)).toEqual(['playing', 'playing']);
  d.deliver(0, good);
  expect(d.sides[0].session.status).toBe('paused');
});
