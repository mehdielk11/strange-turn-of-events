import { beforeAll, describe, expect, test } from 'vitest';
import { MAX_GUESSED } from '../../src/net/tuning';
import { Btn, type Buttons } from '../../src/sim/buttons';
import type { Vec } from '../../src/sim/math';
import { crookedSteeple } from '../../src/sim/levels';
import { solidBoxes, solidIn } from '../../src/sim/props';
import { crosses, isClear, toppled, turned, type Room } from '../../src/sim/room';
import { CHAIN_LENGTH, EXIT_TICKS, LONG_AGO, RESET_TICKS, SHAKE_TICKS } from '../../src/sim/tuning';
import { initSim, SimWorld, type WorldView } from '../../src/sim/world';
import { expectSame, start } from '../net/helpers';
import { ALL, block, chainInside, chainLength, depth, randomButtons, roomOf } from './helpers';
import { make } from './play';
import { solved } from './rooms/solutions';
import { follow, legAt, Pair, record, reset } from './steps';

beforeAll(initSim);

const standing = solved.greatBell.room;
const lying = solved.topple.room;
const rooms = [standing, lying];
const SOON = 5;

const worlds: SimWorld[] = [];
function tower(at = rooms): SimWorld {
  const w = new SimWorld(at);
  worlds.push(w);
  return w;
}
/** All that is pressed until the tower falls. */
let ringing: [Buttons, Buttons][];
beforeAll(() => {
  ringing = record(standing, solved.greatBell.legs()).script;
  return () => worlds.forEach((w) => w.dispose());
});

/** A world whose tower falls in the next step, with `last` pressed for the last steps before. */
function aboutToFall(last: () => [Buttons, Buttons] = () => [0, 0], steps = SHAKE_TICKS - SOON, at = rooms): SimWorld {
  const w = tower(at);
  ringing.slice(0, -1 - steps).forEach((b) => w.step(b));
  for (let i = 0; i < steps; i++) w.step(last());
  expect(w.view()).toMatchObject({ room: 0, shaking: SHAKE_TICKS - 1 });
  return w;
}

test('once the bell has rung in full the tower shakes for two seconds, and falls', () => {
  const w = tower();
  let rang = -1;
  ringing.forEach((b, i) => {
    w.step(b);
    const { room, bell, shaking, turned } = w.view();
    if (rang < 0 && bell!.rung === 5) rang = i;
    expect(shaking).toBe(rang < 0 || room === 1 ? 0 : i - rang + 1);
    expect(turned).toBe(room === 1 ? 0 : LONG_AGO);
  });
  expect(ringing.length - 1 - rang).toBe(SHAKE_TICKS - 1);
  expect(w.view()).toMatchObject({ room: 1, since: 0, finished: false });
  w.step([0, 0]);
  expect(w.view()).toMatchObject({ room: 1, since: 1, turned: 1, shaking: 0 });
});

test('positions, bends and speeds turn exactly', () => {
  const [tick, first] = [ringing.length, ringing.at(-1)!];
  // Alone, the room is over in the same step and nothing turns.
  const [w, still] = [tower(), tower([standing])];
  for (const b of ringing) for (const each of [w, still]) each.step(b);
  const [before, after] = [still.view(), w.view()];
  expect(first).toBeDefined();
  expect(before).toMatchObject({ tick, finished: true });
  expect(after).toMatchObject({ tick, room: 1, turned: 0, chained: true });
  for (const i of [0, 1] as const) {
    expect(after.heroes[i].pos).toEqual(turned(before.heroes[i].pos));
    expect(after.heroes[i].vel).toEqual(turned(before.heroes[i].vel));
    // They hung over the clapper, high above the floor and moving.
    expect(Math.hypot(before.heroes[i].vel.x, before.heroes[i].vel.y)).toBeGreaterThan(0.1);
  }
  // The bell is loose, so the chain has nothing left to hang from.
  expect(before.bends.length).toBeGreaterThan(0);
  expect(after.bends).toEqual([]);
});

