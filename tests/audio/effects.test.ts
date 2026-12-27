import { expect, test } from 'vitest';
import { clipOf, kindsOf, NAMES, SOUNDS } from '../../src/audio/effects';

const clips = NAMES.flatMap((name) => Array.from({ length: kindsOf(name) }, (_, kind) => ({ name, kind, samples: clipOf(name, kind).samples, loop: clipOf(name, kind).loop })));

test('no clip clicks: each begins and ends in silence, and a loop goes on over its end as it does elsewhere', () => {
  for (const { name, kind, samples, loop } of clips) {
    const most = samples.reduce((a, v) => Math.max(a, Math.abs(v)), 0);
    expect(most, `${name} ${kind}`).toBeCloseTo(SOUNDS[name].peak, 5);
    if (loop) {
      const steps = samples.map((v, i) => Math.abs(v - samples.at(i - 1)!));
      const sorted = [...steps].sort((a, b) => a - b);
      expect(steps[0], name).toBeLessThanOrEqual(sorted[Math.floor(sorted.length * 0.999)]);
      continue;
    }
    expect(Math.abs(samples[0]), `${name} ${kind}`).toBeLessThan(0.001);
    expect(Math.abs(samples.at(-1)!), `${name} ${kind}`).toBeLessThan(0.001);
    // It has died away by itself: the fade at its end cuts off nothing that is loud.
    const tail = samples.subarray(-Math.round(0.02 * 44_100), -Math.round(0.012 * 44_100));
    expect(tail.reduce((a, v) => Math.max(a, Math.abs(v)), 0) / most, `${name} ${kind}`).toBeLessThan(0.06);
  }
});

test('those that come often differ from one time to the next', () => {
  for (const name of ['clink', 'tight', 'stepWren', 'stepBodkin', 'landWren', 'landBodkin'] as const) {
    expect(kindsOf(name)).toBeGreaterThan(2);
    expect(clipOf(name, 0).samples).not.toEqual(clipOf(name, 1).samples);
  }
});
