import { beforeAll, expect, test } from 'vitest';
import { Btn, type Buttons } from '../../src/sim/buttons';
import type { Vec } from '../../src/sim/math';
import type { Room } from '../../src/sim/room';
import { CATCH_BRAKE } from '../../src/sim/tuning';
import { initSim, SimWorld } from '../../src/sim/world';
import { ALL, block, chainLength, depth, randomButtons, roomOf } from './helpers';
import { apart, BODKIN, copyOf, hero, make, pos, run, runUntil, WREN } from './play';

const { Left, Right, Jump, Brace, Tug, Skill, Grab } = Btn;

beforeAll(initSim);

/** 3 seconds. */
const HOLD = 180;

/**
 * A high wall whose left face is at x = 0, a floor at 0, and a shelf for Bodkin beside the wall. Wren starts in the air
 * at `wren`, with chain enough to fall to the floor.
 */
const wall = (wren: Vec): Room =>
  roomOf([block(0, 1, 0, 12), block(-10, 1, -1, 0), block(-4, -2, 2.6, 3)], [wren, { x: -3, y: 3.5 }]);

/** Wren hangs on the wall at a height of 6 m, having just caught it. */
function onWall(gap = 0.05): { w: SimWorld; room: Room } {
  const room = wall({ x: -0.25 - gap, y: 6 });
  const w = make(room);
  runUntil(w, () => hero(w, WREN).grabbing, Grab);
  return { w, room };
}

test('grab holds 3.0 s, slips, and refills only on the ground', () => {
  const { w, room } = onWall();
  expect(w.view().tick).toBeLessThan(3);
  run(w, 10, Grab);
  const held = pos(w, WREN);
  let { grip } = hero(w, WREN);
  expect(grip).toBeGreaterThan(0.9);
  for (let i = 12; i < HOLD; i++) {
    run(w, 1, Grab);
    expect(apart(pos(w, WREN), held)).toBeLessThan(0.001);
    expect(hero(w, WREN).grip).toBeLessThan(grip);
    ({ grip } = hero(w, WREN));
  }
  // It was to be seen that it runs out.
  expect(grip).toBeGreaterThan(0);
  expect(grip).toBeLessThan(0.02);

  // Slips: a slide down the wall, and no fall.
  run(w, 5, Grab);
  expect(pos(w, WREN).y).toBeLessThan(held.y);
  for (let i = 0; i < 60; i++) {
    run(w, 1, Grab);
    expect(hero(w, WREN)).toMatchObject({ grabbing: true, grip: 0 });
    expect(hero(w, WREN).vel.y).toBeLessThan(-0.5);
    expect(hero(w, WREN).vel.y).toBeGreaterThan(-2);
  }

  // Letting go and grabbing again does not help before the ground does.
  run(w, 3);
  run(w, 10, Grab);
  expect(hero(w, WREN)).toMatchObject({ grabbing: false, grip: 0 });
  expect(hero(w, WREN).vel.y).toBeLessThan(-4);
  runUntil(w, () => hero(w, WREN).grounded);
  run(w, 1);
  expect(hero(w, WREN).grip).toBe(1);
  expect(depth(pos(w, WREN), room.boxes)).toBeLessThan(0.02);
  run(w, 8, Right | Jump);
  run(w, 8, Right | Grab);
  const again = pos(w, WREN);
  expect(again.y).toBeGreaterThan(1);
  run(w, HOLD - 20, Right | Grab);
  expect(apart(pos(w, WREN), again)).toBeLessThan(0.05);
});

test('grip that was used stays used in the air, and what is left of it can still be used', () => {
  const { w } = onWall();
  run(w, 90, Grab);
  const { grip } = hero(w, WREN);
  expect(grip).toBeCloseTo(0.5, 1);
  run(w, 10);
  expect(hero(w, WREN)).toMatchObject({ grabbing: false, grip });
  run(w, 5, Grab);
  expect(hero(w, WREN).grabbing).toBe(true);
  const held = pos(w, WREN).y;
  run(w, 75, Grab);
  expect(pos(w, WREN).y).toBeCloseTo(held, 3);
  run(w, 40, Grab);
  expect(pos(w, WREN).y).toBeLessThan(held - 0.2);
});

