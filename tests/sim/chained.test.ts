import { afterEach, beforeAll, describe, expect, test } from 'vitest';
import { Btn, type Buttons } from '../../src/sim/buttons';
import type { Vec } from '../../src/sim/math';
import { greyRoom } from '../../src/sim/levels/grey';
import { flatRoom, type Box, type Room } from '../../src/sim/room';
import { CLIMB_SPEED, EXIT_TICKS, PULL_TICKS } from '../../src/sim/tuning';
import { initSim, SimWorld, type HeroView } from '../../src/sim/world';
import { block, chainLength, depth, randomButtons, roomOf } from './helpers';
import { solutions } from './solutions';

const { Left, Right, Jump, Brace, Tug, Skill, Reset } = Btn;
const WREN = 0;
const BODKIN = 1;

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

const roomWith = (boxes: Box[], wren: Vec, bodkin: Vec): Room => roomOf(boxes, [wren, bodkin]);

function run(w: SimWorld, ticks: number, wren: Buttons = 0, bodkin: Buttons = 0): void {
  for (let i = 0; i < ticks; i++) w.step([wren, bodkin]);
}

/** Steps until `done`, which must happen within 600 steps. */
function runUntil(w: SimWorld, done: () => boolean, buttons: () => [Buttons, Buttons]): void {
  for (let i = 0; i < 600 && !done(); i++) w.step(buttons());
  expect(done()).toBe(true);
}

const pos = (w: SimWorld, i: 0 | 1): Vec => w.view().heroes[i].pos;
const hero = (w: SimWorld, i: 0 | 1): HeroView => w.view().heroes[i];
const apart = (a: Vec, b: Vec): number => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * A ledge with its edge at x = 0 and its top at y = 0. Bodkin stands on it, `inward` metres from the edge, and Wren
 * starts just beside the edge, so that she falls and ends up hanging. `side` 1 puts her on the right of the ledge. A deep
 * ledge has a wall for her to rest against; under a thin one she can swing.
 */
function overEdge(side: 1 | -1, inward: number, thickness = 10): Room {
  const ledge = side === 1 ? block(-10, 0, -thickness, 0) : block(0, 10, -thickness, 0);
  return roomWith([ledge], { x: side * 0.27, y: 0.5 }, { x: -side * inward, y: 0.5 });
}

/** Both step off a post, one on each side, and come to rest against it with the chain over the top. */
function overBeam(): SimWorld {
  const w = make(roomWith([block(-0.3, 0.3, -9, 0)], { x: -0.2, y: 0.5 }, { x: 0.2, y: 0.5 }));
  run(w, 10, Left, Right);
  run(w, 170);
  expect(w.view().bends.length).toBe(2);
  expect(w.view().taut).toBe(true);
  return w;
}

/** Places in the grey room to start random runs from, so that they meet every part of it. */
const startingPoints: Vec[] = [
  { x: -10, y: 0.5 },
  { x: -6.5, y: 1.8 },
  { x: -3.5, y: 3.1 },
  { x: -0.5, y: 4.5 },
  { x: 3, y: 0.5 },
  { x: 5.5, y: 1.8 },
  { x: 6.3, y: 3.1 },
  { x: 7.4, y: 0.5 },
  { x: 8, y: 4.4 },
  { x: 10, y: 2.3 },
];
const startingAt = ({ x, y }: Vec): Room => ({ ...greyRoom, spawns: [{ x: x - 0.1, y }, { x: x + 0.1, y }] });

