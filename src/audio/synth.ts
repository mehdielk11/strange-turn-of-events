/** Samples a second in all clips. */
export const RATE = 44_100;

/** The same numbers from 0 to 1 every time, for the same seed. */
export function chances(seed: number): () => number {
  let a = Math.imul(seed + 1, 0x6d2b79f5);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

type Noise = {
  at?: number;
  /** Seconds in all, and of these, how long it swells. The rest it dies away. */
  length: number;
  swell?: number;
  /** The middle of what is let through, in Hz, at the beginning and at the end. */
  from: number;
  to?: number;
  /** How narrow: 0.5 is a rush, 10 nearly a note. */
  narrow?: number;
  /** Lets through all that is lower as well. */
  low?: boolean;
  loud: number;
};

/** Seconds over which the end of each clip is faded, so that it does not click. */
const FADE = 0.012;

/**
 * A piece of sound that is put together from struck partials and noise. All times are in seconds from its beginning. One
 * that is a `loop` has no beginning: what goes over its end goes on at its start.
 */
export class Sketch {
  readonly chance: () => number;
  private readonly data: Float32Array<ArrayBuffer>;

  constructor(
    seconds: number,
    seed: number,
    private readonly loop = false,
  ) {
    this.data = new Float32Array(Math.round(seconds * RATE));
    this.chance = chances(seed);
  }

  /** From `low` to `high`, by chance. */
  between(low: number, high: number): number {
    return low + (high - low) * this.chance();
  }

  /** One partial of something struck: a tone that dies away to a third within `fades` seconds. */
  strike(hz: number, loud: number, fades: number, at = 0): this {
    if (hz > RATE * 0.45) return this;
    const { data, loop } = this;
    const start = Math.round(at * RATE);
    const length = Math.ceil(fades * 7 * RATE);
    const end = loop ? start + Math.min(length, data.length) : Math.min(data.length, start + length);
    const turn = (2 * Math.PI * hz) / RATE;
    const keep = Math.exp(-1 / (fades * RATE));
    // y[n] = a y[n-1] - b y[n-2] is a sine that dies away.
    const [a, b] = [2 * keep * Math.cos(turn), keep * keep];
    let before = 0;
    let now = loud * keep * Math.sin(turn);
    for (let i = start + 1; i < end; i++) {
      data[loop ? i % data.length : i] += now;
      const next = a * now - b * before;
      before = now;
      now = next;
    }
    return this;
  }

  /** Several partials at once: each `[times hz, loudness, seconds]`. */
  strikes(hz: number, partials: readonly (readonly [number, number, number])[], loud = 1, at = 0): this {
    for (const [times, l, fades] of partials) this.strike(hz * times, l * loud, fades, at);
    return this;
  }

  /** A tone that glides. It swells for `swell` seconds and then dies away until `length`. `shake` is a tremble in Hz. */
  glide(from: number, to: number, loud: number, length: number, { at = 0, swell = 0.005, shake = 0, depth = 0.03 } = {}): this {
    const { data } = this;
    const start = Math.round(at * RATE);
    const n = Math.round(length * RATE);
    let phase = 0;
    for (let i = 0; i < n && start + i < data.length; i++) {
      const t = i / RATE;
      const hz = from * (to / from) ** (i / n) * (1 + (shake && depth * Math.sin(2 * Math.PI * shake * t)));
      phase += (2 * Math.PI * hz) / RATE;
      data[start + i] += loud * shape(t, length, swell) * Math.sin(phase);
    }
    return this;
  }

  /** A tone all through a loop. It must fit into that a whole number of times. */
  drone(hz: number, loud: number): this {
    const { data } = this;
    const turn = (2 * Math.PI * hz) / RATE;
    // As in `strike`, but nothing is lost.
    const a = 2 * Math.cos(turn);
    let [before, now] = [-Math.sin(turn), 0];
    for (let i = 0; i < data.length; i++) {
      data[i] += loud * now;
      const next = a * now - before;
      before = now;
      now = next;
    }
    return this;
  }

  /** Noise through a filter that may move. */
  noise({ at = 0, length, swell = 0.002, from, to = from, narrow = 0.8, low = false, loud }: Noise): this {
    const { data, loop, chance } = this;
    const start = Math.round(at * RATE);
    const n = Math.round(length * RATE);
    let [band, lower, g, h] = [0, 0, 0, 0];
    for (let i = 0; i < n && (loop || start + i < data.length); i++) {
      if (i % 32 === 0) {
        g = Math.tan((Math.PI * Math.min(from * (to / from) ** (i / n), RATE * 0.4)) / RATE);
        h = 1 / (1 + g * (g + 1 / narrow));
      }
      const high = (chance() * 2 - 1 - (1 / narrow + g) * band - lower) * h;
      const b = g * high + band;
      const l = g * b + lower;
      band = g * high + b;
      lower = g * b + l;
      data[loop ? (start + i) % data.length : start + i] += loud * shape(i / RATE, length, swell) * (low ? l : b / narrow);
    }
    return this;
  }

  /** The sound, with its loudest sample at `peak`. */
  done(peak: number): Float32Array<ArrayBuffer> {
    const { data, loop } = this;
    if (!loop) {
      // Without the slow drift that some of these leave.
      let [before, out] = [0, 0];
      for (let i = 0; i < data.length; i++) {
        out = 0.9965 * (out + data[i] - before);
        before = data[i];
        data[i] = out;
      }
      const fade = Math.min(data.length, Math.round(FADE * RATE));
      for (let i = 0; i < fade; i++) data[data.length - 1 - i] *= i / fade;
      for (let i = 0; i < 20; i++) data[i] *= i / 20;
    }
    let most = 1e-9;
    for (const v of data) most = Math.max(most, Math.abs(v));
    for (let i = 0; i < data.length; i++) data[i] *= peak / most;
    return data;
  }
}

/** Up for `swell` seconds and down until `length`, both rounded. */
const shape = (t: number, length: number, swell: number): number =>
  t < swell ? Math.sin((Math.PI / 2) * (t / swell)) ** 2 : ((length - t) / (length - swell)) ** 2;
