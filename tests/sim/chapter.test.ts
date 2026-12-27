import { afterEach, beforeAll, describe, expect, test } from 'vitest';
import { MAX_GUESSED } from '../../src/net/tuning';
import { Btn, type Buttons } from '../../src/sim/buttons';
import { crookedSteeple } from '../../src/sim/levels';
import type { Room } from '../../src/sim/room';
import { EXIT_TICKS, RESET_TICKS } from '../../src/sim/tuning';
import { initSim, SimWorld } from '../../src/sim/world';
import { expectSame, start, type Duel } from '../net/helpers';
import { block, randomButtons, roomOf } from './helpers';
import { practice } from './tryouts';
import { throughChapter, towardsExit, walkThrough } from './walk';

const { Left, Right, Jump, Brace, Tug, Skill, Reset } = Btn;
const WREN = 0;
const BODKIN = 1;
/** The last room of the chapter. */
const LAST = crookedSteeple.rooms.length - 1;

beforeAll(initSim);

const worlds: SimWorld[] = [];
afterEach(() => {
  for (const w of worlds.splice(0)) w.dispose();
});

function make(rooms: Room[], start = 0): SimWorld {
  const w = new SimWorld(rooms, start);
  worlds.push(w);
  return w;
}

function run(w: SimWorld, ticks: number, wren: Buttons = 0, bodkin: Buttons = 0): void {
  for (let i = 0; i < ticks; i++) w.step([wren, bodkin]);
}

/** Steps until `done`, which must happen within 600 steps. */
function runUntil(w: SimWorld, done: () => boolean, wren: Buttons = 0, bodkin: Buttons = 0): void {
  for (let i = 0; i < 600 && !done(); i++) run(w, 1, wren, bodkin);
  expect(done()).toBe(true);
}

const leaves = (w: SimWorld, wren: Buttons = 0, bodkin: Buttons = 0): void => runUntil(w, () => w.view().room !== 0, wren, bodkin);

const floor = block(-20, 20, -1, 0);
/** Both begin in the exit, and only have to stand. */
const hall = roomOf([floor], [{ x: 0, y: 0.5 }, { x: 1, y: 0.5 }], { name: 'Hall', exit: block(-3, 3, 0, 1) });
/** Not in the exit, and to be told from the hall by where they begin. */
const next = roomOf([floor], [{ x: 6, y: 0.5 }, { x: 8, y: 0.5 }], { name: 'Next' });

