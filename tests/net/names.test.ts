import { beforeAll, expect, test } from 'vitest';
import { agreedNames, cleanName, isNames, shownNames } from '../../src/net/names';
import { initSim } from '../../src/sim/world';
import { expectInStep, start } from './helpers';

beforeAll(initSim);

test.each([
  ['  Mia ', 'Mia'],
  ['Jean\t \nPaul', 'Jean Paul'],
  ['\u202eaiM\u0000', 'aiM'],
  ['Bartholomew the Third', 'Bartholomew'],
  ['🐉🐉🐉🐉🐉🐉🐉🐉🐉🐉🐉🐉🐉', '🐉'.repeat(12)],
  [' \u200b ', ''],
])('%j becomes the name %j, which stays as it is', (text, name) => {
  expect(cleanName(text)).toBe(name);
  expect(isNames([name, ''])).toBe(true);
});

test('both players see the same names: each names the own hero, or else the other does', () => {
  for (const [wrens, bodkins, both] of [
    [['', ''], ['', ''], ['', '']],
    [['Mia', ''], ['', 'Clank'], ['Mia', 'Clank']],
    [['Mia', 'Tin'], ['Lamp', 'Clank'], ['Mia', 'Clank']],
    [['', 'Tin'], ['Lamp', ''], ['Lamp', 'Tin']],
  ] as const) {
    expect(agreedNames(wrens, bodkins, 0)).toEqual(both);
    expect(agreedNames(bodkins, wrens, 1)).toEqual(both);
  }
  expect(shownNames(['', 'Tin'])).toEqual(['Wren', 'Tin']);
});

test('two games tell each other the names: at the start, when one changes, and after a reload', () => {
  const d = start({ oneWayMs: 50, jitterMs: 30 });
  d.sides[0].names = ['Mia', ''];
  d.run(1500);
  expect(d.sides.map((s) => s.theirNames)).toEqual([['', ''], ['Mia', '']]);
  d.sides[1].names = ['', 'Clank'];
  d.sides[1].session.tellNames();
  d.run(500);
  expect(d.sides[0].theirNames).toEqual(['', 'Clank']);
  d.reload(1, 500);
  d.run(3000);
  expect(d.sides[1].theirNames).toEqual(['Mia', '']);
  // They have no part in the game.
  expectInStep(d, 300);
});