test('a chain that is bent round the tower itself stays bent as it is', () => {
  // As the real one, but with a post beside the bell over which the chain hangs instead.
  const post = block(-0.2, 0.2, 4.5, 5.1);
  const room: Room = { ...standing, boxes: [...standing.boxes, post], bell: { ...standing.bell!, clapper: block(1.8, 2.2, 8, 8.6) } };
  const w = tower([room, toppled(room)]);
  // It has rung already.
  const state = w['state'];
  for (const b of ringing.slice(0, 200)) w.step(b);
  const { bends } = w.view();
  expect(bends.length).toBeGreaterThanOrEqual(2);
  state.bell!.rung = 5;
  let before = w.view();
  while (w.view().room === 0) {
    before = w.view();
    w.step([0, 0]);
  }
  expect(w.view().bends).toEqual(before.bends.map(turned));
});

test('the turn survives rollback', () => {
  const steady = tower();
  const jumpy = tower();
  const script = [...ringing, ...Array.from({ length: 120 }, randomButtons(4))];
  let undone = 0;
  for (const b of script) {
    const saved = jumpy.save();
    const { room } = jumpy.view();
    for (let i = 0; i < 4; i++) jumpy.step([b[1], b[0]]);
    if (jumpy.view().room !== room) undone++;
    jumpy.restore(saved);
    jumpy.step(b);
    steady.step(b);
    if (jumpy.fingerprint() !== steady.fingerprint()) throw new Error(`differs at step ${steady.view().tick}`);
  }
  expect(undone).toBeGreaterThan(0);
  expect(steady.view().room).toBe(1);
}, 30_000);

test('two who play over a bad line fall in the same step, and both worlds match', () => {
  for (let seed = 1; seed <= 3; seed++) {
    const d = start({ oneWayMs: 50, loss: 0.02, jitterMs: 10 }, seed, rooms);
    const fell = [-1, -1];
    d.sides.forEach((side, i) => {
      let pair = new Pair(solved.greatBell.legs());
      let room = 0;
      side.holds(() => {
        const view = side.world.view();
        if (view.room !== room) [room, pair] = [view.room, new Pair(solved.topple.legs(), view.tick)];
        return pair.press(view)[i];
      });
    });
    for (let s = 0; s < 90 && !d.sides.every(({ world }) => world.view().finished); s++) {
      d.run(1000, (p) => {
        const { tick, room, since } = d.sides[p].world.view();
        if (room === 1) fell[p] = tick - since;
      });
    }
    expect(d.sides.map(({ world }) => world.view().finished)).toEqual([true, true]);
    expect(fell[0]).toBeGreaterThan(0);
    expect(fell[1]).toBe(fell[0]);
    expectSame(d, Math.ceil(d.sides[0].world.tick / 300) * 300);
    expect(d.sides.map((s) => s.session.stats.mismatches)).toEqual([0, 0]);
  }
}, 60_000);

test('the fall itself is never a guess: two seconds before, it is settled', () => {
  expect(SHAKE_TICKS).toBeGreaterThan(MAX_GUESSED * 2);
});

