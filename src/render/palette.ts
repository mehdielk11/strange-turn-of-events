/**
 * The colours of the night. Lightness (CIELAB L) keeps things apart, also for those who see no colours: the stone is ink,
 * at about 5, what is behind it lies between 30 and 41, the heroes are near 66 and the chain above 90. A new colour for any
 * of these has to pass `palette.test.ts`.
 */
export const COLOR = {
  /** What is under and around everything: outlines, the inside of the stone. */
  ink: 0x0b1019,
  /** Single stones near the edges of the ink. */
  brick: 0x1f2a38,
  back: 0x101722,
  wren: 0xf08a35,
  wrenDeep: 0xc25a22,
  wrenLight: 0xffbe63,
  skin: 0xffdfb8,
  hair: 0x8c3a1e,
  bodkin: 0x5fa5ea,
  bodkinDeep: 0x2f6cb0,
  bodkinLight: 0xb4dcff,
  iron: 0x434d60,
  plume: 0xf3f1e4,
  light: 0xfff6df,
  chain: 0xffe9bf,
  tight: 0xeafaff,
  lamp: 0xffc766,
  /** What lanterns pour out: added to what is there. */
  glow: 0xffa63d,
  moss: 0x4c7a4a,
  mossDeep: 0x24443a,
  ghost: 0xb7f0e0,
  wood: 0x6f4a32,
  woodLight: 0xd9a26b,
  bronze: 0xc98a3a,
  bronzeDeep: 0x6b431f,
  bronzeLight: 0xffdc8a,
  danger: 0xff6b5e,
};

/** The hour and the weather of a room: what lies behind everything. */
export type Mood = {
  /** The sky, from the top to the horizon. */
  sky: [number, number, number];
  /** Roofs far away. */
  town: number;
  /** The inside of the tower's wall, at its lightest. */
  wall: number;
  /** The light on upper edges of stone. */
  rim: number;
  moon: number;
};

/** The wall is painted in greys from this much of its colour up to all of it. */
export const WALL_DARKEST = 0.86;

const MOODS = {
  dusk: { sky: [0x4a4a78, 0x744a6e, 0x8c4b50], town: 0x54405f, wall: 0x5d5068, rim: 0xd9b7b0, moon: 0xffe6bd },
  petrol: { sky: [0x1d5468, 0x2a6473, 0x3a6468], town: 0x23505c, wall: 0x2d5a66, rim: 0xa9d6d2, moon: 0xfff0c4 },
  moss: { sky: [0x2b5a52, 0x47684f, 0x605c40], town: 0x31544a, wall: 0x3f5b4b, rim: 0xc2d8a6, moon: 0xf7f2c0 },
  midnight: { sky: [0x35508c, 0x3a588c, 0x466080], town: 0x35497c, wall: 0x42518a, rim: 0xb0c4f2, moon: 0xf4f4e2 },
  dawn: { sky: [0x4b5688, 0x744a72, 0x8e4745], town: 0x5d4a70, wall: 0x6a4f6c, rim: 0xf2c1ae, moon: 0xffe0c8 },
} satisfies Record<string, Mood>;
export const moods: Record<string, Mood> = MOODS;

/** The chapter goes from dusk to dawn. A room that is not named here gets an hour by its name, always the same. */
const HOURS: Record<string, keyof typeof MOODS> = {
  'The Snap': 'petrol',
  'First Steps': 'midnight',
  'Rotten Floors': 'moss',
  'Ghost Stairs': 'dusk',
  'Try-out: the bell': 'dawn',
};

export function moodOf(name: string): Mood {
  const all = Object.values(MOODS);
  return HOURS[name] ? MOODS[HOURS[name]] : all[seedOf(name) % all.length];
}

export const seedOf = (words: string): number => [...words].reduce((n, c) => (Math.imul(n, 31) + c.charCodeAt(0)) >>> 0, 7);

/** The colour that lies `share` of the way from `a` to `b`. */
export function mix(a: number, b: number, share: number): number {
  const part = (shift: number): number => {
    const from = (a >> shift) & 255;
    return Math.round(from + (((b >> shift) & 255) - from) * share) << shift;
  };
  return part(16) | part(8) | part(0);
}

/** For the canvas. */
export const css = (color: number, alpha = 1): string => `rgb(${color >> 16} ${(color >> 8) & 255} ${color & 255} / ${alpha})`;

/** How light a colour looks: L of CIELAB, from 0 to 100. */
export function lightness(color: number): number {
  const [r, g, b] = [16, 8, 0].map((shift) => {
    const v = ((color >> shift) & 255) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return y > 216 / 24389 ? 116 * Math.cbrt(y) - 16 : (y * 24389) / 27;
}

/** Numbers from 0 to 1, the same in every window. */
export function noiseFrom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return (s >>> 16) / 65536;
  };
}