describe('200 random runs of 600 steps', () => {
  let longest = 0;
  let deepest = -Infinity;
  let allFinite = true;
  const seen = { taut: 0, climbedOrTugged: 0, fell: 0 };

  beforeAll(() => {
    for (let seed = 1; seed <= 200; seed++) {
      const w = new SimWorld([startingAt(startingPoints[seed % startingPoints.length])]);
      const buttons = randomButtons(seed);
      let before = w.view().heroes;
      for (let i = 0; i < 600; i++) {
        const pressed = buttons();
        w.step(pressed);
        const { heroes, taut } = w.view();
        longest = Math.max(longest, chainLength(w));
        for (const [n, h] of heroes.entries()) {
          allFinite &&= [h.pos.x, h.pos.y, h.vel.x, h.vel.y].every(Number.isFinite);
          deepest = Math.max(deepest, depth(h.pos, greyRoom.boxes));
          if (pressed[n] & Tug && taut && !h.grounded) seen.climbedOrTugged++;
          if (h.pos.y - before[n].pos.y > 3) seen.fell++;
        }
        if (taut) seen.taut++;
        before = heroes;
      }
      w.dispose();
    }
  }, 60_000);

  test('chain never exceeds 5.10 m', () => {
    expect(longest).toBeLessThanOrEqual(5.1);
    // The runs must really have pulled on it.
    expect(longest).toBeGreaterThan(4.99);
    expect(seen.taut).toBeGreaterThan(5000);
    expect(seen.climbedOrTugged).toBeGreaterThan(100);
    expect(seen.fell).toBeGreaterThan(10);
  });

  test('no position is ever NaN or inside a box', () => {
    expect(allFinite).toBe(true);
    expect(deepest).toBeLessThan(0.05);
  });
});