describe('from room to room', () => {
  test('both in the exit for 30 ticks moves on; one alone does not', () => {
    const w = make([hall, next]);
    // They start a hair above the floor.
    runUntil(w, () => w.view().heroes.every((h) => h.grounded));
    run(w, EXIT_TICKS - 2);
    expect(w.view().room).toBe(0);
    run(w, 2);
    const moved = w.view();
    expect(moved.room).toBe(1);
    expect(moved.since).toBeLessThanOrEqual(1);
    expect(moved.tick).toBeGreaterThanOrEqual(EXIT_TICKS);
    expect(moved.heroes.map((h) => h.pos.x)).toEqual([6, 8]);

    for (const alone of [WREN, BODKIN]) {
      const spawns = alone === WREN ? ([{ x: 0, y: 0.5 }, { x: 4, y: 0.5 }] as const) : ([{ x: 4, y: 0.5 }, { x: 0, y: 0.5 }] as const);
      const one = make([{ ...hall, spawns: [...spawns] }, next]);
      run(one, 10 * EXIT_TICKS);
      expect(one.view().room, `hero ${alone} alone`).toBe(0);
    }
  });

  test('the 30 ticks are in a row: whoever leaves or jumps begins them again', () => {
    const w = make([hall, next]);
    for (let i = 0; i < 10; i++) {
      run(w, EXIT_TICKS - 10);
      run(w, 1, 0, Jump);
      runUntil(w, () => w.view().heroes[BODKIN].grounded);
      expect(w.view().room).toBe(0);
    }
    run(w, EXIT_TICKS + 1);
    expect(w.view().room).toBe(1);
  });

  test('one hero in the exit while the other hangs: nothing happens until both stand there', () => {
    // A ledge with its edge at x = 0. The exit takes in the air beside it as well.
    const ledge = roomOf([block(-10, 0, -10, 0)], [{ x: 0.27, y: 0.5 }, { x: -0.5, y: 0.5 }], { exit: block(-9, 3, -9, 3) });
    const w = make([ledge, next]);
    run(w, 200, 0, Brace);
    const { heroes, taut } = w.view();
    expect(taut).toBe(true);
    expect(heroes[WREN].grounded).toBe(false);
    expect(Math.abs(heroes[WREN].pos.y + 4.5)).toBeLessThan(1);
    expect(w.view().room).toBe(0);
    // She climbs up to him.
    for (let i = 0; i < 400 && w.view().room === 0; i++) run(w, 1, w.view().heroes[WREN].grounded ? 0 : Tug, Brace);
    expect(w.view().room).toBe(1);
  });

  test('the next room begins as if nothing had been before it', () => {
    const w = make([hall, next]);
    // With a tug, a slide and a jump still going on.
    run(w, 5, Brace, Tug);
    run(w, 100, 0, 0);
    expect(w.view().room).toBe(1);
    const fresh = make([hall, next], 1);
    run(fresh, w.view().since);
    expect(w.view()).toEqual({ ...fresh.view(), tick: w.view().tick });
    // Whoever falls comes back to where this room began, not to the one before.
    const pit = roomOf([block(5, 9, -1, 0)], next.spawns, { fallY: -3 });
    const falls = make([hall, pit]);
    leaves(falls);
    for (let i = 0; i < 300 && falls.view().heroes[WREN].pos.y > -3; i++) run(falls, 1, Right, Right);
    run(falls, 2, 0, 0);
    const back = falls.view();
    expect(back.room).toBe(1);
    expect(back.heroes[WREN].pos.y).toBeGreaterThan(0);
    expect(back.heroes[WREN].pos.x).toBeLessThan(9);
  });

  test('a key held through the change is not a new press', () => {
    const held = make([hall, next]);
    // She jumps once in the hall, lands, and goes on holding it.
    leaves(held, Jump);
    run(held, 10, Jump, 0);
    expect(held.view().heroes[WREN].pos.y).toBeLessThan(0.51);
    run(held, 1, 0, 0);
    run(held, 3, Jump, 0);
    expect(held.view().heroes[WREN].pos.y).toBeGreaterThan(0.6);
  });

  test('a chain bent round a post at the change is straight in the next room, and comes back with the old one', () => {
    // They start on top of the post, and each steps down on their own side.
    const post = roomOf([floor, block(-0.3, 0.3, 0, 1.2)], [{ x: -0.1, y: 1.7 }, { x: 0.1, y: 1.7 }], { exit: block(-3, 3, 0, 1) });
    const w = make([post, next]);
    run(w, 20, Left, Right);
    runUntil(w, () => w.view().bends.length === 2);
    let before = w.save();
    let { bends } = w.view();
    for (let i = 0; i < 600 && w.view().room === 0; i++) {
      before = w.save();
      ({ bends } = w.view());
      run(w, 1);
    }
    expect(bends).toHaveLength(2);
    expect(w.view()).toMatchObject({ room: 1, bends: [], taut: false });
    run(w, 100, Left, Right);
    const print = w.fingerprint();
    w.restore(before);
    expect(w.view()).toMatchObject({ room: 0, bends });
    run(w, 1);
    run(w, 100, Left, Right);
    expect(w.fingerprint()).toBe(print);
  });

  test('after the last room it stays finished, until both ask to start over', () => {
    const w = make([next, hall], 1);
    run(w, EXIT_TICKS + 2);
    const { finishedAt } = w.view();
    expect(w.view()).toMatchObject({ room: 1, finished: true });
    expect(finishedAt).toBeGreaterThanOrEqual(EXIT_TICKS);
    expect(finishedAt).toBeLessThanOrEqual(w.view().tick);
    // Walking out again changes nothing, and neither does one alone who holds Reset.
    run(w, 90, Right, Right);
    expect(w.view().heroes[WREN].pos.x).toBeGreaterThan(3.5);
    run(w, 3 * RESET_TICKS, Reset, 0);
    expect(w.view()).toMatchObject({ room: 1, finished: true, finishedAt });
    run(w, RESET_TICKS, Reset, Reset);
    expect(w.view()).toMatchObject({ room: 0, finished: false, finishedAt: null, since: 0 });
    expect(w.view().heroes.map((h) => h.pos.x)).toEqual([6, 8]);
    // Held on, it does not begin again and again.
    run(w, 5 * RESET_TICKS, Reset | Right, Reset);
    expect(w.view().since).toBe(5 * RESET_TICKS);
    expect(w.view().heroes[WREN].pos.x).toBeGreaterThan(8);
  });

  test('the chapter of the game can be played to its end', () => {
    const w = make(crookedSteeple.rooms);
    run(w, 100);
    for (const b of throughChapter()) w.step(b);
    expect(w.view()).toMatchObject({ room: LAST, finished: true });
  }, 30_000);

  test('before the end, both holding Reset begin the room again and not the chapter', () => {
    const w = make([hall, next], 1);
    run(w, 60, Right, Right);
    run(w, RESET_TICKS, Reset, Reset);
    expect(w.view().room).toBe(1);
    expect(w.view().heroes.map((h) => h.pos.x)).toEqual([6, 8]);
  });

  test('a world can begin in any room, and be begun again in any other', () => {
    const w = make([hall, next, hall], 1);
    expect(w.view()).toMatchObject({ room: 1, tick: 0, since: 0, finished: false });
    run(w, 50, Right, Left);
    for (const room of [2, 0, 1]) {
      w.startAt(room);
      expect(w.fingerprint()).toBe(make([hall, next, hall], room).fingerprint());
    }
  });
});