test('a grabbing hero holds a hanging partner until the grip ends', () => {
  for (const [holder, hanger] of [[WREN, BODKIN], [BODKIN, WREN]] as const) {
    const [high, low] = [{ x: -0.3, y: 11 }, { x: -0.8, y: 10.8 }];
    const room = roomOf([block(0, 1, 0, 12), block(-10, 1, -1, 0)], holder === WREN ? [high, low] : [low, high]);
    const w = make(room);
    const hold = (ticks: number): void => run(w, ticks, holder === WREN ? Grab : 0, holder === BODKIN ? Grab : 0);
    hold(2);
    expect(hero(w, holder).grabbing).toBe(true);
    hold(8);
    const held = pos(w, holder);
    // The partner falls into the chain, and that takes nothing off the 3 s.
    for (let i = 10; i < HOLD; i++) {
      hold(1);
      expect(apart(pos(w, holder), held)).toBeLessThan(0.001);
      expect(chainLength(w)).toBeLessThan(5.1);
    }
    expect(w.view().taut).toBe(true);
    expect(pos(w, hanger).y).toBeLessThan(held.y - 4.5);
    // Then both slide down, and faster than one alone, but it does not begin with a jerk.
    hold(8);
    const early = held.y - pos(w, holder).y;
    expect(early).toBeGreaterThan(0.02);
    expect(early).toBeLessThan(0.4);
    hold(50);
    expect(held.y - pos(w, holder).y).toBeGreaterThan(0.8);
    expect(chainLength(w)).toBeLessThan(5.1);
  }
});

test('grab pressed early while flying towards a wall catches it, at any speed and height', () => {
  for (const speed of [1, 3, 5, 9, 15]) {
    for (const early of [1, 4, 12, 25]) {
      for (const up of [-10, 0, 6]) {
        const name = `${speed} m/s, ${early} ticks early, ${up} m/s up`;
        // So far from the wall that it is within reach after `early` ticks.
        const w = make(wall({ x: -0.55 - (speed * early) / 60, y: 7 }));
        w['body'](0).setLinvel({ x: speed, y: up }, true);
        w['state'].heroes[0].flung = true;
        // In the first step in which the hands can reach it. In the air a fast hero slows down a little on the way.
        runUntil(w, () => pos(w, WREN).x >= -0.55, Grab);
        run(w, 1, Grab);
        expect(hero(w, WREN).grabbing, name).toBe(true);
        const { y } = pos(w, WREN);
        const fall = Math.min(0, hero(w, WREN).vel.y);
        run(w, 20, Grab);
        // Slid down to a stop, the further the faster the fall was, and never up. At rest, right at the wall.
        expect(pos(w, WREN).y, name).toBeLessThanOrEqual(y + 0.001);
        const far = (fall * fall) / (2 * CATCH_BRAKE);
        expect(y - pos(w, WREN).y, name).toBeLessThan(far + 0.03);
        if (!hero(w, WREN).grounded) expect(y - pos(w, WREN).y, name).toBeGreaterThan(far - 0.12);
        expect(hero(w, WREN).vel.y, name).toBeCloseTo(0, 3);
        expect(pos(w, WREN).x, name).toBeCloseTo(-0.25, 1);
        expect(hero(w, WREN).vel.x, name).toBeCloseTo(0, 3);
      }
    }
  }
});

test('a hero holds on to a thin ledge as well, by its edge, but not to what is out of reach', () => {
  const ledge = block(0, 2, 4, 4.3);
  const at = (x: number, y: number): boolean => {
    const w = make(roomOf([ledge, block(-5, -3, 3, 4)], [{ x, y }, { x: -3.5, y: 4.5 }]));
    run(w, 1, Grab);
    return hero(w, WREN).grabbing;
  };
  // Beside it and with the hands just below it.
  for (const y of [3.6, 3.9, 4.2]) expect(at(-0.35, y), `middle at ${y}`).toBe(true);
  expect(at(-0.35, 3.2)).toBe(false);
  expect(at(-0.35, 5)).toBe(false);
  expect(at(-0.9, 4)).toBe(false);
  // There is nothing to hold on to underneath.
  expect(at(1, 3.4)).toBe(false);
});