describe('holding and hanging', () => {
  test('braced hero holds a hanging partner still', () => {
    const w = make(overEdge(1, 0.5));
    run(w, 120, 0, Brace);
    const [wren, bodkin] = [pos(w, WREN), pos(w, BODKIN)];
    for (let i = 0; i < 300; i++) {
      run(w, 1, 0, Brace);
      expect(apart(pos(w, WREN), wren)).toBeLessThan(0.02);
      expect(apart(pos(w, BODKIN), bodkin)).toBeLessThan(0.02);
    }
    expect(w.view().heroes[BODKIN].bracing).toBe(true);
    expect(w.view().taut).toBe(true);
  });

  test('unbraced hero is dragged by a falling partner', () => {
    const w = make(overEdge(1, 1.5));
    run(w, 90);
    expect(pos(w, BODKIN).x).toBeGreaterThan(-1);
  });

  test('Heavy Bodkin holds a hanging partner without bracing', () => {
    const w = make(overEdge(1, 1.5));
    run(w, 120, 0, Skill);
    const start = pos(w, BODKIN).x;
    run(w, 300, 0, Skill);
    expect(w.view().heroes[BODKIN]).toMatchObject({ heavy: true, bracing: false });
    expect(Math.abs(pos(w, BODKIN).x - start)).toBeLessThan(0.05);
  });

  test("Wren's Skill lights her lantern and changes nothing about how she moves", () => {
    const plain = make(flatRoom);
    const skilled = make(flatRoom);
    run(plain, 60, Right);
    run(skilled, 60, Right | Skill);
    expect(skilled.view().heroes[WREN].glowing).toBe(true);
    const { heroes, ...rest } = plain.view();
    expect(skilled.view()).toEqual({ ...rest, heroes: [{ ...heroes[WREN], glowing: true }, heroes[BODKIN]] });
  });

  test('bracing stops a running hero at once and prevents jumping', () => {
    const w = make(flatRoom);
    run(w, 60, Right);
    run(w, 1, Right | Brace);
    expect(w.view().heroes[WREN].vel.x).toBe(0);
    const start = pos(w, WREN);
    run(w, 30, Right | Brace | Jump);
    expect(apart(pos(w, WREN), start)).toBeLessThan(0.01);
  });

  test('a hero braced on the very edge of a ledge does not slip off', () => {
    // Her centre is past the edge: only the round of her feet touches it.
    const w = make(roomWith([block(-5, 0, -1, 0)], { x: 0.12, y: 0.48 }, { x: -2, y: 0.5 }));
    run(w, 10, Brace);
    const start = pos(w, WREN);
    expect(start.x).toBeGreaterThan(0.1);
    expect(w.view().heroes[WREN].bracing).toBe(true);
    run(w, 120, Brace);
    expect(apart(pos(w, WREN), start)).toBeLessThan(0.01);
  });

  test('a hero braces once the feet touch, not in the air just above the corner of a ledge', () => {
    for (let beside = 0.1; beside < 0.24; beside += 0.01) {
      for (const gap of [0.02, 0.05]) {
        const name = `${beside.toFixed(2)} m beside the edge, ${gap} m up`;
        // Wren comes down over the edge, Bodkin stands on a shelf above her.
        const w = make(roomWith([block(-5, 0, -10, 0), block(0.6, 2, 3.5, 4)], { x: beside, y: 0.5 + gap }, { x: 0.75, y: 4.5 }));
        runUntil(w, () => w.view().heroes[WREN].bracing, () => [Brace, Brace]);
        expect(w.view().tick, name).toBeLessThan(20);
        const start = { wren: pos(w, WREN), length: chainLength(w) };
        run(w, 60, Brace, Brace);
        expect(w.view().heroes.every((h) => h.bracing), name).toBe(true);
        expect(apart(pos(w, WREN), start.wren), name).toBeLessThan(0.01);
        expect(chainLength(w), name).toBeLessThan(start.length + 0.01);
      }
    }
  });

  test('a hero who comes down holding Brace beside a low step does not hang in the air at its corner', () => {
    // At 20 cm the corner meets the round of the feet while they are 2 cm above the floor.
    for (const height of [0.18, 0.2, 0.25]) {
      for (let beside = 0.225; beside < 0.25; beside += 0.0025) {
        for (const y of [0.53, 0.55, 0.8]) {
          const w = make(roomWith([block(-5, 5, -1, 0), block(-5, 0, 0, height)], { x: beside, y }, { x: 3, y: 0.5 }));
          runUntil(w, () => w.view().heroes[WREN].grounded, () => [Brace, 0]);
          const from = w.view().tick;
          runUntil(w, () => w.view().heroes[WREN].bracing, () => [Brace, 0]);
          expect(w.view().tick - from, `step of ${height} m, ${beside.toFixed(4)} m beside it, from ${y} m`).toBeLessThan(8);
        }
      }
    }
  });

  test('bracing on the ground stops a hero in the same step, wherever and whenever', () => {
    for (const start of startingPoints) {
      for (const way of [0, Left, Right]) {
        const w = make(startingAt(start));
        const braced = make(startingAt(start));
        for (let tick = 0; tick < 90; tick++) {
          run(w, 1, way, way);
          const { grounded, pos: at } = w.view().heroes[WREN];
          if (tick < 20 || !grounded) continue;
          const name = `from ${start.x}, buttons ${way}, tick ${tick}`;
          braced.restore(w.save());
          run(braced, 1, way | Brace, way | Brace);
          expect(pos(braced, WREN).x, name).toBeCloseTo(at.x, 5);
          run(braced, 6, way | Brace, way | Brace);
          expect(braced.view().heroes[WREN].bracing, name).toBe(true);
          expect(pos(braced, WREN).x, name).toBeCloseTo(at.x, 5);
        }
      }
    }
  });

  test('random play with both bracing most of the time never stretches the chain', () => {
    let longest = 0;
    let mostStretch = 0;
    let braced = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const w = new SimWorld([startingAt(startingPoints[seed % startingPoints.length])]);
      const buttons = randomButtons(seed);
      const braces = randomButtons(5000 + seed);
      /** How long the chain was when the later of the two braced. */
      let whenBraced: number | null = null;
      for (let i = 0; i < 600; i++) {
        const [b, extra] = [buttons(), braces()];
        // Three quarters of the time.
        w.step([b[0] | (extra[0] & 3 ? Brace : 0), b[1] | (extra[1] & 3 ? Brace : 0)]);
        const length = chainLength(w);
        longest = Math.max(longest, length);
        if (w.view().heroes.every((h) => h.bracing)) {
          braced++;
          whenBraced ??= length;
          mostStretch = Math.max(mostStretch, length - whenBraced);
        } else {
          whenBraced = null;
        }
      }
      w.dispose();
    }
    expect(braced).toBeGreaterThan(5000);
    expect(mostStretch).toBeLessThan(0.01);
    expect(longest).toBeLessThanOrEqual(5.1);
  }, 60_000);

  test('equal weights over the beam hold for 5 s', () => {
    const w = overBeam();
    const start = [pos(w, WREN).y, pos(w, BODKIN).y];
    for (let i = 0; i < 300; i++) {
      run(w, 1);
      expect(Math.abs(pos(w, WREN).y - start[0])).toBeLessThan(0.02);
      expect(Math.abs(pos(w, BODKIN).y - start[1])).toBeLessThan(0.02);
    }
  });

  test('Heavy lifts the partner at least 1.5 m; letting go stops both within 0.5 m', () => {
    const w = overBeam();
    // Start with Wren low, whichever way they came to rest.
    const low = pos(w, WREN).y;
    let ticks = 0;
    while (pos(w, WREN).y < low + 1.5 && ticks++ < 120) run(w, 1, 0, Skill);
    const released = [pos(w, WREN).y, pos(w, BODKIN).y];
    expect(released[0] - low).toBeGreaterThanOrEqual(1.5);
    run(w, 120);
    const rest = [pos(w, WREN).y, pos(w, BODKIN).y];
    expect(Math.abs(rest[0] - released[0])).toBeLessThan(0.5);
    expect(Math.abs(rest[1] - released[1])).toBeLessThan(0.5);
    run(w, 60);
    expect(Math.abs(pos(w, WREN).y - rest[0])).toBeLessThan(0.02);
    expect(Math.abs(pos(w, BODKIN).y - rest[1])).toBeLessThan(0.02);
  });
});

