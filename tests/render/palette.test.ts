import { existsSync } from 'node:fs';
import { expect, test } from 'vitest';
import { BACKDROP_TONES, HERO_TONES } from '../../src/render/heroAtlas';
import { COLOR, lightness, mix, moodOf, moods, tinted } from '../../src/render/palette';

const APART = 25;
/** The darkest that a stone along an edge gets: see `masonry`. */
const EDGE_DARKEST = 0.86;

const apart = (a: number, b: number): number => Math.abs(lightness(a) - lightness(b));

test('lightness is that of CIELAB', () => {
  expect(lightness(0xffffff)).toBeCloseTo(100);
  expect(lightness(0)).toBe(0);
  expect(lightness(0x777777)).toBeCloseTo(50, 0);
});

test.each(Object.entries(moods))('heroes, chain and floor stand out from the backdrop: %s', (_, { picture, tint, sky, stone, rim }) => {
  const things = { floor: mix(COLOR.ink, stone, EDGE_DARKEST), rim, ...HERO_TONES, chain: COLOR.chain, 'tight chain': COLOR.tight };
  // Of the painting: what is usual in it. The few lighter spots are windows, and there the light round the heroes helps.
  for (const back of [tinted(BACKDROP_TONES[picture][0], tint), ...(picture === 'dawn' ? [] : sky)]) {
    for (const [name, color] of Object.entries(things)) {
      expect(apart(color, back), `${name} at ${lightness(color).toFixed(1)}, backdrop at ${lightness(back).toFixed(1)}`).toBeGreaterThanOrEqual(APART);
    }
  }
  // Three quarters of it leave the chain and the edge that can be stood on clear by far.
  const bright = tinted(BACKDROP_TONES[picture][1], tint);
  for (const color of [rim, COLOR.chain, COLOR.tight]) expect(apart(color, bright)).toBeGreaterThanOrEqual(40);
});

test('heroes, chain and floor stand out from each other where they meet', () => {
  // All of them have a line of ink around them, so that is what they meet in; the chain lies on heroes and on stone.
  for (const color of [...Object.values(HERO_TONES), COLOR.chain, COLOR.tight]) expect(apart(color, COLOR.ink)).toBeGreaterThanOrEqual(APART);
  for (const color of [...Object.values(HERO_TONES), ...Object.values(moods).map((m) => m.stone)]) {
    expect(apart(color, COLOR.chain)).toBeGreaterThanOrEqual(APART);
  }
});

test('every room has a painting that is there', () => {
  for (const name of ['The Snap', 'Rotten Floors', 'somewhere new']) expect(existsSync(`public/art/${moodOf(name).picture}.webp`)).toBe(true);
  for (const { picture } of Object.values(moods)) expect(existsSync(`public/art/${picture}.webp`)).toBe(true);
});
