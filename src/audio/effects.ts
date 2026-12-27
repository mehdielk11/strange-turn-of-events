import { RATE, Sketch } from './synth';

/** The pitches, as in MIDI, that the clips of the music are made in. Others are the nearest of these, played faster or slower. */
export const CLIP_PITCHES = { box: [62, 67, 72, 77, 82, 87], dangle: [77, 82, 87], felt: [43, 50, 57], pluck: [57, 62, 67], swell: [62, 67, 72] } as const;

/**
 * Every sound in the game, as a recipe. `make` gets a sketch of that many seconds to draw on, and which of its `kinds`
 * to draw; `peak` is how loud the loudest moment is. Those with several kinds take turns, so that nothing that comes
 * often is quite the same twice.
 */
type Recipe = { seconds: number; peak: number; kinds?: number; loop?: true; make(s: Sketch, kind: number): void };

const hz = (pitch: number): number => 440 * 2 ** ((pitch - 69) / 12);

/** One link of iron against another. `size` 1 is a link of the chain; larger ones are lower and ring longer. */
function clank(s: Sketch, at: number, loud: number, size = 1): void {
  const base = s.between(1500, 2100) / size;
  for (const [times, l, fades] of [[1, 0.8, 0.05], [1.51, 1, 0.045], [2.33, 0.7, 0.03], [3.13, 0.45, 0.02], [4.2, 0.25, 0.012]]) {
    s.strike(base * times * s.between(0.97, 1.03), loud * l * s.between(0.6, 1), fades * size, at);
  }
  s.noise({ at, length: 0.006 * size, from: 4000 / size, loud: loud * 0.6 });
}

/** Something soft and heavy that comes to rest: the lower, the bigger. Its upper tones are for small speakers. */
function thump(s: Sketch, at: number, low: number, loud: number, length: number): void {
  s.glide(low * 1.9, low, loud, length, { at, swell: 0.003 });
  s.glide(low * 3.6, low * 2, loud * 0.45, length * 0.6, { at, swell: 0.002 });
  s.noise({ at, length: length * 0.35, from: low * 6, to: low * 2, low: true, loud: loud * 0.7 });
}

/** The plates of a suit of armour, all a little after each other. */
function rattle(s: Sketch, at: number, plates: number, over: number, loud: number): void {
  for (let i = 0; i < plates; i++) clank(s, at + over * (i / plates) + s.between(0, over / plates), loud * (1 - (0.7 * i) / plates) * s.between(0.6, 1), s.between(1.5, 2.8));
}

/** A tine of a music box. */
const TINE = [[1, 1, 0.55], [2, 0.16, 0.3], [3, 0.05, 0.16], [6.27, 0.09, 0.045], [9.1, 0.02, 0.02]] as const;
/** A great bell. Its third is a minor one, as in all church bells. */
const BELL = [[0.5, 0.55, 1.7], [1, 0.8, 1.15], [1.2, 0.75, 0.95], [1.5, 0.35, 0.7], [2, 1, 0.8], [2.51, 0.35, 0.4], [3.01, 0.45, 0.35], [4.1, 0.3, 0.2], [5.4, 0.18, 0.1], [6.8, 0.1, 0.06]] as const;
/** Glass that is lit from inside. */
const GLASS = [[1, 1, 0.45], [2.003, 0.35, 0.3], [2.76, 0.18, 0.2], [5.4, 0.06, 0.06]] as const;

/** Where a voice has its strongest tones, by vowel: a, o, e, u, i. */
const VOWELS = [[750, 1200, 2500], [480, 850, 2400], [480, 1800, 2500], [340, 750, 2300], [310, 2200, 2900]];