describe('swinging', () => {
  /** Pushes the way she is already moving. */
  const pump = (w: SimWorld): Buttons => (w.view().heroes[WREN].vel.x >= 0 ? Right : Left);

  test('pumping builds up a swing but never stretches the chain', () => {
    const w = make(overEdge(1, 0.5, 0.4));
    let widest = 0;
    for (let i = 0; i < 3600; i++) {
      w.step([pump(w), Brace]);
      widest = Math.max(widest, pos(w, WREN).x);
      expect(chainLength(w)).toBeLessThan(5.1);
    }
    expect(widest).toBeGreaterThan(3);
    expect(pos(w, BODKIN).x).toBeCloseTo(-0.5, 2);
  });

  test('off a taut chain in the air, nothing brakes the hero and holding the way she flies does not slow her', () => {
    for (const hold of [0, Left, Right]) {
      const w = make(overEdge(1, 0.5, 0.4));
      runUntil(w, () => Math.abs(w.view().heroes[WREN].vel.x) >= 7, () => [pump(w), Brace]);
      // A little climbing slackens the chain.
      run(w, 10, Tug, Brace);
      const start = w.view().heroes[WREN].vel.x;
      const against = hold !== 0 && (hold === Right) !== start > 0;
      let ticks = 0;
      while (ticks < 60) {
        run(w, 1, hold, Brace);
        if (w.view().taut) break;
        ticks++;
        if (against) expect(Math.abs(w.view().heroes[WREN].vel.x)).toBeLessThan(Math.abs(start));
        else expect(Math.abs(w.view().heroes[WREN].vel.x)).toBeGreaterThanOrEqual(Math.min(5, Math.abs(start)) - 1e-3);
        if (hold === 0) expect(w.view().heroes[WREN].vel.x).toBeCloseTo(start, 4);
      }
      expect(ticks).toBeGreaterThan(3);
    }
  });
});