test('on the ground, a hero who holds on to a wall is not dragged off by a falling partner', () => {
  const room = roomOf([block(0, 4, -10, 0), block(3, 4, 0, 5)], [{ x: 2.6, y: 0.5 }, { x: 0.1, y: 0.5 }]);
  const dragged = (buttons: Buttons): number => {
    const w = make(room);
    run(w, 30, buttons, 0);
    run(w, 100, buttons, Left);
    expect(pos(w, BODKIN).y).toBeLessThan(-0.5);
    return 2.75 - pos(w, WREN).x;
  };
  expect(dragged(0)).toBeGreaterThan(0.5);
  expect(dragged(Grab)).toBeLessThan(0.01);
});

test('grip ends on the ground too, and whoever let go there can walk away', () => {
  const w = make(wall({ x: -0.3, y: 0.5 }));
  run(w, HOLD - 10, Grab);
  expect(hero(w, WREN).grabbing).toBe(true);
  run(w, 20, Grab);
  expect(hero(w, WREN).grabbing).toBe(false);
  // Holding the key does not fill it up again while the wall is there.
  run(w, 60, Grab);
  expect(hero(w, WREN)).toMatchObject({ grabbing: false, grip: 0 });
  run(w, 30, Grab | Left);
  expect(pos(w, WREN).x).toBeLessThan(-1);
  expect(hero(w, WREN).grip).toBe(1);
});

test('neither Heavy nor braced heroes grab, and going Heavy lets go', () => {
  const room = roomOf([block(0, 1, 0, 12), block(-10, 1, -1, 0)], [{ x: -3, y: 0.5 }, { x: -0.3, y: 3 }]);
  const w = make(room);
  run(w, 5, 0, Grab | Skill);
  expect(hero(w, BODKIN)).toMatchObject({ grabbing: false, heavy: true });
  run(w, 5, 0, Grab);
  expect(hero(w, BODKIN).grabbing).toBe(true);
  run(w, 5, 0, Grab | Skill);
  expect(hero(w, BODKIN)).toMatchObject({ grabbing: false, heavy: true });
  expect(hero(w, BODKIN).vel.y).toBeLessThan(-1);
  runUntil(w, () => hero(w, BODKIN).grounded);
  run(w, 5, 0, Grab | Brace);
  expect(hero(w, BODKIN)).toMatchObject({ grabbing: false, bracing: true });
});

test('jumping lets go and hops off: away from the wall, or up along it', () => {
  const { w, room } = onWall();
  run(w, 10, Grab);
  const from = pos(w, WREN);
  const up = copyOf(w, room);
  run(w, 10, Grab | Jump);
  expect(hero(w, WREN).grabbing).toBe(false);
  expect(pos(w, WREN).x).toBeLessThan(from.x - 0.4);
  expect(pos(w, WREN).y).toBeGreaterThan(from.y + 0.3);
  run(up, 10, Grab | Jump | Right);
  expect(pos(up, WREN).x).toBeCloseTo(from.x, 1);
  expect(pos(up, WREN).y).toBeGreaterThan(from.y + 0.3);
  // It has cost some grip. Down where she was, the hands get hold again.
  const { grip } = hero(up, WREN);
  runUntil(up, () => hero(up, WREN).grabbing, Grab | Right);
  expect(grip).toBeLessThan(0.8);
  expect(pos(up, WREN).y).toBeLessThanOrEqual(from.y);
  expect(pos(up, WREN).y).toBeGreaterThan(from.y - 0.3);
});

/** The highest that Wren's feet get, by grabbing and hopping as `play` says. Bodkin stands idle. */
function highest(room: Room, ticks: number, play: (w: SimWorld, tick: number) => Buttons): { top: number; hops: number } {
  const w = new SimWorld([room]);
  let top = 0;
  let hops = 0;
  for (let i = 0; i < ticks; i++) {
    const { grabbing } = hero(w, WREN);
    run(w, 1, play(w, i));
    const { pos: at, vel, grabbing: still } = hero(w, WREN);
    if (grabbing && !still && vel.y > 3) hops++;
    top = Math.max(top, at.y - 0.5);
  }
  w.dispose();
  return { top, hops };
}