/** A syllable that is no word: a throat that beats, heard through a mouth. */
function syllable(s: Sketch, kind: number, pitch: number, mouth: number, isInArmour: boolean): void {
  const length = s.between(0.11, 0.16);
  const [vowel, next] = [VOWELS[kind % VOWELS.length], VOWELS[(kind * 2 + 1) % VOWELS.length]];
  const [rise, high] = [s.between(-0.14, 0.12), pitch * s.between(0.94, 1.1)];
  for (let t = 0.004; t < length; ) {
    const share = t / length;
    const loud = Math.min(1, t / 0.022) * Math.min(1, (length - t) / 0.05);
    [1, 0.5, 0.2].forEach((l, f) => s.strike(mouth * (vowel[f] + (next[f] - vowel[f]) * share * 0.6), l * loud, [0.004, 0.003, 0.002][f], t));
    s.strike(high, 0.35 * loud, 0.006, t);
    // His helmet rings along.
    if (isInArmour) s.strike(1130, 0.1 * loud, 0.02, t);
    t += 1 / (high * (1 + rise * share) * s.between(0.985, 1.015));
  }
}

const recipes = {
  // The chain.
  clink: {
    seconds: 0.24,
    peak: 0.34,
    kinds: 8,
    make(s) {
      clank(s, 0, 1);
      if (s.chance() < 0.6) clank(s, s.between(0.018, 0.05), s.between(0.25, 0.55));
    },
  },
  /** Iron that is pulled slowly: it sticks and gives, fifty times a second, in groans. */
  creak: {
    seconds: 3,
    peak: 0.42,
    loop: true,
    make(s) {
      for (let t = 0; t < 3; ) {
        const groan = Math.max(0, Math.sin(2 * Math.PI * (t / 3) * 2) * 0.55 + Math.sin(2 * Math.PI * (t / 3) * 5 + 1) * 0.45);
        const loud = (0.12 + groan) * s.between(0.55, 1);
        for (const [f, l, fades] of [[410, 1, 0.009], [790, 0.75, 0.007], [1370, 0.5, 0.005], [2150, 0.28, 0.003]]) s.strike(f * s.between(0.985, 1.015), loud * l, fades, t);
        t += s.between(0.85, 1.15) / (44 + 26 * groan);
      }
    },
  },
  /** It catches: a crack, a blow that goes through both, and the links that settle. */
  tight: {
    seconds: 0.55,
    peak: 0.95,
    kinds: 4,
    make(s) {
      thump(s, 0, 74, 0.85, 0.24);
      s.noise({ length: 0.02, from: 2600, narrow: 0.6, loud: 1 });
      for (const f of [523, 811, 1187, 1730, 2390, 3370]) s.strike(f * s.between(0.96, 1.04), s.between(0.25, 0.5), 0.07 + 40 / f, 0);
      for (let i = 0; i < 6; i++) clank(s, 0.03 + 0.045 * i * s.between(0.8, 1.3), 0.4 * 0.72 ** i, s.between(1, 1.5));
    },
  },
  /** The same, when it hardly runs out. */
  tightSoft: {
    seconds: 0.32,
    peak: 0.5,
    kinds: 3,
    make(s) {
      thump(s, 0, 95, 0.5, 0.14);
      for (const f of [640, 930, 1420, 2100]) s.strike(f * s.between(0.96, 1.04), s.between(0.25, 0.45), 0.05, 0);
      for (let i = 0; i < 3; i++) clank(s, 0.02 + 0.05 * i * s.between(0.8, 1.3), 0.35 * 0.6 ** i);
    },
  },
  slack: {
    seconds: 0.5,
    peak: 0.3,
    kinds: 3,
    make(s) {
      for (let i = 0, t = 0; i < 6; i++, t += s.between(0.03, 0.075)) clank(s, t, 0.9 * 0.75 ** i, 0.9 + 0.08 * i);
    },
  },
  /** The chain is there for the first time: cuffs fall shut, one after the other, and the spell that did it goes up in sparks. */
  snap: {
    seconds: 2.4,
    peak: 0.95,
    make(s) {
      s.noise({ length: 0.28, swell: 0.26, from: 500, to: 3500, narrow: 1.5, loud: 0.5 });
      for (const at of [0.27, 0.43]) {
        thump(s, at, 68, 0.9, 0.28);
        s.noise({ at, length: 0.02, from: 2400, narrow: 0.6, loud: 0.9 });
        for (const f of [467, 740, 1244, 1865, 2790]) s.strike(f * s.between(0.98, 1.02), 0.35, 0.16, at);
      }
      for (let i = 0; i < 9; i++) clank(s, 0.47 + 0.05 * i, 0.4 * 0.8 ** i, 1.2);
      [74, 77, 81, 86, 89, 93, 98].forEach((p, i) => s.strikes(hz(p), GLASS, 0.17, 0.62 + 0.075 * i));
    },
  },

  // Feet and hands. Wren is leather and cloth, Bodkin is iron.
  stepWren: {
    seconds: 0.14,
    peak: 0.15,
    kinds: 5,
    make(s) {
      thump(s, 0, s.between(150, 185), 0.6, 0.05);
      s.noise({ at: 0.008, length: 0.06, from: s.between(900, 1500), loud: 0.5 });
    },
  },
  stepBodkin: {
    seconds: 0.38,
    peak: 0.19,
    kinds: 5,
    make(s) {
      thump(s, 0, s.between(105, 125), 0.8, 0.07);
      clank(s, 0.004, 0.4, s.between(2, 2.6));
      if (s.chance() < 0.7) clank(s, s.between(0.04, 0.08), 0.18, 1.6);
    },
  },
  jumpWren: {
    seconds: 0.26,
    peak: 0.26,
    kinds: 3,
    make(s) {
      s.noise({ length: 0.2, swell: 0.05, from: 500, to: 1900, narrow: 1.3, loud: 1 });
      s.glide(s.between(230, 260), s.between(430, 480), 0.4, 0.13);
    },
  },
  jumpBodkin: {
    seconds: 0.5,
    peak: 0.3,
    kinds: 3,
    make(s) {
      s.noise({ length: 0.18, swell: 0.05, from: 320, to: 1100, narrow: 1.3, loud: 0.8 });
      s.glide(s.between(115, 130), s.between(200, 230), 0.5, 0.13);
      rattle(s, 0.01, 4, 0.16, 0.4);
    },
  },
  landWren: {
    seconds: 0.32,
    peak: 0.62,
    kinds: 4,
    make(s) {
      thump(s, 0, s.between(105, 120), 1, 0.15);
      s.noise({ at: 0.012, length: 0.16, from: 1500, to: 600, loud: 0.95 });
    },
  },
  landBodkin: {
    seconds: 0.75,
    peak: 0.78,
    kinds: 4,
    make(s) {
      thump(s, 0, s.between(74, 86), 1.1, 0.2);
      rattle(s, 0.006, 9, 0.3, 0.42);
    },
  },
  /** Heavy comes down: the floor hears it too. */
  thud: {
    seconds: 1.3,
    peak: 0.95,
    kinds: 2,
    make(s) {
      thump(s, 0, 48, 1.3, 0.5);
      thump(s, 0.004, 96, 1, 0.26);
      thump(s, 0.01, 190, 0.6, 0.12);
      s.noise({ at: 0.03, length: 0.9, swell: 0.04, from: 260, to: 90, low: true, loud: 0.5 });
      rattle(s, 0.012, 11, 0.45, 0.6);
      for (let i = 0; i < 9; i++) s.noise({ at: s.between(0.15, 0.85), length: 0.03, from: s.between(700, 2200), narrow: 2, loud: 0.12 });
    },
  },
  brace: {
    seconds: 0.38,
    peak: 0.42,
    kinds: 3,
    make(s) {
      thump(s, 0, 125, 0.8, 0.09);
      for (let i = 0; i < 4; i++) clank(s, 0.035 + 0.022 * i, 0.4 * 0.8 ** i, 1.3);
    },
  },
  /** The links run through a hand, faster and faster, and pull. */
  tug: {
    seconds: 0.5,
    peak: 0.6,
    kinds: 3,
    make(s) {
      for (let i = 0; i < 7; i++) clank(s, 0.15 * (1 - (1 - i / 7) ** 1.7), 0.25 + 0.06 * i, 1.5 - 0.07 * i);
      thump(s, 0.15, 135, 0.7, 0.11);
      s.noise({ length: 0.17, swell: 0.14, from: 600, to: 2200, narrow: 1.5, loud: 0.35 });
    },
  },
  grab: {
    seconds: 0.2,
    peak: 0.36,
    kinds: 3,
    make(s) {
      thump(s, 0, 210, 0.7, 0.05);
      s.noise({ length: 0.05, from: 1900, loud: 0.7 });
      s.noise({ at: 0.04, length: 0.12, swell: 0.02, from: 2400, to: 1500, narrow: 1.5, loud: 0.35 });
    },
  },
  slip: {
    seconds: 0.75,
    peak: 0.34,
    kinds: 2,
    make(s) {
      s.noise({ length: 0.7, swell: 0.08, from: 2300, to: 700, narrow: 2.2, loud: 1 });
      s.glide(610, 330, 0.16, 0.6, { swell: 0.06, shake: 21, depth: 0.05 });
    },
  },
  /** He takes on weight: everything in him sinks and shuts. */
  heavy: {
    seconds: 0.95,
    peak: 0.55,
    make(s) {
      s.glide(230, 62, 0.8, 0.5, { swell: 0.05 });
      s.glide(460, 125, 0.4, 0.42, { swell: 0.05 });
      for (let i = 0; i < 5; i++) clank(s, 0.05 + 0.075 * i, 0.35, 1.8 + 0.35 * i);
      thump(s, 0.42, 70, 0.8, 0.22);
    },
  },
  glow: {
    seconds: 2.2,
    peak: 0.3,
    make(s) {
      s.noise({ length: 0.4, swell: 0.12, from: 900, to: 3800, narrow: 2, loud: 0.3 });
      [69, 74, 81].forEach((p, i) => s.strikes(hz(p), GLASS, 0.8, 0.03 + 0.07 * i));
    },
  },
  /** The lantern while it is up: an open fifth that beats slowly. All its tones fit into its length a whole number of times. */
  hum: {
    seconds: 4,
    peak: 0.2,
    loop: true,
    make(s) {
      for (const [f, l] of [[220, 1], [220.5, 0.8], [293.5, 0.6], [293.75, 0.5], [440.25, 0.35], [587, 0.2], [880.5, 0.08]]) s.drone(f, l);
    },
  },

  // The tower.
  /** A crack that runs through the floor while Heavy stands on it. */
  crackle: {
    seconds: 0.16,
    peak: 0.4,
    kinds: 6,
    make(s) {
      for (let i = 0, t = 0; i < 3; i++, t += s.between(0.012, 0.04)) {
        s.strike(s.between(330, 620), 0.8, 0.012, t);
        s.noise({ at: t, length: 0.012, from: s.between(1200, 2800), narrow: 1.5, loud: 1 });
      }
    },
  },
  crack: {
    seconds: 1.7,
    peak: 0.9,
    make(s) {
      for (const at of [0, 0.05, 0.13]) {
        s.noise({ at, length: 0.05, from: s.between(900, 1600), narrow: 0.7, loud: 1 });
        for (const f of [190, 340, 560]) s.strike(f * s.between(0.9, 1.1), 0.6, 0.03, at);
      }
      thump(s, 0.02, 60, 0.9, 0.4);
      s.noise({ at: 0.1, length: 1.1, swell: 0.08, from: 700, to: 140, low: true, loud: 0.5 });
      for (let i = 0; i < 22; i++) {
        const t = 0.2 + 1.2 * s.chance() ** 1.5;
        s.strike(s.between(260, 900), 0.4 * (1.6 - t), 0.014, t);
        s.noise({ at: t, length: 0.02, from: s.between(800, 2500), narrow: 2, loud: 0.3 * (1.6 - t) });
      }
    },
  },
  /** One for each step of a chord, as several may turn solid at once. */
  ghost: {
    seconds: 2.1,
    peak: 0.34,
    kinds: 4,
    make(s, kind) {
      const f = hz([74, 81, 77, 86][kind]);
      s.glide(f, f, 0.35, 0.5, { swell: 0.09, shake: 6, depth: 0.006 });
      s.strikes(f, GLASS, 0.9, 0.05);
      s.strikes(f * 1.004, GLASS, 0.5, 0.11);
    },
  },
  ring: {
    seconds: 5.5,
    peak: 0.95,
    make(s) {
      s.strikes(hz(57), BELL, 1);
      // Two halves that are not quite alike make it waver.
      s.strikes(hz(57) * 1.0035, BELL, 0.4);
      s.noise({ length: 0.03, from: 1500, loud: 0.7 });
    },
  },
  push: { seconds: 0.3, peak: 0.26, make: (s) => void s.strikes(hz(81), [[1, 1, 0.05], [2.8, 0.3, 0.02]]).noise({ length: 0.008, from: 2500, loud: 0.3 }) },
  /** The tower leans, groans, and goes over. Four seconds, loudest where it lands. */
  topple: {
    seconds: 5,
    peak: 0.95,
    make(s) {
      s.noise({ length: 4.6, swell: 2.6, from: 55, to: 130, low: true, loud: 1.6 });
      s.noise({ length: 3.6, swell: 2.8, from: 160, to: 420, narrow: 1.2, loud: 0.45 });
      for (let i = 0; i < 5; i++) s.glide(s.between(140, 200), s.between(75, 100), 0.2, 0.9, { at: 0.25 + 0.5 * i, swell: 0.35, shake: 27, depth: 0.12 });
      for (let i = 0; i < 26; i++) s.noise({ at: 0.6 + 2.6 * s.chance(), length: 0.04, from: s.between(500, 2200), narrow: 2, loud: 0.25 });
      thump(s, 2.85, 44, 1.6, 0.9);
      for (let i = 0; i < 24; i++) {
        const t = 2.9 + 1.6 * s.chance() ** 1.6;
        s.strike(s.between(220, 900), 0.3 * (4.8 - t), 0.015, t);
      }
    },
  },

  // Coming and going.
  fall: {
    seconds: 1,
    peak: 0.26,
    kinds: 2,
    make: (s, kind) => void s.glide(kind ? 520 : 780, kind ? 130 : 200, 1, 0.9, { swell: 0.04, shake: 7, depth: 0.02 }),
  },
  back: {
    seconds: 1.6,
    peak: 0.28,
    kinds: 2,
    make(s, kind) {
      s.glide(kind ? 170 : 260, kind ? 420 : 640, 0.6, 0.1);
      s.strikes(hz(kind ? 69 : 74), TINE, 0.5, 0.07);
    },
  },
  room: {
    seconds: 2.6,
    peak: 0.5,
    make: (s) => [62, 69, 74, 77, 81].forEach((p, i) => s.strikes(hz(p), TINE, i === 4 ? 1 : 0.75, 0.11 * i)),
  },
  /** The same, but it goes on and ends in major. */
  finished: {
    seconds: 5,
    peak: 0.7,
    make(s) {
      [62, 69, 74, 77, 81, 82, 79, 76, 73].forEach((p, i) => s.strikes(hz(p), TINE, 0.75, 0.16 * i));
      [50, 57, 62, 69, 74, 78, 86].forEach((p, i) => s.strikes(hz(p), TINE, 0.9, 1.62 + 0.045 * i));
      s.strikes(hz(50), BELL, 0.4, 1.62);
    },
  },

  // What they say, one syllable at a time, and what players tell each other.
  mumbleWren: { seconds: 0.2, peak: 0.36, kinds: 8, make: (s, kind) => syllable(s, kind, 285, 1.18, false) },
  mumbleBodkin: { seconds: 0.22, peak: 0.42, kinds: 8, make: (s, kind) => syllable(s, kind, 122, 0.95, true) },
  /** Three, two, one, now: the last one is an octave up. */
  count: { seconds: 1.6, peak: 0.42, kinds: 2, make: (s, kind) => void s.strikes(hz(kind ? 81 : 69), TINE, 1).noise({ length: 0.01, from: 2000, loud: 0.3 }) },
  emote: {
    seconds: 1.3,
    peak: 0.32,
    kinds: 4,
    make(s, kind) {
      s.glide(300, [620, 760, 520, 900][kind], 0.7, 0.07);
      s.strikes(hz([74, 77, 69, 81][kind]), TINE.map(([times, l, fades]) => [times, l, fades * 0.6] as const), 0.6, 0.05);
    },
  },

  // The music's instruments. One of each kind for some pitches; those between are played faster or slower.
  box: { seconds: 2.4, peak: 0.3, kinds: CLIP_PITCHES.box.length, make: (s, kind) => void s.strikes(hz(CLIP_PITCHES.box[kind]), TINE.map(([times, l, fades]) => [times, l, fades] as const)) },
  /** The same, but its tines are held short. */
  dangle: {
    seconds: 0.9,
    peak: 0.3,
    kinds: CLIP_PITCHES.dangle.length,
    make: (s, kind) => void s.strikes(hz(CLIP_PITCHES.dangle[kind]), TINE.map(([times, l, fades]) => [times, l, fades * 0.35] as const)),
  },
  /** A low string behind felt. */
  felt: {
    seconds: 2.3,
    peak: 0.3,
    kinds: CLIP_PITCHES.felt.length,
    make: (s, kind) => void s.strikes(hz(CLIP_PITCHES.felt[kind]), [[1, 1, 0.5], [2, 0.5, 0.45], [3, 0.22, 0.3], [4, 0.08, 0.2]]),
  },
  pluck: {
    seconds: 0.8,
    peak: 0.25,
    kinds: CLIP_PITCHES.pluck.length,
    make: (s, kind) => void s.strikes(hz(CLIP_PITCHES.pluck[kind]), [[1, 1, 0.13], [2, 0.4, 0.09], [3, 0.2, 0.05], [5, 0.06, 0.03]]),
  },
  swell: {
    seconds: 3.2,
    peak: 0.25,
    kinds: CLIP_PITCHES.swell.length,
    make(s, kind) {
      const f = hz(CLIP_PITCHES.swell[kind]);
      for (const [times, l] of [[1, 1], [1.003, 0.7], [2.001, 0.3], [2.997, 0.1]]) s.glide(f * times, f * times, l, 3.1, { swell: 1.3 });
    },
  },
} satisfies Record<string, Recipe>;