describe('saving', () => {
  const rooms = [hall, next];

  test('restore works from either side of a room change', () => {
    const w = make(rooms);
    const buttons = randomButtons(5);
    const early = w.save();
    run(w, 10);
    const before = w.save();
    leaves(w);
    const at = w.save();
    const later = Array.from({ length: 60 }, buttons);
    for (const b of later) w.step(b);
    const after = w.save();
    const print = w.fingerprint();

    // Back into the first room, and through the change once more.
    w.restore(before);
    expect(w.view()).toMatchObject({ room: 0, tick: 10, since: 10 });
    leaves(w);
    expect(w.save()).toEqual(at);
    for (const b of later) w.step(b);
    expect(w.fingerprint()).toBe(print);

    // Forward, in a world that has never been in the second room, and from there back into the first.
    const other = make(rooms);
    other.restore(after);
    expect(other.view()).toEqual(w.view());
    run(other, 30, Left, Skill);
    run(w, 30, Left, Skill);
    expect(other.fingerprint()).toBe(w.fingerprint());
    other.restore(early);
    run(other, 10);
    expect(other.save()).toEqual(before);
  });

  test('a chapter restored at every step, after a look ahead, ends like one that never was', () => {
    const last = practice.length - 1;
    const script = walkThrough(practice, 0, last);
    const steady = make(practice);
    const jumpy = make(practice);
    let undone = 0;
    for (const b of script) {
      const saved = jumpy.save();
      const { room } = jumpy.view();
      for (let i = 0; i < 3; i++) jumpy.step(b);
      if (jumpy.view().room !== room) undone++;
      jumpy.restore(saved);
      jumpy.step(b);
      steady.step(b);
      if (jumpy.fingerprint() !== steady.fingerprint()) throw new Error(`differs at step ${steady.view().tick}`);
    }
    expect(steady.view().room).toBe(last);
    // Otherwise no change was ever taken back.
    expect(undone).toBeGreaterThanOrEqual(last * 2);
  });

  test('worlds that differ only in the room have different fingerprints', () => {
    const [a, b] = [make([hall, hall]), make([hall, hall], 1)];
    expect(a.view().heroes).toEqual(b.view().heroes);
    expect(a.fingerprint()).not.toBe(b.fingerprint());
  });

  test('which corners the chain can bend round is part of what is saved', () => {
    const post = roomOf([floor, block(-0.3, 0.3, 0, 1.2)], [{ x: -0.1, y: 1.7 }, { x: 0.1, y: 1.7 }]);
    const [w, copy] = [make([post]), make([post])];
    const active = w['state'].active;
    expect(active).toHaveLength(6);
    expect(active.every(Boolean)).toBe(true);
    // As if the post were not there for the chain.
    active[4] = active[5] = false;
    expect(w.fingerprint()).not.toBe(copy.fingerprint());
    copy.restore(w.save());
    run(copy, 60, Left, Right);
    expect(copy.view().bends).toEqual([]);
    const solid = make([post]);
    run(solid, 60, Left, Right);
    expect(solid.view().bends).toHaveLength(2);
  });
});

