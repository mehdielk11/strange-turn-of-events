import { beforeAll, describe, expect, test } from 'vitest';
import { cornersOf, updateBends, type Bend } from '../../src/sim/chainPath';
import { crookedSteeple } from '../../src/sim/levels';
import { checked, checkRoom } from '../../src/sim/levels/check';
import { greyRoom } from '../../src/sim/levels/grey';
import type { Vec } from '../../src/sim/math';
import { propsOf, quarterTurn, turned, type Room } from '../../src/sim/room';
import { EXIT_TICKS } from '../../src/sim/tuning';
import { initSim, SimWorld } from '../../src/sim/world';
import * as words from '../../src/ui/words';
import { block, roomOf } from './helpers';
import { walkThrough } from './walk';

beforeAll(initSim);

const said = { hello: 'Hello there!' };

/** Has one of everything, and nothing wrong. */
const full = (): Room => ({
  name: 'The full room',
  boxes: [block(-6, 2, -10, 0), block(4, 9, -10, 0), block(-6.3, -6, 0, 7.1)],
  spawns: [{ x: -4, y: 0.5 }, { x: -3, y: 0.5 }],
  exit: block(6, 8, 0, 1.5),
  fallY: -8,
  ghosts: [block(2.2, 3.8, 1.1, 1.4)],
  cracked: [block(2, 4, -0.3, 0)],
  bell: { at: { x: 0.7, y: 6 }, clapper: block(0.5, 0.9, 4, 4.4), swings: 5 },
  bubbles: [
    { who: 0, words: 'hello', when: 'start' },
    { who: 1, words: 'hello', when: { inside: block(1, 2, 0, 2) } },
  ],
  hint: { x: 3, y: 0.1 },
});

describe('a quarter turn', () => {
  test('four quarter turns give back exactly the same room', () => {
    for (const room of [full(), greyRoom, ...crookedSteeple.rooms]) {
      let r = room;
      for (let i = 1; i <= 4; i++) {
        r = quarterTurn(r);
        if (i < 4) expect(r, `${room.name}, turned ${i} times`).not.toEqual(room);
      }
      expect(r).toEqual(room);
      expect(r).not.toBe(room);
    }
  });

  test('goes clockwise: the top comes to the right, and the right side becomes the floor', () => {
    expect(turned({ x: 0, y: 5 })).toEqual({ x: 5, y: 0 });
    expect(turned({ x: 5, y: 0 })).toEqual({ x: 0, y: -5 });
    // 0 stays 0: a save would lose the sign of -0.
    expect(Object.values(turned({ x: 0, y: -0 })).every((n) => Object.is(n, 0))).toBe(true);
    const r = quarterTurn(full());
    // The left wall is now the ceiling, and what stood on the floor stands out from the wall on the left.
    expect(r.boxes[2]).toEqual({ x: 7.1 / 2, y: 6.15, hw: 7.1 / 2, hh: full().boxes[2].hw });
    expect(r.exit).toEqual({ x: 0.75, y: -7, hw: 0.75, hh: 1 });
    expect(r.spawns).toEqual([{ x: 0.5, y: 4 }, { x: 0.5, y: 3 }]);
    expect(r.bell!.at).toEqual({ x: 6, y: -0.7 });
    expect(r.bell!.clapper.y).toBe(-0.7);
    expect(r.hint).toEqual({ x: 0.1, y: -3 });
    expect(r.bubbles[1].when).toEqual({ inside: { x: 1, y: -1.5, hw: 1, hh: 0.5 } });
    expect(r.bubbles[0]).toEqual(full().bubbles[0]);
  });

  test('keeps the number of every corner, so that a bent chain stays bent round the same ones', () => {
    for (const room of [full(), greyRoom]) {
      const corners = (r: Room) => cornersOf(r.boxes, propsOf(r), r.turns);
      const before = corners(room);
      let r = room;
      let places: Vec[] = before.map(({ x, y }) => ({ x, y }));
      for (let i = 0; i < 4; i++) {
        r = quarterTurn(r);
        places = places.map(turned);
        const after = corners(r);
        expect(after.map((c) => c.box)).toEqual(before.map((c) => c.box));
        expect(after).toHaveLength(places.length);
        after.forEach((c, n) => {
          expect(c.x).toBeCloseTo(places[n].x, 12);
          expect(c.y).toBeCloseTo(places[n].y, 12);
        });
      }
    }
    // Over the beam of the grey room and down on the far side, before and after the turn.
    const stops: [Vec, Vec][] = [
      [{ x: 7, y: 4.5 }, { x: 8.6, y: 4.5 }],
      [{ x: 7.3, y: 2 }, { x: 8.6, y: 4.5 }],
      [{ x: 7.3, y: 2 }, { x: 8.6, y: 1.5 }],
    ];
    const follow = (r: Room, turn: (p: Vec) => Vec): Bend[] =>
      stops.slice(1).reduce<Bend[]>(
        (bends, to, i) => updateBends(bends, cornersOf(r.boxes, propsOf(r), r.turns), [turn(stops[i][0]), turn(stops[i][1])], [turn(to[0]), turn(to[1])]),
        [],
      );
    const bends = follow(greyRoom, (p) => p);
    expect(bends.length).toBeGreaterThanOrEqual(2);
    expect(follow(quarterTurn(greyRoom), turned)).toEqual(bends);
  });
});

