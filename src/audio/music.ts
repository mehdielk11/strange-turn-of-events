import type { Engine } from './engine';
import { CLIP_PITCHES, clipOf } from './effects';

/**
 * The music: a slow waltz for a music box, in D minor, made of notes that are written down here. A note is a step of the
 * scale: 0 is the D above middle C, 7 the D above that. It is followed by its length in eighths; null is a rest.
 */
export type Note = readonly [step: number | null, eighths: number];
/** `chord` is the step that its chord stands on, 0 to 6. */
export type Bar = { chord: number; notes: readonly Note[] };

/** Eighths in a bar. */
export const EIGHTHS = 6;
/** Seconds of an eighth: 76 quarters a minute. */
const EIGHTH = 60 / 76 / 2;

/** Half tones above D of each step. The seventh is a C, but a C sharp in the chord of A, which leads home. */
const SCALE = [0, 2, 3, 5, 7, 8, 10];
const HOME = 62;
const DOMINANT = 4;
export const IN_KEY: readonly number[] = [...SCALE, 11].map((half) => (HOME + half) % 12);

/** The place of a step within its octave. */
const degree = (step: number): number => ((step % 7) + 7) % 7;

/** The number of the note on a piano, as in MIDI: 69 is the A of 440 Hz. */
export function pitchOf(step: number, chord: number): number {
  const isLeading = chord === DOMINANT && degree(step) === 6;
  return HOME + 12 * Math.floor(step / 7) + SCALE[degree(step)] + (isLeading ? 1 : 0);
}

/** The steps of a chord. */
export const harmony = (chord: number): number[] => [chord, chord + 2, chord + 4].map(degree);

/** What a step and its mirror image add up to. With this the chord of D minor is its own image. */
const MIRROR = 11;

/** The bar upside down: what went up goes down. The chords turn with it, so it still sounds right. */
export const invert = ({ chord, notes }: Bar): Bar => ({
  chord: degree(-chord),
  notes: notes.map(([step, length]): Note => [step === null ? null : MIRROR - step, length]),
});

const bar = (chord: number, ...notes: Note[]): Bar => ({ chord, notes });
const rest = (chord: number): Bar => bar(chord, [null, 6]);
const [Dm, Edim, F, Gm, A, Bb, C] = [0, 1, 2, 3, 4, 5, 6];

export const SECTIONS = {
  tune: [
    bar(Dm, [4, 2], [7, 2], [8, 2]),
    bar(Dm, [9, 4], [8, 2]),
    bar(Gm, [7, 4], [5, 2]),
    bar(Dm, [4, 6]),
    bar(Bb, [5, 2], [7, 2], [9, 2]),
    bar(F, [11, 4], [9, 2]),
    bar(A, [8, 6]),
    rest(A),
    bar(Dm, [9, 2], [8, 2], [7, 2]),
    bar(Bb, [9, 4], [5, 2]),
    bar(Gm, [7, 3], [8, 1], [7, 2]),
    bar(C, [6, 4], [8, 2]),
    bar(F, [4, 2], [6, 2], [9, 2]),
    bar(A, [8, 4], [6, 2]),
    bar(Dm, [7, 6]),
    rest(Dm),
  ],
  far: [
    bar(Bb, [9, 6]),
    bar(Bb, [null, 2], [10, 2], [9, 2]),
    bar(F, [4, 6]),
    rest(F),
    bar(Gm, [10, 6]),
    bar(Gm, [null, 2], [11, 2], [10, 2]),
    bar(Dm, [9, 6]),
    rest(Dm),
    bar(Bb, [12, 4], [11, 2]),
    bar(C, [10, 4], [8, 2]),
    bar(F, [9, 4], [6, 2]),
    bar(Dm, [7, 4], [4, 2]),
    bar(Edim, [5, 2], [8, 2], [10, 2]),
    bar(A, [8, 3], [9, 1], [8, 2]),
    bar(Dm, [7, 6]),
    rest(Dm),
  ],
  clock: [
    bar(Dm, [7, 1], [9, 1], [11, 2], [null, 2]),
    bar(Dm, [7, 1], [9, 1], [11, 2], [null, 2]),
    bar(A, [6, 1], [8, 1], [11, 2], [null, 2]),
    rest(A),
    bar(Bb, [5, 1], [7, 1], [9, 2], [null, 2]),
    bar(Gm, [5, 1], [7, 1], [10, 2], [null, 2]),
    bar(A, [8, 2], [6, 2], [4, 2]),
    bar(Dm, [7, 6]),
  ],
  /** Hardly anything, so that ears can rest too. */
  breath: [rest(Dm), rest(Dm), rest(Bb), rest(Gm), rest(Dm), rest(A)],
  longBreath: [rest(Dm), rest(Dm), rest(Bb), rest(Bb), rest(Gm), rest(Gm), rest(Dm), rest(F), rest(Edim), rest(A)],
} satisfies Record<string, Bar[]>;