describe('tug and climb', () => {
  test.each([
    [1, 10],
    [-1, 10],
    [1, 0.4],
    [-1, 0.4],
  ] as const)('climbing works when straight, and ends on the ledge (side %i, thickness %f)', (side, thickness) => {
    const room = overEdge(side, 1, thickness);
    const w = make(room);
    run(w, 60, 0, Brace);
    const start = pos(w, WREN).y;
    run(w, 60, Tug, Brace);
    expect(pos(w, WREN).y - start).toBeGreaterThan(1.4);
    expect(pos(w, WREN).y - start).toBeLessThan(1.8);
    for (let i = 0; i < 180; i++) {
      run(w, 1, Tug, Brace);
      expect(depth(pos(w, WREN), room.boxes)).toBeLessThan(0.05);
      expect(chainLength(w)).toBeLessThan(5.1);
    }
    const { heroes } = w.view();
    expect(heroes[WREN].grounded).toBe(true);
    expect(heroes[WREN].pos.y).toBeCloseTo(0.5, 1);
    expect(heroes[WREN].pos.x * side).toBeLessThan(0);
  });

  test('climbing goes in pulls: each lifts by half a metre, with a rest while the other hand reaches up', () => {
    const w = make(overEdge(1, 1, 10));
    run(w, 60, 0, Brace);
    const rises: number[] = [];
    const speeds: number[] = [];
    let last = pos(w, WREN).y;
    for (let pull = 0; pull < 4; pull++) {
      for (let i = 0; i < PULL_TICKS; i++) {
        run(w, 1, Tug, Brace);
        expect(hero(w, WREN).climb).toBeCloseTo((pull % 2) + i / PULL_TICKS, 5);
        speeds.push(hero(w, WREN).vel.y);
      }
      rises.push(pos(w, WREN).y - last);
      last = pos(w, WREN).y;
    }
    for (const rise of rises.slice(1)) expect(rise).toBeCloseTo((CLIMB_SPEED * PULL_TICKS) / 60, 1);
    const later = speeds.slice(PULL_TICKS);
    expect(Math.max(...later)).toBeGreaterThan(CLIMB_SPEED * 1.3);
    expect(Math.min(...later)).toBeLessThan(CLIMB_SPEED * 0.3);
    expect(Math.min(...later)).toBeGreaterThan(-0.05);
    run(w, 1, 0, Brace);
    expect(hero(w, WREN).climb).toBeNull();
  });

  test('over an edge a hero has it in the hands until the feet are on top', () => {
    const room = overEdge(1, 1, 10);
    const w = make(room);
    run(w, 60, 0, Brace);
    let ticks = 0;
    for (let i = 0; i < 400 && !hero(w, WREN).grounded; i++) {
      run(w, 1, Tug, Brace);
      const { edge, pos: at } = hero(w, WREN);
      if (!edge) continue;
      ticks++;
      expect(room.boxes.some((b) => [b.x - b.hw, b.x + b.hw].some((x) => Math.abs(x - edge.x) < 1e-4) && Math.abs(b.y + b.hh - edge.y) < 1e-4)).toBe(true);
      // Never further away than arms reach.
      expect(apart(at, edge)).toBeLessThan(0.8);
    }
    // Pulling oneself up takes its time: more than a third of a second, and less than one.
    expect(ticks).toBeGreaterThan(20);
    expect(ticks).toBeLessThan(60);
  });

  test('climbing does nothing when bent over the beam, or when the partner does not brace', () => {
    // Bodkin braces on a ledge left of the beam; Wren steps off its top and hangs on the far side.
    const boxes = [block(-3, -1.2, -9, -1.3), block(-0.2, 0.2, -9, 0)];
    const w = make(roomWith(boxes, { x: 0.1, y: 0.5 }, { x: -1.6, y: -0.8 }));
    run(w, 10, Right, Brace);
    run(w, 170, 0, Brace);
    const start = pos(w, WREN).y;
    expect(w.view().taut).toBe(true);
    expect(w.view().heroes[WREN].grounded).toBe(false);
    run(w, 120, Tug, Brace);
    expect(Math.abs(pos(w, WREN).y - start)).toBeLessThan(0.02);

    const loose = make(overEdge(1, 1.5));
    run(loose, 90, 0, Brace);
    const low = pos(loose, WREN).y;
    run(loose, 30, Tug);
    expect(pos(loose, WREN).y).toBeLessThan(low + 0.02);
  });

  test('tug has a one-second pause', () => {
    const w = make(flatRoom);
    run(w, 30);
    /** Wren's speed after Bodkin, to her right, presses Tug. */
    const tug = () => {
      run(w, 1, 0, Tug);
      return w.view().heroes[WREN].vel.x;
    };
    expect(tug()).toBeCloseTo(4, 1);
    // Holding the button does not tug again, nor does pressing it again too early.
    run(w, 20, 0, Tug);
    run(w, 38);
    expect(tug()).toBeCloseTo(0, 3);
    run(w, 1);
    expect(tug()).toBeCloseTo(4, 1);
  });

  /** Both standing still on flat ground, Wren `gap` metres to the left of Bodkin. */
  const standing = (gap: number): SimWorld => {
    const w = make(roomWith(flatRoom.boxes, { x: -gap, y: 0.5 }, { x: 0, y: 0.5 }));
    run(w, 30);
    return w;
  };

  test.each([
    ['Bodkin tugs Wren', WREN, 1],
    ['Wren tugs Bodkin', BODKIN, -1],
  ] as const)('tug moves an idle partner between 0.8 and 1.2 m on the flat: %s', (_, pulled, way) => {
    for (const gap of [1.5, 3, 4.9]) {
      const w = standing(gap);
      const start = pos(w, pulled).x;
      run(w, 1, pulled === WREN ? 0 : Tug, pulled === WREN ? Tug : 0);
      run(w, 59);
      const moved = (pos(w, pulled).x - start) * way;
      expect(moved, `${gap} m apart`).toBeGreaterThan(0.8);
      expect(moved, `${gap} m apart`).toBeLessThan(1.2);
      expect(w.view().heroes[pulled].vel.x).toBeCloseTo(0, 5);
    }
  });

  test('a tug never pulls an idle partner past the one who tugs', () => {
    for (let gap = 0; gap <= 1.2; gap += 0.05) {
      const w = standing(gap);
      run(w, 1, 0, Tug);
      for (let i = 0; i < 40; i++) {
        run(w, 1);
        expect(pos(w, WREN).x, `${gap.toFixed(2)} m apart`).toBeLessThan(pos(w, BODKIN).x + 0.01);
      }
    }
  });

  test('a tugged hero can still steer, and bracing stops the slide at once', () => {
    const w = standing(4);
    run(w, 1, 0, Tug);
    run(w, 3);
    expect(w.view().heroes[WREN].vel.x).toBeCloseTo(4, 1);
    const slid = make(flatRoom);
    slid.restore(w.save());
    run(slid, 6, Left);
    expect(slid.view().heroes[WREN].vel.x).toBeLessThan(0);
    run(w, 1, Brace);
    expect(w.view().heroes[WREN].vel.x).toBe(0);
    const stopped = pos(w, WREN).x;
    run(w, 10);
    expect(pos(w, WREN).x).toBeCloseTo(stopped, 5);
  });

  test('restoring in the middle of the slide changes nothing', () => {
    const steady = standing(4);
    const jumpy = make(flatRoom);
    run(steady, 1, 0, Tug);
    jumpy.restore(steady.save());
    for (let i = 0; i < 40; i++) {
      // Five steps on, with other buttons, then back: what rollback does.
      const saved = jumpy.save();
      run(jumpy, 5, Left, Tug);
      jumpy.restore(saved);
      run(jumpy, 1);
      run(steady, 1);
      if (i === 5) expect(steady.view().heroes[WREN].vel.x).toBeCloseTo(4, 1);
      expect(jumpy.fingerprint()).toBe(steady.fingerprint());
    }
  });

  test('tug does nothing to a braced partner', () => {
    const w = make(flatRoom);
    run(w, 30, Brace);
    const start = pos(w, WREN).x;
    run(w, 30, Brace, Tug);
    expect(pos(w, WREN).x).toBe(start);
  });
});