describe('corners', () => {
  test('ghost platforms, cracked floors and the clapper are in the list from the start, after the boxes, and not active yet', () => {
    const room = full();
    const corners = cornersOf(room.boxes, propsOf(room));
    const of = (n: number) => corners.filter((c) => c.box === n);
    // 3 boxes, then the ghost, the cracked floor and the clapper.
    expect(corners.map((c) => c.box)).toEqual(corners.map((c) => c.box).toSorted((a, b) => a - b));
    expect([of(3).length, of(4).length, of(5).length]).toEqual([4, 2, 4]);
    // The floor beside the crack has its corner back when that breaks.
    expect(of(0).some((c) => Math.abs(c.x - 2.02) < 1e-9 && c.y > 0)).toBe(true);
    const world = new SimWorld([room]);
    expect(world['state'].active).toEqual(corners.map((c) => c.box < room.boxes.length));
    world.dispose();
  });

  test('the chain passes a corner that is not active as if it were not there', () => {
    const corners = cornersOf([block(-0.4, 0.4, -0.4, 0)]);
    const [above, below]: [Vec, Vec][] = [[{ x: -1, y: 1 }, { x: 1, y: 1 }], [{ x: -1, y: -2 }, { x: 1, y: -2 }]];
    const over = updateBends([], corners, above, below);
    expect(over).toHaveLength(2);
    expect(updateBends([], corners, above, below, corners.map(() => true))).toEqual(over);
    expect(updateBends([], corners, above, below, corners.map(() => false))).toEqual([]);
    const left = over[0].corner;
    expect(updateBends([], corners, above, below, corners.map((_, i) => i !== left)).map((b) => b.corner)).not.toContain(left);
  });
});