/** The order in which they come, over and over: about four minutes. */
export const FORM: readonly (keyof typeof SECTIONS)[] = ['tune', 'breath', 'far', 'longBreath', 'clock', 'clock', 'breath', 'tune', 'longBreath'];

/** All bars of one round, each with the number of the phrase of four that it is in. */
const ROUND = FORM.flatMap((name, s) => SECTIONS[name].map((bar, i) => ({ bar, section: name, phrase: s * 10 + Math.floor(i / 4) })));

/** `melody` and `bass` are always there; the others join in as things happen. */
export const LAYERS = ['melody', 'bass', 'tight', 'hang', 'exit'] as const;
export type Layer = (typeof LAYERS)[number];
/** `length` in eighths; `loud` from 0 to 1. */
export type Sounding = { layer: Layer; pitch: number; length: number; loud: number };

/** A number from 0 to 1 that looks like chance and is always the same for these. */
function chance(a: number, b: number): number {
  let n = Math.imul(a + 1, 0x9e3779b1) ^ Math.imul(b + 7, 0x85ebca6b);
  n = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d);
  return ((n ^ (n >>> 13)) >>> 0) / 2 ** 32;
}

/** Which notes begin in an eighth, counted from the start of the music. After the first round some phrases are left out. */
export function notesAt(eighth: number, on: { tight?: boolean; hang?: boolean; exit?: boolean }, upsideDown: boolean): Sounding[] {
  const n = Math.floor(eighth / EIGHTHS);
  const [round, at, beat] = [Math.floor(n / ROUND.length), n % ROUND.length, eighth % EIGHTHS];
  const { bar: written, section, phrase } = ROUND[at];
  const { chord, notes } = upsideDown ? invert(written) : written;
  const found: Sounding[] = [];
  const add = (layer: Layer, step: number, length: number, loud: number): void =>
    void found.push({ layer, pitch: pitchOf(step, chord), length, loud });

  if (round === 0 || chance(round, phrase) > 0.22) {
    let from = 0;
    for (const [step, length] of notes) {
      // Not every note is struck alike, as nobody's hand turns the handle quite evenly.
      if (from === beat && step !== null) add('melody', step, length, 0.75 + 0.15 * Number(beat === 0) + 0.1 * chance(round + 50, eighth));
      from += length;
    }
  }

  // The root, below middle C. In the long rests only every other bar.
  const isRest = section === 'breath' || section === 'longBreath';
  if (beat === 0 && (!isRest || at % 2 === 0)) add('bass', chord > 3 ? chord - 14 : chord - 7, 6, isRest ? 0.7 : 1);

  // Two notes on the second and third beat of each bar, in the middle: um-pah-pah.
  if (on.tight && (beat === 2 || beat === 4)) for (const step of close(chord, -3).slice(1)) add('tight', step, 1, beat === 2 ? 0.9 : 0.7);
  // Up and down through the chord, high up, like something that dangles.
  if (on.hang) {
    const [a, b, c] = close(chord, 8);
    add('hang', [a, b, c, c, b, a][(beat + 3 * (at % 2)) % 6], 1, beat % 2 === 0 ? 0.9 : 0.6);
  }
  // Two notes that swell, a third or a sixth apart.
  if (on.exit && beat === 0) for (const step of close(chord, 0).slice(at % 2, (at % 2) + 2)) add('exit', step, 6, 0.9);
  return found;
}