describe('falling and starting again', () => {
  test('falling returns both within 120 ticks, chain intact', () => {
    // Wren stands on a ledge, Bodkin on the ground beside it: the chain bends over the edge between them.
    const boxes = [block(-4, 0, -1, 1.5), block(0, 2, -1, 0)];
    const w = make({ ...roomWith(boxes, { x: -1, y: 2 }, { x: -0.5, y: 2 }), fallY: -8 });
    runUntil(w, () => pos(w, BODKIN).x >= 0.3, () => [0, Right]);
    run(w, 60);
    const before = w.view();
    expect(before.heroes.every((h) => h.grounded)).toBe(true);
    expect(before.bends.length).toBeGreaterThan(0);

    // Bodkin runs off the far side and drags Wren, who only stands there, after him.
    let falling = 0;
    let safe = before;
    let lowest = 0;
    for (let i = 0; i < 600 && pos(w, BODKIN).y < lowest + 5; i++) {
      const { heroes } = w.view();
      // With the middle of each over the floor: Wren's ends at 0, his at 2.
      if (heroes.every((h, i) => h.grounded && h.pos.x < 2 * i)) safe = w.view();
      if (heroes.every((h) => !h.grounded)) falling++;
      lowest = Math.min(lowest, heroes[BODKIN].pos.y);
      run(w, 1, 0, Right);
    }
    expect(lowest).toBeLessThan(-7);
    expect(falling).toBeGreaterThan(0);
    expect(falling).toBeLessThanOrEqual(120);
    expect(safe.bends.length).toBeGreaterThan(0);
    const after = w.view();
    for (const i of [WREN, BODKIN] as const) {
      expect(apart(after.heroes[i].pos, safe.heroes[i].pos)).toBeLessThan(0.15);
      expect(after.heroes[i].vel).toEqual({ x: 0, y: 0 });
    }
    expect(after.bends).toEqual(safe.bends);
    expect(chainLength(w)).toBeLessThan(5.1);
    run(w, 1);
    expect(w.view().heroes.every((h) => h.grounded)).toBe(true);
  });

  test('nobody is brought back to an edge that they would only slide off again', () => {
    // Bodkin stands back, so she hangs over the edge with half a foot before the chain has a say.
    for (const stop of [-0.02, 0, 0.02, 0.05, 0.1]) {
      const w = make({ ...roomWith([block(-10, 0, -1, 0)], { x: -2, y: 0.5 }, { x: -3, y: 0.5 }), fallY: -4 });
      runUntil(w, () => pos(w, WREN).x > stop - 0.1, () => [Right, 0]);
      runUntil(w, () => pos(w, WREN).x > stop, () => [w.view().heroes[WREN].vel.x < 0.5 ? Right : 0, 0]);
      let falls = 0;
      for (let i = 0; i < 900; i++) {
        const before = pos(w, WREN).y;
        run(w, 1);
        if (pos(w, WREN).y > before + 2) falls++;
      }
      expect(falls, `she stopped at ${stop}`).toBeLessThanOrEqual(1);
      expect(w.view().heroes.every((h) => h.grounded), `she stopped at ${stop}`).toBe(true);
    }
  });

  test('both holding Reset for 30 ticks return to the spawns; one alone does not', () => {
    const w = make(flatRoom);
    run(w, 60, Right, Right);
    const away = pos(w, WREN).x;
    run(w, 60, Reset, 0);
    run(w, 29, Reset, Reset);
    expect(pos(w, WREN).x).toBeGreaterThan(away - 0.1);
    run(w, 1, Reset, Reset);
    expect(pos(w, WREN).x).toBeCloseTo(flatRoom.spawns[0].x, 5);
    expect(pos(w, BODKIN).x).toBeCloseTo(flatRoom.spawns[1].x, 5);
    expect(w.view().bends).toEqual([]);
  });
});