/** The floor of a shaft that wide, open at the top, or with one wall only. */
const shaft = (width: number): Room =>
  roomOf(
    [block(-width - 12, 12, -1, 0), block(0, 1, 0, 10), ...(width > 0 ? [block(-width - 1, -width, 0, 10)] : [])],
    [{ x: -0.3, y: 0.5 }, { x: -0.5, y: 0.5 }],
  );

test('nobody gains height by grabbing and hopping along one wall or between two', () => {
  // A jump takes the feet to 1.5 m, and one hop from there about 0.6 m further. More hops add nothing.
  let hops = 0;
  let best = 0;
  for (const width of [0, 0.6, 1.3, 3]) {
    const room = shaft(width);
    const note = (run: { top: number; hops: number }, name: string): void => {
      expect(run.top, `${name}, ${width} m wide`).toBeLessThan(2.3);
      hops += run.hops;
      best = Math.max(best, run.top);
    };
    // Grabs again and hops again as soon as it can, up along the wall or over to the other one.
    for (const wait of [1, 5, 15]) {
      for (const across of [false, true]) {
        for (const late of [10, 16, 20]) {
          let held = 0;
          let way: Buttons = Right;
          const play = (w: SimWorld, i: number): Buttons => {
            if (i % 400 < 20) return way;
            if (i % 400 < 20 + late) return way | Jump;
            const { grabbing, pos: at } = hero(w, WREN);
            held = grabbing ? held + 1 : 0;
            if (held < wait) return way | Grab;
            const side = width > 0 && at.x < -width / 2 ? Left : Right;
            way = across ? (side === Left ? Right : Left) : side;
            return way | Grab | Jump;
          };
          note(highest(room, 800, play), `every ${wait} ticks, ${across ? 'across' : 'along'}`);
        }
      }
    }
    for (let seed = 1; seed <= 15; seed++) {
      const buttons = randomButtons(seed, Left | Right | Jump | Grab);
      note(highest(room, 1200, () => buttons()[0] | (seed % 2 ? Grab : 0)), `seed ${seed}`);
    }
  }
  expect(hops).toBeGreaterThan(500);
  expect(best).toBeGreaterThan(1.9);
}, 30_000);

/** The highest that Wren's feet get when both press what `play` says, and whether she ever stood higher than the floor. */
function together(room: Room, ticks: number, play: (w: SimWorld) => [Buttons, Buttons]): { top: number; holds: number; stood: boolean } {
  const w = new SimWorld([room]);
  let [top, holds, stood] = [0, 0, false];
  for (let i = 0; i < ticks; i++) {
    const held = hero(w, WREN).grabbing;
    w.step(play(w));
    const { pos: at, grabbing, grounded } = hero(w, WREN);
    if (grabbing && !held) holds++;
    if (grounded && at.y > 1) stood = true;
    top = Math.max(top, at.y - 0.5);
  }
  w.dispose();
  return { top, holds, stood };
}

/**
 * Wren jumps at the wall on the right and holds on. Bodkin walks away until the chain is taut and stands `firm`. She hops,
 * he steps back in for `slack` steps, and she grabs again `up` steps later: over and over.
 */
function pairPlay(firm: Buttons, jump: number, up: number, slack: number, stay: number): (w: SimWorld) => [Buttons, Buttons] {
  let phase: 'start' | 'jump' | 'hold' | 'hop' = 'start';
  let t = 0;
  return (w) => {
    const { heroes, taut } = w.view();
    const [wren, bodkin] = heroes;
    const isFirm = bodkin.bracing || bodkin.heavy || bodkin.grabbing;
    const next = (to: typeof phase): void => void ([phase, t] = [to, 0]);
    t++;
    if (phase === 'start' && t > 15) next('jump');
    if (phase === 'jump' && t > jump && wren.grabbing) next('hold');
    if (phase === 'hop' && t > up && wren.grabbing) next('hold');
    if (phase === 'hold' && taut && isFirm) next('hop');
    const away = taut ? firm : Left | (firm & Grab);
    if (phase === 'start') return [0, Left];
    if (phase === 'jump') return [Right | (t < jump ? Jump : Grab), taut ? 0 : Left];
    if (phase === 'hold') return [Right | Grab, away];
    return [Right | (t === 0 ? Grab | Jump : t < up ? 0 : Grab), t < stay ? firm : t < stay + slack ? Right : 0];
  };
}