/** The three steps of a chord that come next from `lowest` on, upwards. */
const close = (chord: number, lowest: number): number[] =>
  harmony(chord)
    .map((step) => lowest + degree(step - lowest))
    .sort((a, b) => a - b);

/** What the heroes are up to, as far as the music minds. */
export type Mood = { tight: boolean; hang: boolean; exit: boolean };

/** Seconds that notes are handed over before they sound. More than any usual frame. */
const LOOK_AHEAD = 0.25;
/** Seconds that a mood lasts before the music joins in, and that it stays gone before the music lets go. */
const JOIN: Record<keyof Mood, number> = { tight: 0.5, hang: 0.4, exit: 0.6 };
const LET_GO = 3.5;

/** What each layer is played on, how loud, and which pitch its clip has. */
const VOICES = {
  melody: { clip: 'box', gain: 1 },
  bass: { clip: 'felt', gain: 0.95 },
  tight: { clip: 'pluck', gain: 0.5 },
  hang: { clip: 'dangle', gain: 0.3 },
  exit: { clip: 'swell', gain: 0.5 },
} as const;
/** Plays the music on an engine. It hands over notes in each frame, a little ahead, and keeps time by the engine's clock. */
export class Music {
  /** Whether the melody is upside down: for as long as the tower is. */
  upsideDown = false;
  /** The next eighth, and when it is due. */
  private eighth = 0;
  private due: number | null = null;
  /** For each mood, the seconds that it has been on, or below 0, off; and whether its layer plays. */
  private readonly felt = { tight: -LET_GO, hang: -LET_GO, exit: -LET_GO };
  private readonly plays: Mood = { tight: false, hang: false, exit: false };

  constructor(private readonly engine: Engine) {}

  /** Call every frame, with the seconds since the last. */
  frame(mood: Mood, dt: number): void {
    const { felt, plays, engine } = this;
    for (const key of ['tight', 'hang', 'exit'] as const) {
      felt[key] = mood[key] ? Math.max(0, felt[key]) + dt : Math.min(0, felt[key]) - dt;
      if (felt[key] >= JOIN[key]) plays[key] = true;
      else if (felt[key] <= -LET_GO) plays[key] = false;
    }
    const { now } = engine;
    // The first note comes after a breath. After a long halt the music goes on from where it was.
    if (this.due === null) this.due = now + 1;
    else if (this.due < now) this.due = now + 0.03;
    for (; this.due < now + LOOK_AHEAD; this.due += EIGHTH) this.play(this.eighth++, this.due);
  }

  private play(eighth: number, at: number): void {
    for (const { layer, pitch, loud } of notesAt(eighth, this.plays, this.upsideDown)) {
      const { clip, gain } = VOICES[layer];
      const pitches: readonly number[] = CLIP_PITCHES[clip];
      const nearest = pitches.reduce((a, b) => (Math.abs(b - pitch) < Math.abs(a - pitch) ? b : a));
      // A hair early or late, as a real one would be. High notes are a little to the right.
      const late = layer === 'bass' ? 0 : 0.012 * chance(eighth, pitch);
      this.engine.play(clipOf(clip, pitches.indexOf(nearest)), {
        bus: 'music',
        gain: gain * loud,
        rate: 2 ** ((pitch - nearest) / 12),
        pan: Math.max(-0.4, Math.min(0.4, (pitch - 70) / 40)),
        at: at + late,
        rank: 1,
      });
    }
  }
}
