import { expect, test } from 'vitest';
import { COLOR, lightness, mix, moods, WALL_DARKEST } from '../../src/render/palette';

const APART = 25;

/** Everything that is behind the heroes, but for the moon: that is small, and the ink round the heroes stands out from it. */
const backdrops = Object.entries(moods).flatMap(([name, { sky, town, wall }]) => [
  ...sky.map((color, i) => [`${name}: sky ${i}`, color] as const),
  [`${name}: town`, town] as const,
  [`${name}: wall`, wall] as const,
  [`${name}: wall in the shade`, mix(0, wall, WALL_DARKEST)] as const,
]);

test('lightness is that of CIELAB', () => {
  expect(lightness(0xffffff)).toBeCloseTo(100);
  expect(lightness(0)).toBe(0);
  expect(lightness(0x777777)).toBeCloseTo(50, 0);
});

test.each(backdrops)('heroes, chain and floor stand out from the backdrop: %s', (_, back) => {
  const behind = lightness(back);
  const things = { floor: COLOR.ink, wren: COLOR.wren, bodkin: COLOR.bodkin, chain: COLOR.chain, 'tight chain': COLOR.tight };
  for (const [name, color] of Object.entries(things)) {
    expect(Math.abs(lightness(color) - behind), `${name} at ${lightness(color).toFixed(1)}, backdrop at ${behind.toFixed(1)}`).toBeGreaterThanOrEqual(APART);
  }
});

test('heroes, chain and floor stand out from each other where they meet', () => {
  // Heroes and links have a line of ink around them, so a hero meets the other only over that.
  const meet = [
    [COLOR.ink, COLOR.wren],
    [COLOR.ink, COLOR.bodkin],
    [COLOR.ink, COLOR.chain],
    [COLOR.brick, COLOR.wren],
    [COLOR.brick, COLOR.bodkin],
    [COLOR.brick, COLOR.chain],
    [COLOR.chain, COLOR.wren],
    [COLOR.chain, COLOR.bodkin],
    // Wren's face is pale, Bodkin's visor is ink.
    [COLOR.skin, COLOR.ink],
  ];
  for (const [a, b] of meet) expect(Math.abs(lightness(a) - lightness(b)), `${a.toString(16)} and ${b.toString(16)}`).toBeGreaterThanOrEqual(APART);
});