/** A wall on the right with its face at x = 0 and that high; and one on the left, if Bodkin is to hold on there. */
const climbed = (height: number, width = 0): Room =>
  roomOf(
    [block(-20, 5, -1, 0), block(0, 4, 0, height), ...(width > 0 ? [block(-width - 1, -width, 0, 10)] : [])],
    [{ x: -0.3, y: 0.5 }, { x: -4, y: 0.5 }],
  );

const partners: [string, Buttons, number][] = [
  ['braces', Brace, 0],
  ['is Heavy', Skill, 0],
  ['holds on to the opposite wall', Grab | Left, 5.35],
];

test.each(partners)('nobody climbs a bare wall by hopping while the partner below %s', (_, firm, width) => {
  let holds = 0;
  for (const height of [20, 2.4]) {
    const room = climbed(height, width);
    for (const jump of [16, 19]) {
      for (const up of [9, 13]) {
        for (const slack of [4, 6, 8, 10]) {
          for (const stay of [1, 3]) {
            const run = together(room, 270, pairPlay(firm, jump, up, slack, stay));
            const name = `wall of ${height} m, ${jump}, ${up}, ${slack}, ${stay}`;
            expect(run.top, name).toBeLessThan(2.3);
            expect(run.stood, name).toBe(false);
            holds += run.holds;
          }
        }
      }
    }
  }
  // They did hop and catch the wall again, and not only once each.
  expect(holds).toBeGreaterThan(2 * 64);
}, 30_000);

test('nobody climbs a bare wall when both press anything', () => {
  let holds = 0;
  for (const width of [0, 1.3, 3, 5.35]) {
    const room = climbed(20, width);
    for (let seed = 1; seed <= 30; seed++) {
      const buttons = randomButtons(seed, ALL & ~Btn.Reset);
      const eager = seed % 4;
      // Every other pair keeps to the wall and grabs whenever it can.
      const run = together(room, 900, () => {
        const [wren, bodkin] = buttons();
        return [eager > 1 ? (wren | Right) & ~(Left | Skill) : wren, eager % 2 ? bodkin & ~Jump : bodkin];
      });
      expect(run.top, `${width} m wide, seed ${seed}`).toBeLessThan(2.4);
      holds += run.holds;
    }
  }
  expect(holds).toBeGreaterThan(500);
}, 30_000);

test('who climbs the chain can hold on higher than before', () => {
  // Bodkin stands on top of the wall, and Wren hangs down along it.
  const w = make(roomOf([block(0, 4, -1, 6), block(-10, 0, -9, -8)], [{ x: -0.3, y: 6 }, { x: 0.6, y: 6.5 }]));
  run(w, 90, Left, Brace);
  run(w, 60, Right, Brace);
  run(w, 5, Grab, Brace);
  const low = pos(w, WREN).y;
  expect(hero(w, WREN).grabbing).toBe(true);
  expect(low).toBeLessThan(2.5);
  run(w, 130, Tug, Brace);
  run(w, 5, Grab, Brace);
  expect(hero(w, WREN).grabbing).toBe(true);
  expect(pos(w, WREN).y).toBeGreaterThan(low + 3);
});

