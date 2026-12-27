import { describe, expect, test } from 'vitest';
import { EIGHTHS, FORM, harmony, invert, IN_KEY, LAYERS, notesAt, pitchOf, SECTIONS, type Bar } from '../../src/audio/music';

const everyBar: [string, Bar][] = Object.entries(SECTIONS).flatMap(([name, bars]) => bars.map((bar, i): [string, Bar] => [`${name} ${i + 1}`, bar]));

test('every bar has the right length and every note is in the key', () => {
  for (const [name, bar] of everyBar) {
    for (const b of [bar, invert(bar)]) {
      expect(b.notes.reduce((sum, [, length]) => sum + length, 0), name).toBe(EIGHTHS);
      for (const [step] of b.notes) if (step !== null) expect(IN_KEY, name).toContain(pitchOf(step, b.chord) % 12);
    }
  }
});

test('inverting the melody twice gives the original', () => {
  for (const [name, bar] of everyBar) {
    expect(invert(invert(bar)), name).toEqual(bar);
    if (bar.notes.some(([step]) => step !== null)) expect(invert(bar).notes, name).not.toEqual(bar.notes);
  }
});

test('an inverted melody still fits its chords as often as before', () => {
  const fits = (bar: Bar): boolean[] => bar.notes.flatMap(([step]) => (step === null ? [] : [harmony(bar.chord).includes(((step % 7) + 7) % 7)]));
  for (const [name, bar] of everyBar) expect(fits(invert(bar)), name).toEqual(fits(bar));
});

describe('what sounds', () => {
  const pass = FORM.reduce((sum, name) => sum + SECTIONS[name].length, 0) * EIGHTHS;
  const all = (from: number, to: number, on: Partial<Record<(typeof LAYERS)[number], boolean>>, turned = false) =>
    Array.from({ length: to - from }, (_, i) => notesAt(from + i, on, turned)).flat();

  test('all layers stay in the key and within what a small speaker and ears like, either way up', () => {
    const on = { tight: true, hang: true, exit: true };
    for (const turned of [false, true]) {
      for (const { pitch } of all(0, pass, on, turned)) {
        expect(IN_KEY).toContain(pitch % 12);
        expect(pitch).toBeGreaterThanOrEqual(38);
        expect(pitch).toBeLessThanOrEqual(93);
      }
    }
  });

  test('a layer adds its own notes and leaves the others alone', () => {
    const plain = all(0, pass, {});
    for (const layer of ['tight', 'hang', 'exit'] as const) {
      const more = all(0, pass, { [layer]: true });
      expect(more.filter((n) => n.layer !== layer)).toEqual(plain);
      expect(more.length).toBeGreaterThan(plain.length + 50);
    }
  });

  test('it rests: the melody is silent for a third of the time, and no two rounds are the same', () => {
    const sung = (round: number) => all(round * pass, (round + 1) * pass, {}).filter((n) => n.layer === 'melody');
    const held = sung(0).reduce((sum, n) => sum + n.length, 0);
    expect(held / pass).toBeLessThan(0.67);
    expect(held / pass).toBeGreaterThan(0.3);
    expect(sung(1)).not.toEqual(sung(0));
    expect(sung(2)).not.toEqual(sung(1));
  });
});