export type SoundName = keyof typeof recipes;
export const SOUNDS: Readonly<Record<SoundName, Recipe>> = recipes;
export const NAMES = Object.keys(recipes) as SoundName[];
export const kindsOf = (name: SoundName): number => SOUNDS[name].kinds ?? 1;

export type Clip = { samples: Float32Array<ArrayBuffer>; loop: boolean };
const made = new Map<string, Clip>();

/** The sound, made when it is first asked for. */
export function clipOf(name: SoundName, kind = 0): Clip {
  const key = `${name} ${kind}`;
  let clip = made.get(key);
  if (!clip) {
    const { seconds, peak, loop = false, make } = SOUNDS[name];
    const sketch = new Sketch(seconds, NAMES.indexOf(name) * 100 + kind, loop);
    make(sketch, kind);
    clip = { samples: sketch.done(peak), loop };
    made.set(key, clip);
  }
  return clip;
}

/** Longest time, in ms, that sounds are made in one go. */
const AT_ONCE = 6;
let making: Promise<void> | undefined;

/** Makes all of them, a few at a time, so that the page stays quick. Then none has to be made in the middle of play. */
export function makeSounds(): Promise<void> {
  return (making ??= (async () => {
    let since = performance.now();
    for (const name of NAMES) {
      for (let kind = 0; kind < kindsOf(name); kind++) {
        clipOf(name, kind);
        if (performance.now() - since < AT_ONCE) continue;
        await new Promise((resolve) => setTimeout(resolve));
        since = performance.now();
      }
    }
  })());
}

/** Seconds that a clip takes. */
export const secondsOf = ({ samples }: Clip): number => samples.length / RATE;