test('a ledge that no jump reaches can be got onto by grabbing its edge and hopping', () => {
  const room = roomOf([block(-10, 0, -1, 0), block(0, 5, -1, 1.9)], [{ x: -0.4, y: 0.5 }, { x: -1.5, y: 0.5 }]);
  const plain = make(room);
  for (let i = 0; i < 400; i++) run(plain, 1, Right | (i % 50 < 40 ? Jump : 0));
  expect(pos(plain, WREN).x).toBeLessThan(0);
  const w = make(room);
  run(w, 10);
  run(w, 15, Right | Jump);
  run(w, 10, Right | Grab);
  expect(hero(w, WREN).grabbing).toBe(true);
  run(w, 30, Right | Jump);
  runUntil(w, () => hero(w, WREN).grounded, Right);
  expect(pos(w, WREN).y).toBeCloseTo(2.4, 1);
});

test('a hanging hero can climb to a partner who holds on to a wall; a tug does not tear that one off', () => {
  const room = roomOf([block(0, 1, 0, 12), block(-10, 1, -1, 0)], [{ x: -0.3, y: 10 }, { x: -0.6, y: 9 }]);
  const w = make(room);
  run(w, 90, Grab);
  const held = pos(w, WREN);
  const low = pos(w, BODKIN).y;
  expect(low).toBeLessThan(held.y - 4.5);
  run(w, 60, Grab, Tug);
  expect(pos(w, BODKIN).y).toBeGreaterThan(low + 1.4);
  expect(apart(pos(w, WREN), held)).toBeLessThan(0.001);
  // Not once the hands slip.
  run(w, 40, Grab, Tug);
  const last = pos(w, BODKIN).y;
  run(w, 40, Grab, Tug);
  expect(pos(w, BODKIN).y).toBeLessThan(last);

  const below = make(roomOf([block(0, 1, 0, 12), block(-10, 1, -1, 0)], [{ x: -0.3, y: 3 }, { x: -3, y: 0.5 }]));
  run(below, 20, Grab);
  const before = pos(below, WREN);
  run(below, 20, Grab, Tug);
  expect(pos(below, WREN)).toEqual(before);
});

test('two heroes who both hold on with a taut chain between them stay where they are', () => {
  for (const gap of [0.02, 0.15, 0.28]) {
    // The chain is almost tight, and each could still come `gap` nearer to the own wall.
    const reach = 2.49;
    const face = reach + 0.25 + gap;
    const room = roomOf([block(face, face + 1, -10, 10), block(-face - 1, -face, -10, 10)], [{ x: -reach, y: 5 }, { x: reach, y: 5 }]);
    const w = make(room);
    run(w, 10, Grab, Grab);
    expect(w.view().heroes.every((h) => h.grabbing), `${gap}`).toBe(true);
    const [a, b] = [pos(w, WREN), pos(w, BODKIN)];
    for (let i = 0; i < 150; i++) {
      run(w, 1, Grab, Grab);
      expect(chainLength(w)).toBeLessThan(5.05);
      expect(apart(pos(w, WREN), a)).toBeLessThan(0.05);
      expect(apart(pos(w, BODKIN), b)).toBeLessThan(0.05);
    }
  }
});

test('one key to hold on: it holds fast with a foot on a ledge, and whoever lets go then walks on', () => {
  const room = roomOf([block(-10, 0, -1, 0), block(0, 5, -1, 1.9)], [{ x: -0.4, y: 0.5 }, { x: -1.5, y: 0.5 }]);
  const w = make(room);
  run(w, 10);
  run(w, 15, Right | Jump);
  run(w, 10, Right | Brace | Grab);
  expect(hero(w, WREN).grabbing).toBe(true);
  run(w, 4, Right | Jump);
  runUntil(w, () => hero(w, WREN).bracing, Right | Brace | Grab);
  runUntil(w, () => pos(w, WREN).x > 0.3, Right);
  expect(pos(w, WREN).y).toBeCloseTo(2.4, 1);
});

test('one key to hold on: whoever steers off an edge with it stops there, and does not grab', () => {
  const w = make(roomOf([block(-6, 0, -1, 0)], [{ x: -0.6, y: 0.5 }, { x: -2, y: 0.5 }]));
  run(w, 20);
  runUntil(w, () => pos(w, WREN).x > 0.05, Right);
  run(w, 60, Right | Brace | Grab);
  expect(hero(w, WREN).bracing).toBe(true);
  expect(pos(w, WREN).y).toBeGreaterThan(0.3);
});
