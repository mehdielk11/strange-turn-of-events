import { afterEach, beforeAll, describe, expect, test } from 'vitest';
import { Btn, type Buttons } from '../../src/sim/buttons';
import { fingerprint } from '../../src/sim/math';
import { greyRoom } from '../../src/sim/levels/grey';
import { flatRoom, type Box, type Room } from '../../src/sim/room';
import { crookedSteeple } from '../../src/sim/levels';
import { initSim, SimWorld } from '../../src/sim/world';
import { block, junkSaves, randomButtons, roomOf } from './helpers';

beforeAll(initSim);

const worlds: SimWorld[] = [];
afterEach(() => {
  for (const w of worlds.splice(0)) w.dispose();
});

function make(room: Room): SimWorld {
  const w = new SimWorld([room]);
  worlds.push(w);
  return w;
}

/** Steps with hero 0 holding `b` and hero 1 idle. */
function run(w: SimWorld, ticks: number, b: Buttons = 0): void {
  for (let i = 0; i < ticks; i++) w.step([b, 0]);
}

const wren = (w: SimWorld) => w.view().heroes[0];

function settled(room: Room = flatRoom): SimWorld {
  const w = make(room);
  run(w, 30);
  return w;
}

const testRoom = (boxes: Box[], x: number, y: number): Room => roomOf(boxes, [{ x, y }, { x, y }], { fallY: -8 });

/** Walls and ledges that keep randomly driven heroes in play and bumping into things. */
const pen = testRoom(
  [
    block(-6, 6, -1, 0),
    block(-7, -6, -1, 10),
    block(6, 7, -1, 10),
    block(-3, -2, 0, 1.2),
    block(1, 3, 1.8, 2.2),
  ],
  0,
  0.5,
);

describe('running and jumping', () => {
  test('heroes start at their spawns and come to rest on the floor', () => {
    const w = settled();
    const [a, b] = w.view().heroes;
    expect(a.pos.x).toBeCloseTo(flatRoom.spawns[0].x, 3);
    expect(b.pos.x).toBeCloseTo(flatRoom.spawns[1].x, 3);
    expect(a.pos.y).toBeCloseTo(0.5, 2);
    expect(a.grounded).toBe(true);
    expect(w.view().tick).toBe(30);
  });

  test('jump rises about 1.5 m', () => {
    const w = settled();
    const start = wren(w).pos.y;
    let top = start;
    for (let i = 0; i < 60; i++) {
      w.step([Btn.Jump, 0]);
      top = Math.max(top, wren(w).pos.y);
    }
    expect(top - start).toBeGreaterThan(1.4);
    expect(top - start).toBeLessThan(1.6);
  });

  test('holding jump jumps only once', () => {
    const w = settled();
    let takeOffs = 0;
    let wasGrounded = true;
    for (let i = 0; i < 180; i++) {
      w.step([Btn.Jump, 0]);
      const grounded = wren(w).grounded;
      if (wasGrounded && !grounded) takeOffs++;
      wasGrounded = grounded;
    }
    expect(takeOffs).toBe(1);
  });

  test('run reaches 5 m/s', () => {
    const w = settled();
    run(w, 60, Btn.Right);
    expect(wren(w).vel.x).toBeCloseTo(5, 1);
    run(w, 60, Btn.Left);
    expect(wren(w).vel.x).toBeCloseTo(-5, 1);
  });

  test('left and right together stand still', () => {
    const w = settled();
    const start = wren(w).pos.x;
    run(w, 60, Btn.Left | Btn.Right);
    expect(Math.abs(wren(w).pos.x - start)).toBeLessThan(0.01);
  });

  test('pressing left and right together while running stops the hero', () => {
    const w = settled();
    run(w, 60, Btn.Right);
    run(w, 60, Btn.Left | Btn.Right);
    expect(Math.abs(wren(w).vel.x)).toBeLessThan(0.01);
  });

  test.each([
    [5, true],
    [8, false],
  ])('jump pressed %i ticks after leaving a ledge works: %s', (late, works) => {
    const w = settled(testRoom([block(-5, 0, -1, 0)], -1, 0.5));
    let guard = 0;
    while (wren(w).grounded && guard++ < 120) run(w, 1, Btn.Right);
    expect(wren(w).grounded).toBe(false);
    run(w, late - 1, Btn.Right);
    run(w, 1, Btn.Right | Btn.Jump);
    expect(wren(w).vel.y > 0).toBe(works);
  });

  test.each([
    [5, true],
    [12, false],
  ])('jump pressed %i ticks before landing still jumps: %s', (early, jumps) => {
    const high = testRoom([block(-5, 5, -1, 0)], 0, 3);
    const scout = make(high);
    run(scout, 2);
    let landing = 2;
    while (!wren(scout).grounded && landing < 200) {
      run(scout, 1);
      landing++;
    }
    expect(wren(scout).grounded).toBe(true);

    const w = make(high);
    run(w, landing - early);
    run(w, 1, Btn.Jump);
    let rose = false;
    for (let i = 0; i < early + 10; i++) {
      run(w, 1);
      if (wren(w).vel.y > 1) rose = true;
    }
    expect(rose).toBe(jumps);
  });

  test('pushing against a wall in mid-air is not standing on ground', () => {
    const w = settled(testRoom([block(-5, 2, -1, 0), block(1, 2, 0, 10)], 0, 0.5));
    run(w, 60, Btn.Right);
    run(w, 1, Btn.Right | Btn.Jump);
    let airborne = 0;
    for (let i = 0; i < 60; i++) {
      run(w, 1, Btn.Right);
      if (wren(w).pos.y > 0.7) {
        airborne++;
        expect(wren(w).grounded).toBe(false);
      }
    }
    expect(airborne).toBeGreaterThan(20);
  });

  test('heroes pass through each other', () => {
    const w = settled();
    for (let i = 0; i < 60; i++) w.step([Btn.Right, Btn.Left]);
    const [a, b] = w.view().heroes;
    expect(a.pos.x).toBeGreaterThan(b.pos.x + 1);
    expect(a.pos.y).toBeCloseTo(0.5, 2);
    expect(b.pos.y).toBeCloseTo(0.5, 2);
  });
});

