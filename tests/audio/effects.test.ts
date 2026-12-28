import { existsSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { clipOf, cutUp, kindsOf, NAMES, RATE, SOUNDS } from '../../src/audio/effects';

const ends = Math.max(...NAMES.flatMap((name) => SOUNDS[name].at.map(([from, seconds]) => from + seconds)));

test('without the recording there is no clip, and no fault', () => {
  expect(clipOf('ring')).toBeNull();
});

test('each clip has its loudness, and begins and ends in silence unless it is a loop', () => {
  cutUp(new Float32Array(Math.ceil(ends * RATE) + 1).map((_, i) => Math.sin(i / 9)));
  for (const name of NAMES) {
    for (let kind = 0; kind < kindsOf(name); kind++) {
      const { samples, loop } = clipOf(name, kind)!;
      expect(samples.length / RATE).toBeCloseTo(SOUNDS[name].at[kind][1], 3);
      expect(samples.reduce((a, v) => Math.max(a, Math.abs(v)), 0), name).toBeCloseTo(SOUNDS[name].peak, 2);
      if (loop) continue;
      expect(Math.abs(samples[0]), name).toBeLessThan(0.001);
      expect(Math.abs(samples.at(-1)!), name).toBeLessThan(0.001);
    }
  }
});

test('those that come often differ from one time to the next', () => {
  for (const name of ['clink', 'tight', 'stepWren', 'stepBodkin', 'landWren', 'landBodkin'] as const) expect(kindsOf(name)).toBeGreaterThan(2);
});

test('no sound is calculated: all of them come from the recording', () => {
  expect(existsSync('src/audio/synth.ts')).toBe(false);
  expect(readFileSync('src/audio/sounds.ogg').subarray(0, 4).toString()).toBe('OggS');
  for (const file of ['engine', 'sound', 'effects']) expect(readFileSync(`src/audio/${file}.ts`, 'utf8')).not.toMatch(/Oscillator|Sketch/);
});
