import { beforeAll, expect, test } from 'vitest';
import { Btn, type Buttons } from '../../src/sim/buttons';
import type { Vec } from '../../src/sim/math';
import type { Room } from '../../src/sim/room';
import { initSim, SimWorld } from '../../src/sim/world';
import { block, chainInside, chainLength, depth, randomButtons, roomOf } from './helpers';
import { apart, BODKIN, hero, make, pos, run, runUntil, WREN } from './play';

const { Left, Right, Jump, Brace, Tug, Skill, Grab } = Btn;

beforeAll(initSim);

/** A pit from 0 to `width` between two floors, with these ghost platforms. The top of all is at 0. */
const pit = (width: number, ghosts: Room['ghosts'], spawns: Room['spawns']): Room =>
  roomOf([block(-10, 0, -10, 0), block(width, width + 10, -10, 0)], spawns, { ghosts, fallY: -8 });

test('ghosts are solid within 4 m of a glowing Wren, soft beyond, for both heroes', () => {
  // The near edge is what counts.
  for (const [distance, solid] of [[3.95, true], [4.05, false]] as const) {
    const ghosts = [block(0.1, 1.9, -0.3, 0), block(8, 9, -0.3, 0)];
    const room = pit(2, ghosts, [{ x: 0.1 - Math.sqrt(distance * distance - 0.25), y: 0.5 }, { x: -0.3, y: 0.5 }]);
    for (const glows of [true, false]) {
      const w = make(room);
      run(w, 2, glows ? Skill : 0);
      expect(hero(w, WREN).glowing).toBe(glows);
      expect(w.view().ghosts).toEqual([solid && glows, false]);
    }
    // Bodkin walks out onto it.
    const w = make(room);
    run(w, 14, Skill, Right);
    run(w, 60, Skill);
    if (solid) expect(hero(w, BODKIN)).toMatchObject({ grounded: true });
    expect(pos(w, BODKIN).y > 0.4).toBe(solid);
    expect(pos(w, BODKIN).x).toBeGreaterThan(0.2);
  }
  // And so does Wren, in her own light.
  const w = make(pit(2, [block(0.1, 1.9, -0.3, 0)], [{ x: -0.5, y: 0.5 }, { x: -1.5, y: 0.5 }]));
  runUntil(w, () => pos(w, WREN).x > 2.5, Skill | Right, Right);
  expect(hero(w, WREN)).toMatchObject({ grounded: true });
  expect(pos(w, BODKIN).y).toBeCloseTo(0.5, 1);
});

test("Bodkin's skill lights nothing", () => {
  const w = make(pit(2, [block(0.1, 1.9, -0.3, 0)], [{ x: -1.5, y: 0.5 }, { x: -0.5, y: 0.5 }]));
  run(w, 10, 0, Skill);
  expect(w.view().ghosts).toEqual([false]);
  expect(hero(w, BODKIN).glowing).toBe(false);
});

test('a platform goes soft at once when Wren goes out of range or lowers the lantern, also under the feet of a hero', () => {
  const ghosts = [block(0.1, 2.9, -0.3, 0)];
  const make2 = (wren: Vec): SimWorld => {
    const w = make(pit(3, ghosts, [wren, { x: 1, y: 0.5 }]));
    run(w, 30, Skill);
    expect(hero(w, BODKIN).grounded).toBe(true);
    return w;
  };
  const w = make2({ x: 1.5, y: 0.5 });
  run(w, 1);
  expect(w.view().ghosts).toEqual([false]);
  for (const h of w.view().heroes) {
    expect(h.grounded).toBe(false);
    expect(h.vel.y).toBeLessThan(0);
  }
  // Walking away: it lasts exactly as long as the light reaches it.
  const away = make2({ x: -3.5, y: 0.5 });
  for (let i = 0; i < 60; i++) {
    const at = pos(away, WREN);
    run(away, 1, Skill | Left);
    const reach = Math.hypot(0.1 - at.x, at.y);
    if (Math.abs(reach - 4) > 0.01) expect(away.view().ghosts[0], `${reach} m`).toBe(reach < 4);
    // From here on Bodkin falls, and drags her back.
    if (reach > 4.01) break;
  }
  expect(away.view().ghosts[0]).toBe(false);
});