describe('determinism', () => {
  test('fingerprint is FNV-1a over the saved bytes', () => {
    expect(fingerprint(new Uint8Array())).toBe(0x811c9dc5);
    expect(fingerprint(new TextEncoder().encode('a'))).toBe(0xe40c292c);
    expect(fingerprint(new TextEncoder().encode('foobar'))).toBe(0xbf9cf968);
    const w = settled();
    expect(w.fingerprint()).toBe(fingerprint(w.save()));
  });

  test('save, step 60, restore, step 60 gives the same fingerprint', () => {
    const w = make(pen);
    const buttons = randomButtons(1);
    for (let round = 0; round < 50; round++) {
      const saved = w.save();
      const inputs = Array.from({ length: 60 }, buttons);
      for (const b of inputs) w.step(b);
      const first = w.fingerprint();
      w.restore(saved);
      expect(w.fingerprint()).toBe(fingerprint(saved));
      for (const b of inputs) w.step(b);
      expect(w.fingerprint()).toBe(first);
    }
  });

  test('a world that is restored into matches one that never was', () => {
    const steady = make(greyRoom);
    const jumpy = make(greyRoom);
    const stale = make(greyRoom);
    const buttons = randomButtons(2);
    for (let i = 0; i < 600; i++) {
      const b = buttons();
      steady.step(b);
      stale.restore(jumpy.save());
      stale.step(b);
      jumpy.step(b);
      if (i % 20 === 0) {
        expect(stale.fingerprint()).toBe(steady.fingerprint());
        jumpy.restore(stale.save());
      }
    }
    expect(jumpy.fingerprint()).toBe(steady.fingerprint());
  });

  test('restoring before the first step changes nothing', () => {
    const fresh = make(flatRoom);
    const restored = make(flatRoom);
    restored.restore(fresh.save());
    expect(restored.view()).toEqual(fresh.view());
    run(fresh, 1, Btn.Right | Btn.Jump);
    run(restored, 1, Btn.Right | Btn.Jump);
    expect(restored.fingerprint()).toBe(fresh.fingerprint());
  });

  test('a save that is junk is refused, and the world goes on as if nothing had happened', () => {
    const steady = make(greyRoom);
    const troubled = make(greyRoom);
    const buttons = randomButtons(3);
    for (const bad of junkSaves(steady)) {
      expect(() => troubled.restore(bad.data), bad.name).toThrow();
      for (let i = 0; i < 20; i++) {
        const b = buttons();
        steady.step(b);
        troubled.step(b);
      }
      expect(troubled.fingerprint(), bad.name).toBe(steady.fingerprint());
    }
  });

  test('the state of one room with the physics of another is refused, and so are corners that do not agree with what is solid', () => {
    const parts = (save: Uint8Array): [Uint8Array, any] => {
      const end = 4 + new DataView(save.buffer, save.byteOffset).getUint32(0);
      return [save.subarray(0, end), JSON.parse(new TextDecoder().decode(save.subarray(end)))];
    };
    const join = (physics: Uint8Array, state: unknown): Uint8Array => new Uint8Array([...physics, ...new TextEncoder().encode(JSON.stringify(state))]);
    const { rooms } = crookedSteeple;
    const w = new SimWorld(rooms);
    const before = w.fingerprint();
    const saves = rooms.map((room, n) => {
      const [physics, state] = parts(make(room).save());
      return { physics, state: { ...state, room: n } };
    });
    saves.forEach(({ physics }, p) => saves.forEach(({ state }, s) => {
      if (p === s) expect(() => new SimWorld(rooms).restore(join(physics, state)), `room ${p}`).not.toThrow();
      else expect(() => w.restore(join(physics, state)), `physics of ${p}, state of ${s}`).toThrow('a world of another room');
    }));
    const { physics, state } = saves.find((_, n) => rooms[n].cracked.length > 0)!;
    const active = state.active.map((is: boolean, c: number) => (c === state.active.length - 1 ? !is : is));
    expect(() => w.restore(join(physics, { ...state, active }))).toThrow('not a saved state');
    expect(w.fingerprint()).toBe(before);
  });

  test('a world that broke in the middle of a step can still be put back', () => {
    const w = settled();
    const good = w.save();
    const before = w.fingerprint();
    // One changed byte of Rapier's own data, which it reads without complaint.
    const bad = good.slice();
    bad[139] ^= 0xff;
    w.restore(bad);
    expect(() => run(w, 1)).toThrow('unreachable');
    w.restore(good);
    expect(w.fingerprint()).toBe(before);
    run(w, 60, Btn.Right);
    const steady = settled();
    run(steady, 60, Btn.Right);
    expect(w.fingerprint()).toBe(steady.fingerprint());
  });

  test('a world that broke in the middle of a step can still be disposed of', () => {
    const w = make(flatRoom);
    const bad = w.save();
    bad[139] ^= 0xff;
    w.restore(bad);
    expect(() => run(w, 1)).toThrow('unreachable');
    expect(() => w.dispose()).not.toThrow();
  });

  test('a press held across a save is not a new press after restore', () => {
    const w = settled();
    run(w, 90, Btn.Jump);
    const copy = make(flatRoom);
    copy.restore(w.save());
    run(copy, 1, Btn.Jump);
    expect(wren(copy).vel.y).toBeLessThan(0.1);
  });

  test('two worlds given the same buttons match for 10,000 steps', () => {
    const a = make(pen);
    const b = make(pen);
    const buttons = randomButtons(3);
    for (let i = 1; i <= 10_000; i++) {
      const input = buttons();
      a.step(input);
      b.step(input);
      if (i % 500 === 0) expect(a.fingerprint()).toBe(b.fingerprint());
    }
    expect(a.view()).toEqual(b.view());
    expect(a.view().tick).toBe(10_000);
    for (const h of a.view().heroes) expect(Math.abs(h.pos.x)).toBeLessThan(6);
  });
});