/** Both go for the exit of whatever room they see themselves in. */
function walk(d: Duel): void {
  d.sides.forEach((s, i) => s.holds(() => towardsExit(s.world.view(), i as 0 | 1, d.rooms)));
}

const mismatches = (d: Duel): number[] => d.sides.map((s) => s.session.stats.mismatches);
const roomsOf = (d: Duel): number[] => d.sides.map((s) => s.world.view().room);

/** Plays on until both have played a while in what is now certain, and compares. */
const expectSameSoFar = (d: Duel): void =>
  expectSame(d, Math.ceil((Math.max(...d.sides.map((s) => s.world.tick)) + 1) / 300) * 300);

describe('two sessions', () => {
  test('two sessions with 75 ms and 5% loss cross every room change and still match', () => {
    const last = practice.length - 1;
    const all = practice.map((_, i) => i);
    for (let seed = 1; seed <= 4; seed++) {
      const d = start({ oneWayMs: 75, loss: 0.05, jitterMs: 15 }, seed, practice);
      walk(d);
      const seen = [new Set<number>(), new Set<number>()];
      for (let s = 0; s < 90 && roomsOf(d).some((room) => room < last); s++) d.run(1000, (p) => seen[p].add(d.sides[p].world.view().room));
      expect(seen.map((s) => [...s])).toEqual([all, all]);
      const random = randomButtons(seed);
      d.sides.forEach((s, i) => s.holds(() => random()[i]));
      expectSameSoFar(d);
      expect(mismatches(d)).toEqual([0, 0]);
      for (const s of d.sides) expect(s.world.corrected).toBeGreaterThan(20);
    }
  }, 60_000);

  test('a wrong guess exactly at the room change is taken back, and the worlds match', () => {
    // [player whose guess it was]: how often the change was seen and then turned out not to be.
    const undone = [0, 0];
    for (const jumper of [0, 1] as const) {
      for (let jumpAt = 18; jumpAt < 34; jumpAt++) {
        const d = start({ oneWayMs: 75 }, 1, [hall, next]);
        d.sides[1 - jumper].holds(() => 0);
        d.sides[jumper].holds((tick) => (tick >= jumpAt && tick < jumpAt + 6 ? Jump : 0));
        const last = [0, 0];
        d.run(3000, (p) => {
          const { room } = d.sides[p].world.view();
          if (room < last[p]) undone[p]++;
          last[p] = room;
        });
        expect(roomsOf(d), `hero ${jumper} jumps at ${jumpAt}`).toEqual([1, 1]);
        d.sides.forEach((s, i) => s.holds(() => (i === 0 ? Left : Right)));
        expectSameSoFar(d);
        expect(mismatches(d)).toEqual([0, 0]);
      }
    }
    for (const times of undone) expect(times).toBeGreaterThan(1);
  }, 30_000);

  test('a world that went wrong before a room change is put right after it', () => {
    const d = start({ oneWayMs: 50 }, 3, [hall, next]);
    for (const s of d.sides) s.holds(() => 0);
    d.run(200);
    const { world } = d.sides[1];
    expect(world.tick).toBeLessThan(EXIT_TICKS);
    // Bodkin's copy has him outside the exit, so there the room does not change.
    const elsewhere = make([{ ...hall, spawns: [{ x: 0, y: 0.5 }, { x: 4, y: 0.5 }] }, next]);
    run(elsewhere, world.tick);
    world.restore(elsewhere.save());
    let behind = 0;
    d.run(2600, (p) => {
      if (p === 1 && world.tick > EXIT_TICKS + 3 && world.view().room === 0) behind++;
    });
    expect(behind).toBeGreaterThan(0);
    expect(roomsOf(d)).toEqual([1, 1]);
    expect(d.sides[1].session.stats.mismatches).toBeGreaterThan(0);
  });

  test('a pair with different saved rooms starts at the lower one', () => {
    const four = [hall, next, next, next];
    for (const [starts, lower] of [[[3, 1], 1], [[0, 2], 0], [[2, 2], 2]] as const) {
      for (const lag of [{}, { oneWayMs: 75, loss: 0.1, jitterMs: 40 }]) {
        const d = start(lag, 4, four, [...starts]);
        const seen = [new Set<number>(), new Set<number>()];
        d.run(2500, (p) => d.sides[p].world.tick > 0 && d.sides[p].world.tick < 20 && seen[p].add(d.sides[p].world.view().room));
        expect(seen.map((s) => [...s]), `${starts}`).toEqual([[lower], [lower]]);
        expectSame(d, 300);
        expect(mismatches(d)).toEqual([0, 0]);
      }
    }
  });

  test('the rooms are agreed on although every first hello of one side gets lost', () => {
    for (const from of [0, 1] as const) {
      const d = start({ oneWayMs: 40 }, 5, [hall, next, next], [2, 1]);
      let lost = 0;
      d.tap = (m, player) => (player === from && m.t === 'hello' && lost < 15 ? (lost++, []) : [m]);
      d.run(3000);
      expect(lost).toBe(15);
      expect(d.sides.map((s) => s.session.status)).toEqual(['playing', 'playing']);
      expect(roomsOf(d)).toEqual([1, 1]);
      expectSame(d, 300);
      expect(mismatches(d)).toEqual([0, 0]);
    }
  });

  test('after a reload both go on at the start of the room they were in', () => {
    for (const p of [0, 1] as const) {
      const d = start({ oneWayMs: 50 }, 6, [hall, next, next]);
      for (const s of d.sides) s.holds(() => 0);
      d.run(2000);
      expect(roomsOf(d)).toEqual([1, 1]);
      d.sides[1 - p].holds(() => Right);
      d.run(500);
      // The browser has kept it. The other side has only its own world to go by.
      d.starts[p] = 1;
      d.reload(p).holds(() => 0);
      d.sides[1 - p].holds(() => 0);
      d.run(2000);
      expect(roomsOf(d)).toEqual([1, 1]);
      for (const { world } of d.sides) {
        expect(world.view().since).toBe(world.tick);
        expect(world.view().heroes[0].pos.x).toBeCloseTo(6, 2);
      }
      expect(d.sides[1 - p].session.stats.mismatches).toBe(0);
    }
  });

  test('a room counts as reached once no guess can take it back', () => {
    const d = start({ oneWayMs: 75 }, 1, [hall, next]);
    for (const s of d.sides) s.holds(() => 0);
    // Bodkin jumps so late that Wren's side first takes the room for finished.
    d.sides[1].holds((tick) => (tick >= 24 && tick < 30 ? Jump : 0));
    let early = 0;
    d.run(3000, (p) => {
      const { session, world } = d.sides[p];
      const { room, tick, since } = world.view();
      const { reached, certain } = session;
      if (room !== reached.room) {
        early++;
        expect(tick - since).toBeGreaterThan(certain);
      } else {
        expect(reached.at).toBe(tick - since);
        expect(reached.at).toBeLessThanOrEqual(certain);
      }
      expect(tick - certain).toBeLessThanOrEqual(MAX_GUESSED);
    });
    expect(early).toBeGreaterThan(0);
    for (const { session } of d.sides) expect(session.reached).toMatchObject({ room: 1 });
    expect(d.sides[0].session.reached.at).toBe(d.sides[1].session.reached.at);
  });
});