test('a ghost never turns solid around a hero', () => {
  // Heroes who fall and jump through platforms, and a lantern that flickers.
  const ghosts = [block(-2, 0, 1, 1.3), block(0.5, 1, 0.3, 2.5), block(1.5, 4, 1.8, 3)];
  const boxes = [block(-4, 5, -1, 0), block(-5, -4, 0, 8), block(5, 6, 0, 8)];
  const room = roomOf(boxes, [{ x: -1, y: 0.5 }, { x: 2, y: 0.5 }], { ghosts });
  const seen = { solid: 0, inside: 0 };
  for (let seed = 1; seed <= 60; seed++) {
    const w = make(room);
    const buttons = randomButtons(seed, Left | Right | Jump | Brace | Grab);
    const lantern = randomButtons(900 + seed, Skill);
    let heights = [0, 0];
    for (let i = 0; i < 600; i++) {
      const [a, b] = buttons();
      w.step([a | lantern()[0] | (i % 90 === 0 ? Skill : 0), b]);
      const { ghosts: on, heroes } = w.view();
      const solids = ghosts.filter((_, g) => on[g]);
      seen.solid += solids.length;
      for (const [n, h] of heroes.entries()) {
        if (solids.length > 0) expect(depth(h.pos, solids), `seed ${seed}, step ${i}`).toBeLessThan(0.05);
        if (depth(h.pos, ghosts) > 0.05) seen.inside++;
        // Nobody is thrown by a platform either.
        expect(Math.abs(h.pos.y - heights[n]) < 0.5 || i === 0).toBe(true);
      }
      heights = heroes.map((h) => h.pos.y);
    }
  }
  expect(seen.solid).toBeGreaterThan(5000);
  expect(seen.inside).toBeGreaterThan(5000);
}, 30_000);

test('a hero in the way keeps a platform soft, and it turns solid as soon as they have left', () => {
  // Bodkin stands in the middle of it. Wren holds up the lantern all the time.
  const ghosts = [block(0, 2, 0.4, 0.8)];
  const w = make(roomOf([block(-5, 5, -1, 0)], [{ x: -1, y: 0.5 }, { x: 0.5, y: 0.5 }], { ghosts }));
  run(w, 60, Skill);
  expect(w.view().ghosts).toEqual([false]);
  runUntil(w, () => w.view().ghosts[0], Skill, Left);
  // He is just clear of its edge.
  expect(pos(w, BODKIN).x).toBeGreaterThan(-0.4);
  expect(depth(pos(w, BODKIN), ghosts)).toBeLessThan(0.02);
});

test('dropping the lantern with both on ghost platforms: both fall, and nobody is stuck when it is solid again', () => {
  const ghosts = [block(0.2, 2.8, -0.3, 0), block(0.2, 2.8, -2.3, -2)];
  for (let dark = 1; dark < 70; dark++) {
    const w = make(roomOf([block(-10, 0, -10, 0), block(3, 13, -10, 0), block(0, 3, -10, -4)], [{ x: 1, y: 0.5 }, { x: 2, y: 0.5 }], { ghosts }));
    run(w, 20, Skill);
    run(w, dark);
    for (const h of w.view().heroes) expect(h.pos.y).toBeLessThan(0.5);
    for (let i = 0; i < 90; i++) {
      run(w, 1, Skill);
      const solids = ghosts.filter((_, g) => w.view().ghosts[g]);
      for (const h of w.view().heroes) if (solids.length > 0) expect(depth(h.pos, solids)).toBeLessThan(0.05);
    }
    const { heroes } = w.view();
    expect(heroes.every((h) => h.grounded), `${dark} ticks of dark`).toBe(true);
    // Both can still walk and jump.
    run(w, 10, Skill | Right | Jump, Left | Jump);
    w.view().heroes.forEach((h, i) => expect(h.pos.y).toBeGreaterThan(heroes[i].pos.y + 0.5));
  }
}, 30_000);

test('glowing stops grab and tug', () => {
  const beside = roomOf([block(0, 1, 0, 12), block(-10, 1, -1, 0)], [{ x: -0.3, y: 3 }, { x: -3, y: 0.5 }]);
  const w = make(beside);
  run(w, 5, Grab);
  expect(hero(w, WREN).grabbing).toBe(true);
  run(w, 5, Grab | Skill);
  expect(hero(w, WREN)).toMatchObject({ grabbing: false, glowing: true });
  expect(hero(w, WREN).vel.y).toBeLessThan(-1);
  runUntil(w, () => hero(w, WREN).grounded, Skill);

  // No tug, neither now nor when she lowers it with the key still down.
  run(w, 60, Skill);
  const before = pos(w, BODKIN).x;
  run(w, 10, Skill | Tug);
  run(w, 10, Tug);
  expect(pos(w, BODKIN).x).toBeCloseTo(before, 3);
  run(w, 1);
  run(w, 10, Tug);
  expect(pos(w, BODKIN).x).toBeGreaterThan(before + 0.3);

  // And no climbing.
  const hanging = make(roomOf([block(-10, 0, -10, 0)], [{ x: 0.27, y: 0.5 }, { x: -1, y: 0.5 }]));
  run(hanging, 60, 0, Brace);
  const low = pos(hanging, WREN).y;
  run(hanging, 30, Skill | Tug, Brace);
  expect(pos(hanging, WREN).y).toBeCloseTo(low, 1);
  run(hanging, 30, Tug, Brace);
  expect(pos(hanging, WREN).y).toBeGreaterThan(low + 0.7);
});