describe('checking levels', () => {
  test('there is nothing wrong with any room of the game', () => {
    expect(checkRoom(full(), said)).toEqual([]);
    for (const room of [greyRoom, ...crookedSteeple.rooms]) expect(checkRoom(room, words.bubbles), room.name).toEqual([]);
    const { rooms } = crookedSteeple;
    expect(checked(rooms, words.bubbles)).toBe(rooms);
    expect(new Set(rooms.map((r) => r.name)).size).toBe(rooms.length);
  });

  const damaged: [string, (r: Room) => void, RegExp][] = [
    ['no name', (r) => (r.name = ' '), /^it has no name$/],
    ['no boxes', (r) => (r.boxes = []), /^it has no boxes$/],
    ['Wren in a wall', (r) => (r.spawns[0] = { x: -6, y: 0.5 }), /^Wren starts inside a box$/],
    ['Bodkin in the floor', (r) => (r.spawns[1].y = 0.3), /^Bodkin starts inside a box$/],
    ['Bodkin in a cracked floor', (r) => (r.spawns = [{ x: 1, y: 0.5 }, { x: 3, y: 0.4 }]), /^Bodkin starts inside a box$/],
    ['a start over a pit', (r) => ((r.cracked = []), (r.spawns[1] = { x: 1, y: 0.5 }), (r.spawns[0] = { x: 3, y: 0.5 })), /^Wren starts with no floor below$/],
    ['a start below fallY', (r) => ((r.boxes[0] = block(-6, 2, -20, -12)), (r.spawns = [{ x: -4, y: -11.5 }, { x: -3, y: -11.5 }])), /fallY/],
    ['starts too far apart', (r) => (r.spawns[1] = { x: 1.5, y: 0.5 }), /^the heroes start 5\.5 m apart, and the chain is only 5 m long$/],
    ['a box between the starts', (r) => r.boxes.push(block(-3.6, -3.4, 0, 2)), /^there is a box between the heroes where they start, and the chain would run through it$/],
    ['an exit beside the room', (r) => (r.exit = block(20, 21, 0, 1.5)), /^nobody can stand in the exit$/],
    ['an exit up in the air', (r) => (r.exit = block(6, 8, 3, 4)), /^nobody can stand in the exit$/],
    ['an exit below the room', (r) => (r.exit = block(6, 8, -30, -28)), /^nobody can stand in the exit$/],
    ['an exit inside a box', (r) => r.boxes.push(block(5, 9, 0, 3)), /^nobody can stand in the exit$/],
    ['an exit without a width', (r) => (r.exit.hw = 0), /^the exit has no size$/],
    ['a flat box', (r) => (r.boxes[1].hh = 0), /^box 2 has no size$/],
    ['a box inside out', (r) => (r.boxes[2] = block(-6, -6.3, 0, 7.1)), /^box 3 has no size$/],
    ['a ghost platform without a size', (r) => (r.ghosts[0].hw = 0), /^ghost platform 1 has no size$/],
    ['a cracked floor without a size', (r) => (r.cracked[0].hh = -1), /^cracked floor 1 has no size$/],
    ['a clapper without a size', (r) => (r.bell!.clapper.hw = 0), /^the clapper has no size$/],
    ['a bell that rings by itself', (r) => (r.bell!.swings = 0), /^the bell rings after 0 swings$/],
    ['a bubble in a place without a size', (r) => ((r.bubbles[1].when as { inside: Room['exit'] }).inside.hh = 0), /^the place of bubble 2 has no size$/],
    ['words that are missing', (r) => (r.bubbles[0].words = 'goodbye'), /^bubble 1 says "goodbye", and there are no such words$/],
    ['words that every object has', (r) => (r.bubbles[0].words = 'toString'), /^bubble 1 says "toString", and there are no such words$/],
    ['fallY above the lowest floor', (r) => (r.fallY = 0.1), /^fallY is 0\.1, above the lowest floor at 0$/],
    ['fallY above a cracked floor', (r) => ((r.cracked[0] = block(2, 4, -3, -2.5)), (r.fallY = -1)), /^fallY is -1, above the lowest floor at -2\.5$/],
    ['a place that is not a number', (r) => (r.boxes[1].x = NaN), /^boxes\.1\.x is not a number$/],
    ['a place without end', (r) => (r.hint.y = Infinity), /^hint\.y is not a number$/],
    ['a number that is missing', (r) => (r.fallY = undefined!), /^fallY is not a number$/],
  ];

  test.each(damaged)('each kind of damaged level is reported by name: %s', (_, damage, reason) => {
    const room = full();
    damage(room);
    const problems = checkRoom(room, said);
    expect(problems.filter((p) => reason.test(p))).toHaveLength(1);
    // Nothing else is blamed for it.
    expect(problems).toHaveLength(1);
    const name = room.name.trim() ? /The full room/ : /room 2/;
    const all = () => checked([greyRoom, room], said);
    expect(all).toThrow(name);
    expect(all).toThrow(problems[0]);
    expect(all).not.toThrow(/grey/);
  });

  test('all that is wrong is told at once, in all rooms', () => {
    const [a, b] = [full(), { ...full(), name: 'Another' }];
    a.fallY = 3;
    a.exit.y = 40;
    b.bubbles[0].words = 'x';
    expect(() => checked([a, b], said)).toThrow(/The full room.*fallY is 3.*nobody can stand in the exit\n.*Another.*"x"/);
  });

  test('an exit on a ghost platform or a cracked floor will do', () => {
    expect(checkRoom({ ...full(), exit: block(2.5, 3.5, 1.4, 3) }, said)).toEqual([]);
    expect(checkRoom({ ...full(), exit: block(2.5, 3.5, 0, 1) }, said)).toEqual([]);
  });

  test('each placeholder can be walked through', () => {
    const { rooms } = crookedSteeple;
    for (let room = 0; room + 1 < rooms.length; room++) {
      expect(rooms[room].name).toMatch(/^Placeholder/);
      const steps = walkThrough(rooms, room, room + 1).length;
      expect(steps).toBeGreaterThan(EXIT_TICKS);
      expect(steps, 'more than 10 s').toBeLessThan(600);
    }
  });
});

test('a room of the tests has all that a room must have', () => {
  const plain = roomOf([block(-5, 5, -1, 0)], [{ x: 0, y: 0.5 }, { x: 1, y: 0.5 }], { exit: block(2, 4, 0, 1) });
  expect(checkRoom(plain, said)).toEqual([]);
});
