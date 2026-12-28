import { beforeEach, afterEach, expect, test, vi } from 'vitest';
import { Best, bellsIn, heightIn, topOf } from '../../src/app/best';
import { addressOf, played, wayIn } from '../../src/app/chapter';
import { saveRoom, savedRoom } from '../../src/app/progress';
import { stormClimb } from '../../src/sim/levels/climbs';

let kept: Map<string, string>;
beforeEach(() => {
  kept = new Map();
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
});
afterEach(() => void vi.unstubAllGlobals());

const at = (...ys: number[]) => ({ heroes: ys.map((y) => ({ pos: { x: 0, y } })) });

test('the height is that of the higher one’s feet, and never beyond the part of the tower that they are in', () => {
  const room = { ...stormClimb.room, up: 250 };
  expect(heightIn(room, at(0.5, 0.5))).toBe(250);
  expect(heightIn(room, at(8, 31.8))).toBe(281);
  expect(heightIn(room, at(60, 3))).toBe(300);
  expect(heightIn(room, at(-3, -2))).toBe(250);
  // A room that is no climb is one place in the tower.
  expect(heightIn({ ...room, tall: undefined, up: 100 }, at(9, 9))).toBe(100);
});

test('the tower of the game is 300 m high, and has twelve hidden bells', () => {
  expect(topOf(played)).toBe(300);
  expect(bellsIn(played)).toBe(12);
});

test('marks last from one page to the next, for each way to play by itself, and the bells for all together', () => {
  const best = new Best(played, 'online', 'cursed');
  best.reach(31);
  best.reach(12);
  expect(best.find(2, 0)).toBe(true);
  expect(best.find(2, 0)).toBe(false);
  expect(new Best(played, 'online', 'cursed')).toMatchObject({ height: 31, seconds: null, bells: 1 });
  expect(new Best(played, 'here', 'lanterns')).toMatchObject({ height: 0, seconds: null, bells: 1 });
});

test('only a faster time than before is a record', () => {
  const best = new Best(played, 'here', 'lanterns');
  expect([600, 700, 500].map((seconds) => best.finish(seconds))).toEqual([false, false, true]);
  expect(new Best(played, 'here', 'lanterns')).toMatchObject({ height: 300, seconds: 500 });
});

test.each(['{', 'null', '7', '{"height":-1,"seconds":"x"}', '["9:9",3,null]'])('damaged marks count as none: %s', (text) => {
  for (const what of ['best', 'bells']) kept.set(`strange-turn-${what}-${played.id}`, text);
  expect(new Best(played, 'online', 'lanterns')).toMatchObject({ height: 0, seconds: null, bells: 0 });
});

test('progress is kept for each way to play', () => {
  saveRoom(played, 4, 'online', 'cursed');
  expect(savedRoom(played, 'online', 'cursed')).toBe(4);
  expect(savedRoom(played)).toBe(0);
});

test('the way to play is in the address, and one that there is not is the usual one', () => {
  expect(wayIn('?way=cursed')).toBe('cursed');
  expect(wayIn('?way=sideways')).toBe('lanterns');
  expect(addressOf('/r/ABC', 'helping')).toBe('/r/ABC?way=helping');
  expect(addressOf('/r/ABC', 'lanterns')).toBe('/r/ABC');
});