describe('wherever they are when it falls', () => {
  test('from every place in the room there is a free one near by, on the same side of every wall', () => {
    const boxes = solidBoxes(lying, solidIn(lying, { ghosts: [], cracked: [] }));
    const solid = solidBoxes(standing, solidIn(standing, { ghosts: [], cracked: [] }));
    let far = 0;
    let places = 0;
    for (let x = -8.8; x < 5.2; x += 0.1) {
      for (let y = 0.5; y < 10; y += 0.1) {
        const at = { x, y };
        if (!isClear(solid, at, at)) continue;
        places++;
        const w = make(standing);
        w.dispose();
        const there = turned(at);
        const free = freeNear(boxes, there);
        if (!free) throw new Error(`nobody fits near ${x}, ${y}`);
        far = Math.max(far, Math.hypot(free.x - there.x, free.y - there.y));
      }
    }
    expect(places).toBeGreaterThan(5000);
    expect(far).toBeLessThan(0.6);
  });

  test('whatever they do while it shakes, nobody ends up in a wall, and both walk out', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const w = aboutToFall(randomButtons(seed, ALL & ~Btn.Reset));
      const check = (): void => {
        const view = w.view();
        const room = rooms[view.room];
        const solid = solidBoxes(room, solidIn(room, view));
        for (const { pos } of view.heroes) if (depth(pos, solid) > 0.05) throw new Error(`seed ${seed}: ${depth(pos, solid)} m in a wall`);
        if (chainInside(w, solid) > 0.02) throw new Error(`seed ${seed}: the chain runs through a wall`);
        if (chainLength(w) > CHAIN_LENGTH + 0.5) throw new Error(`seed ${seed}: the chain is ${chainLength(w)} m long`);
      };
      for (let i = 0; i < 90; i++) {
        w.step([0, 0]);
        check();
      }
      for (let i = 0; !legAt(w.view(), solved.topple.legs()); i++) {
        if (i > 180) throw new Error(`seed ${seed}: they do not come to rest`);
        w.step([0, 0]);
      }
      const { script } = follow(w, solved.topple.legs());
      expect(90 + script.length, `seed ${seed}`).toBeLessThan(15 * 60);
      expect(w.view().finished).toBe(true);
    }
  }, 60_000);

  test('who only runs to the right the whole time walks out too', () => {
    const w = aboutToFall();
    let steps = 0;
    const press = ({ heroes, room }: WorldView): [Buttons, Buttons] =>
      heroes.map(({ pos }) => (room === 1 && pos.x > lying.exit.x ? 0 : Btn.Right)) as [Buttons, Buttons];
    for (; !w.view().finished && steps < 900; steps++) w.step(press(w.view()));
    expect(steps).toBeLessThan(600);
  });
});

test('a reset after the fall puts both on the new floor, and the tower does not stand up again', () => {
  const w = aboutToFall();
  for (let i = 0; i < 100; i++) w.step([0, 0]);
  for (const b of reset) w.step(b);
  expect(w.view().room).toBe(1);
  for (const i of [0, 1] as const) expect(w.view().heroes[i].pos.x).toBeCloseTo(lying.spawns[i].x, 3);
  for (let i = 0; i < RESET_TICKS + EXIT_TICKS; i++) w.step([0, 0]);
  expect(w.view()).toMatchObject({ room: 1, finished: false });
});

test('a reset while it shakes hangs the bell up again', () => {
  const w = tower();
  ringing.slice(0, -100).forEach((b) => w.step(b));
  expect(w.view().shaking).toBeGreaterThan(10);
  for (const b of reset) w.step(b);
  expect(w.view()).toMatchObject({ room: 0, shaking: 0, bell: { rung: 0 } });
  for (let i = 0; i < 200; i++) w.step([0, 0]);
  expect(w.view().room).toBe(0);
});

test('it stands in the chapter right after the bell', () => {
  const n = crookedSteeple.rooms.indexOf(standing);
  expect(n).toBeGreaterThan(0);
  expect(crookedSteeple.rooms[n + 1]).toBe(lying);
  expect(roomOf([], standing.spawns).topples).toBeUndefined();
});

/** What the world does, written once more: the nearest place on circles around. */
function freeNear(boxes: Parameters<typeof isClear>[0], at: Vec): Vec | null {
  for (let far = 0; far < 1.5; far += 0.05) {
    for (let a = 0; a < 8; a++) {
      const place = { x: at.x + far * Math.cos((a * Math.PI) / 4), y: at.y + far * Math.sin((a * Math.PI) / 4) };
      if (isClear(boxes, place, place) && !boxes.some((b) => crosses(at, place, b))) return place;
    }
  }
  return null;
}