test('the lantern works in the air and while hanging, and she runs, jumps and swings as without it', () => {
  const ghosts = [block(1, 3, -4, -3.7)];
  const room = roomOf([block(-10, 0, -0.4, 0)], [{ x: 0.27, y: 0.5 }, { x: -1, y: 0.5 }], { ghosts });
  const plain = make(room);
  const lit = make(room);
  for (const [buttons, ticks] of [[0, 60], [Left, 30], [Right, 30]] as const) {
    run(plain, ticks, buttons, Brace);
    run(lit, ticks, buttons | Skill, Brace);
    expect(pos(lit, WREN)).toEqual(pos(plain, WREN));
    expect(hero(lit, WREN)).toMatchObject({ grounded: false, glowing: true });
  }
  expect(lit.view().ghosts).toEqual([true]);
});

/**
 * Both stand on ledges to the left and right of a tall ghost platform, and the chain runs through where it is. So it does
 * in the drawing of a chain that hangs over a gap.
 */
test('a ghost stays soft while the chain hangs through it', () => {
  const ghosts = [block(-0.5, 0.5, -3, -1)];
  // Wren hangs from Bodkin's ledge, below the platform, with her lantern up.
  const room = roomOf([block(-4, -0.9, 0, 0.4), block(-4, 4, -9, -8)], [{ x: -0.6, y: 0.9 }, { x: -1.4, y: 0.9 }], { ghosts });
  const w = make(room);
  runUntil(w, () => !hero(w, WREN).grounded && w.view().taut, Right, Brace);
  let through = 0;
  let clear = 0;
  for (let i = 0; i < 600; i++) {
    // She swings to and fro.
    // Now and then the light goes out, and has to find it clear again.
    run(w, 1, (i % 90 < 60 ? Skill : 0) | (hero(w, WREN).vel.x > 0 ? Right : Left), Brace);
    const solid = w.view().ghosts[0];
    if (!solid && chainInside(w, ghosts) > 0.1) through++;
    if (solid) clear++;
    if (solid) expect(chainInside(w, ghosts), `step ${i}`).toBe(0);
    expect(chainLength(w)).toBeLessThan(5.1);
  }
  expect(through).toBeGreaterThan(20);
  expect(clear).toBeGreaterThan(20);
});

test('the chain bends round a solid platform, and falls free in the step in which it goes soft', () => {
  const ghosts = [block(-0.3, 0.3, 3, 3.3)];
  const room = roomOf([block(-6, 6, -1, 0)], [{ x: -0.2, y: 3.8 }, { x: 0.2, y: 3.8 }], { ghosts });
  const w = make(room);
  run(w, 10, Skill);
  run(w, 15, Skill | Left, Right);
  run(w, 60, Skill);
  expect(w.view().ghosts).toEqual([true]);
  expect(w.view().bends.length).toBeGreaterThanOrEqual(2);
  expect(hero(w, WREN).grounded).toBe(false);
  const bent = chainLength(w);
  run(w, 1);
  expect(w.view()).toMatchObject({ ghosts: [false], bends: [], taut: false });
  expect(chainLength(w)).toBeLessThan(bent - 1);
  // The light alone does not bring it back into the chain: only once that is out of the way.
  run(w, 60, Skill);
  expect(w.view().bends).toEqual([]);
});

test('a ghost platform is no place to come back to', () => {
  // Both stand on it for a while, then the light goes out over the pit.
  const room = pit(4, [block(0.1, 3.9, -0.3, 0)], [{ x: -1.5, y: 0.5 }, { x: -0.5, y: 0.5 }]);
  const w = make(room);
  run(w, 30, Skill);
  runUntil(w, () => pos(w, WREN).x > 1.5, Skill | Right, Right);
  run(w, 60, Skill);
  expect(w.view().heroes.every((h) => h.grounded && h.pos.x > 1)).toBe(true);
  runUntil(w, () => pos(w, WREN).y < -7);
  runUntil(w, () => pos(w, WREN).y > 0);
  run(w, 60);
  for (const h of w.view().heroes) {
    expect(h.grounded).toBe(true);
    expect(h.pos.x).toBeLessThan(0.25);
  }
});

test('a hero lifted onto a ghost platform that goes soft, or up into one that turns solid, is not stuck', () => {
  for (let when = 0; when < 80; when += 3) {
    const ghosts = [block(-3, 0, 0.5, 0.9), block(-0.2, 1.2, 1.2, 1.5)];
    // Bodkin braces on the ghost platform and Wren climbs up to him, so the light can only go when she stops climbing.
    const room = roomOf([block(-6, -3, 0.5, 0.9), block(-8, 8, -9, -8)], [{ x: 0.4, y: 1.4 }, { x: -3.6, y: 1.4 }], { ghosts, fallY: -20 });
    const w = make(room);
    run(w, 40, Skill, Brace);
    for (let i = 0; i < 300; i++) {
      const climbs = i > when && i % 40 < 30;
      run(w, 1, climbs ? Tug : Skill, Brace);
      const solids = [...room.boxes, ...ghosts.filter((_, g) => w.view().ghosts[g])];
      expect(depth(pos(w, WREN), solids)).toBeLessThan(0.05);
      expect(chainLength(w)).toBeLessThan(5.1);
    }
    const from = pos(w, WREN);
    run(w, 60, Left);
    expect(apart(pos(w, WREN), from), `${when}`).toBeGreaterThan(0.3);
  }
});