describe('the grey room', () => {
  const play = (w: SimWorld, script: [Buttons, Buttons][]) => {
    for (const b of script) {
      w.step(b);
      expect(chainLength(w)).toBeLessThan(5.1);
    }
  };

  test('recorded solution crosses the gap', () => {
    const w = make(greyRoom);
    play(w, solutions.crossGap);
    for (const h of w.view().heroes) {
      expect(h.grounded).toBe(true);
      expect(h.pos.x).toBeGreaterThan(2.5);
    }
    expect(w.view().finished).toBe(false);
  });

  test('recorded solution finishes the bell lift and wins', () => {
    const w = make(greyRoom);
    play(w, solutions.crossGap);
    play(w, solutions.bellLift);
    run(w, EXIT_TICKS);
    expect(w.view().finished).toBe(true);
  });

  test('one hero jumping alone, from the floor, the floating step or the platform, cannot cross the gap', () => {
    const starts = { floor: { x: -4.5, y: 0.5 }, step: { x: -3.9, y: 3.1 }, platform: { x: -0.4, y: 4.5 } };
    let furthest = -Infinity;
    for (const start of Object.values(starts)) {
      // Bodkin either stays idle or makes the very same jump, so that the chain never holds her back.
      for (const together of [false, true]) {
        for (const away of [false, true]) {
          for (let jumpAt = 0; jumpAt <= 40; jumpAt++) {
            const w = new SimWorld([startingAt(start)]);
            run(w, 5);
            for (let i = 0; i < 150; i++) {
              // `away`: first off the left side, then back to the right underneath.
              const turn = away && i < jumpAt + 12 ? Left : Right;
              const b = turn | (i >= jumpAt ? Jump : 0);
              w.step([b, together ? b : 0]);
              for (const h of w.view().heroes) if (h.pos.y > 0.4) furthest = Math.max(furthest, h.pos.x);
              if (pos(w, WREN).y < 0) break;
            }
            w.dispose();
          }
        }
      }
    }
    // The right floor starts at 2.5; a hero lands on it from about 2.25.
    expect(furthest).toBeGreaterThan(0);
    expect(furthest).toBeLessThan(2.1);
  }, 30_000);
});

