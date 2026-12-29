import { beforeAll, describe, expect, test } from 'vitest';
import { Btn } from '../../../src/sim/buttons';
import { checkRoom } from '../../../src/sim/levels/check';
import { bellLoft, cellar, climbs, stormClimb } from '../../../src/sim/levels/climbs';
import { heightOf, placesOf, stuffOf, type Climb } from '../../../src/sim/levels/tall';
import type { Box } from '../../../src/sim/room';
import { initSim } from '../../../src/sim/world';
import { bubbles } from '../../../src/ui/words';
import { bothOn, flingOver, flingsOf, goAllTheWay, goUp, hang, hopTo, HOLD, Pair, pump, stoneOf, to, under, wouldLand } from './climbing';

beforeAll(initSim);

const { Left, Right, Jump } = Btn;

describe.each(climbs.map((climb) => [climb.room.name, climb] as const))('%s', (_, climb) => {
  const { legs, room } = climb;
  test('nothing is wrong with it', () => expect(checkRoom(room, bubbles)).toEqual([]));

  test.each(legs.map((_, n) => n))('leg %i, up to its slab', (n) => {
    goUp(new Pair(climb, n === 0 ? undefined : bothOn(stoneOf(climb, n))), n);
  });

  const flings = legs.flatMap((_, n) => flingsOf(climb, n).map((fling, k) => [n, k, fling] as const));
  test.each(flings)('from leg %i, fling %i, with Wren holding', (_, __, fling) => flingOver(new Pair(climb, bothOn(fling.from)), fling, 0));
  // Where there are ghosts, her light has to go along with who flies.
  test.each(flings.filter(([, , { isGhost }]) => !isGhost))('from leg %i, fling %i, with Bodkin holding', (_, __, fling) => flingOver(new Pair(climb, bothOn(fling.from)), fling, 1));

  test('from the floor to the way out in one go', () => {
    const pair = goAllTheWay(climb);
    expect(pair.view.fails).toBe(0);
  });

  test('a fling need not be perfect: a good moment comes again and again, and lasts', () => {
    for (const { way, from, next, isGhost } of flings.map(([, , fling]) => fling)) {
      const pair = new Pair(climb, bothOn(from));
      pair.light = isGhost ? Btn.Skill : 0;
      hang(pair, way, way === 1 ? from.x1 : from.x0, 0);
      let [moments, longest, now] = [0, 0, 0];
      // A wind that is needed comes within this.
      for (let t = 0; t < 960; t++) {
        pair.press(HOLD, pump(pair, 1, way));
        const { vel } = pair.heroes[1];
        now = vel.x * way > 3 && vel.y > 0 && wouldLand(pair, way, next, 0) ? now + 1 : 0;
        if (now === 1) moments++;
        longest = Math.max(longest, now);
      }
      expect(moments, `to ${next.y}`).toBeGreaterThan(1);
      expect(longest, `to ${next.y}`).toBeGreaterThanOrEqual(6);
    }
  });

  test('its hidden bells are off the way, and can be had', () => {
    expect(room.chimes).toHaveLength(2);
    room.chimes!.forEach((chime, c) => {
      const ledges = [...room.boxes, ...room.cracked, ...room.ghosts].filter((b) => b.hw < 3 && b.hh < 0.3 && Math.abs(b.x - chime.x) < 7 && Math.abs(chime.y - b.y) < 3);
      const on = (b: Box): Pair => {
        const pair = new Pair(climb, bothOn({ x0: b.x - b.hw, x1: b.x + b.hw, y: b.y + b.hh }));
        pair.light = room.ghosts.includes(b) ? Btn.Skill : 0;
        return pair;
      };
      // A run and a jump, held for longer or shorter; or one hangs from the edge and swings.
      const jumped = (b: Box): boolean =>
        [6, 14, 24].some((held) => {
          const pair = on(b);
          const way = Math.sign(chime.x - b.x);
          for (let t = 0; t < 90 && !pair.view.chimes[c]; t++) pair.press(to(way) | (t > 8 && t < 8 + held ? Jump : 0), to(way));
          return pair.view.chimes[c];
        });
      const swung = (b: Box): boolean => {
        const pair = on(b);
        const way = chime.x > b.x ? 1 : -1;
        hang(pair, way, b.x + way * b.hw, 0);
        for (let t = 0; t < 900 && !pair.view.chimes[c]; t++) pair.press(HOLD, pump(pair, 1, way));
        return pair.view.chimes[c];
      };
      expect(ledges.some(jumped) || ledges.some(swung), `${chime.x}, ${chime.y}`).toBe(true);
    });
  });
});

/** Both on the slab of a leg. */
const onSlab = (climb: Climb, n: number, room = climb.room): Pair => new Pair({ ...climb, room }, bothOn(placesOf(climb, n).slab));

test('a fall is real: nobody is put back, and it ends where there is something below', () => {
  const pair = onSlab(cellar, 2);
  for (let t = 0; t < 200; t++) pair.press(Left, Left);
  expect(pair.view.fails).toBe(0);
  for (const { pos, grounded } of pair.heroes) {
    expect(grounded).toBe(true);
    expect(pos.y).toBeLessThan(20);
  }
});

test('whoever holds on in time saves a partner who falls, and who does not falls too', () => {
  for (const holds of [true, false]) {
    const pair = onSlab(cellar, 2);
    pair.goTo(0, 0.6);
    pair.until(() => pair.heroes[1].pos.y < 25, 1, () => Left, () => 0, 'falls off');
    pair.press(holds ? HOLD : 0, 0, 200);
    expect(pair.heroes[0].pos.y > 26).toBe(holds);
    expect(pair.heroes[1].pos.y > 20).toBe(holds);
  }
});

test('the wide gaps of the storm need its wind, and the others do not wait for it', () => {
  const calm = { ...stormClimb, room: { ...stormClimb.room, winds: [] } };
  for (const [n, needs] of [[0, false], [1, true], [2, false], [3, true], [4, false]] as const) {
    const [fling] = flingsOf(calm, n);
    const pair = new Pair(calm, bothOn(fling.from));
    pair.light = fling.isGhost ? Btn.Skill : 0;
    hang(pair, fling.way, fling.way === 1 ? fling.from.x1 : fling.from.x0, 0);
    let lands = false;
    for (let t = 0; t < 900 && !lands; t++) {
      pair.press(HOLD, pump(pair, 1, fling.way));
      lands = pair.heroes[1].vel.x * fling.way > 3 && wouldLand(pair, fling.way, fling.next, 0);
    }
    expect(lands, `leg ${n}`).toBe(!needs);
  }
});

test('nobody gets up a hoist on their own, or without Heavy', () => {
  const slab = heightOf(bellLoft.legs[0].slab);
  const at = placesOf(bellLoft, 0).stairs.at(-1)!;
  const pair = new Pair(bellLoft, bothOn(at));
  for (let t = 0; t < 600; t++) pair.press(t % 40 < 20 ? Left | Jump : Left, t % 60 < 20 ? Left | Jump : Left);
  // The floor holds them, above where the way goes on.
  for (const { pos } of pair.heroes) expect(pos.y).toBeGreaterThan(slab + 2);
  for (let t = 0; t < 300; t++) pair.press(Right, Right);
  for (const { pos } of pair.heroes) expect(pos.y).toBeLessThan(slab + 2);
});

test('the storm can be climbed whenever two set off, if they hold on while it blows', () => {
  for (const after of [200, 700, 1200, 1800, 2300]) goAllTheWay(stormClimb, after);
}, 60_000);