describe('saving in the middle of things', () => {
  /** What must have been going on in some of the saves, or the test proves little. */
  type Moment = 'taut in the air' | 'hoisting' | 'climbing' | 'just returned';

  test('a world restored again and again matches one that never was', () => {
    const seen = new Map<Moment, number>();
    const note = (m: Moment) => seen.set(m, (seen.get(m) ?? 0) + 1);
    for (let seed = 1; seed <= 20; seed++) {
      const room = startingAt(startingPoints[seed % startingPoints.length]);
      const steady = make(room);
      const jumpy = make(room);
      const buttons = randomButtons(1000 + seed);
      for (let i = 0; i < 400; i++) {
        const b = buttons();
        const before = steady.view();
        // Look ahead with wrong buttons, then go back: what rollback does.
        const saved = jumpy.save();
        jumpy.step([b[1], b[0]]);
        jumpy.restore(saved);
        steady.step(b);
        jumpy.step(b);
        if (jumpy.fingerprint() !== steady.fingerprint()) throw new Error(`differs at step ${i} of seed ${seed}`);

        const now = steady.view();
        if (now.taut && now.heroes.some((h) => !h.grounded)) note('taut in the air');
        if (now.taut && now.heroes[BODKIN].heavy && now.heroes[WREN].vel.y > 1) note('hoisting');
        if (b[0] & Tug && now.heroes[BODKIN].bracing && now.heroes[WREN].vel.y > 1.5) note('climbing');
        if (now.heroes[WREN].pos.y > before.heroes[WREN].pos.y + 3) note('just returned');
      }
    }
    for (const m of ['taut in the air', 'hoisting', 'climbing', 'just returned'] as const) {
      expect(seen.get(m) ?? 0, m).toBeGreaterThan(0);
    }
  }, 60_000);

  test('the recorded solution ends the same when every step starts from a restored save', () => {
    const steady = make(greyRoom);
    let from = make(greyRoom);
    let to = make(greyRoom);
    for (const b of [...solutions.crossGap, ...solutions.bellLift]) {
      steady.step(b);
      to.restore(from.save());
      to.step(b);
      [from, to] = [to, from];
    }
    expect(from.fingerprint()).toBe(steady.fingerprint());
    expect(from.view()).toEqual(steady.view());
  }, 30_000);
});
