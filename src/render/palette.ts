/**
 * The colours of the night. Lightness (CIELAB L) keeps things apart, also for those who see no colours: the painted
 * backdrops are dark, the stones along every edge are at least 25 lighter than those, so are the heroes, and the chain is
 * the lightest of all. A new colour for any of these has to pass `palette.test.ts`.
 */
export const COLOR = {
  /** Outlines, and the inside of the stone. */
  ink: 0x0b1019,
  back: 0x0b1019,
  /** The heroes' names. */
  wren: 0xff9a47,
  bodkin: 0x9cc8ee,
  light: 0xfff6df,
  chain: 0xffe9bf,
  tight: 0xeafaff,
  lamp: 0xffc766,
  /** What lanterns pour out: added to what is there. */
  glow: 0xffa63d,
  moss: 0x66824a,
  mossDeep: 0x3a5238,
  ghost: 0xb7f0e0,
  wood: 0x7d5636,
  woodLight: 0xe0ad78,
  bronze: 0xc98a3a,
  bronzeDeep: 0x6b431f,
  bronzeLight: 0xffdc8a,
  danger: 0xff6b5e,
};

export type Backdrops = 'tower' | 'tower-low' | 'belfry' | 'cellar' | 'dawn';

/** The hour and the place of a room. */
export type Mood = {
  /** The painting behind it: a file in `public/art`, without its ending. */
  picture: Backdrops;
  /** The painting is dimmed with this, which is multiplied with it. */
  tint: number;
  /** From the top to the bottom, for as long as the painting is not there. */
  sky: [number, number];
  /** The stones along the edges: they fade into ink further in. */
  stone: number;
  /** The light on their upper edges. */
  rim: number;
};

const NIGHT = { sky: [0x1b2d42, 0x0f1a26], stone: 0x74889a, rim: 0xd3e6ee } as const;
const MOODS = {
  towerLow: { ...NIGHT, sky: [0x1b2d42, 0x0f1a26], picture: 'tower-low', tint: 0xd8dce0 },
  tower: { ...NIGHT, sky: [0x1b2d42, 0x0f1a26], picture: 'tower', tint: 0xd8dce0 },
  belfry: { ...NIGHT, sky: [0x1b2d42, 0x0f1a26], picture: 'belfry', tint: 0xc4c8d0, stone: 0x7a8c9c },
  cellar: { sky: [0x26302c, 0x131a18], picture: 'cellar', tint: 0xc8ccc4, stone: 0x86897a, rim: 0xe6e2bf },
  dawn: { sky: [0x4b4560, 0x3a3440], picture: 'dawn', tint: 0x74708a, stone: 0x9a8f96, rim: 0xffdcc0 },
  storm: { sky: [0x26323f, 0x121a24], picture: 'dawn', tint: 0x4e5a70, stone: 0x7c8b9e, rim: 0xd8e8f4 },
} satisfies Record<string, Mood>;
export const moods: Record<string, Mood> = MOODS;

/** Which room has which. One that is not named here has the first. */
const ROOMS: Record<string, keyof typeof MOODS> = {
  'The Snap': 'towerLow',
  'First Steps': 'towerLow',
  'Rotten Floors': 'cellar',
  'The Long Cellar': 'cellar',
  'The Rotten Climb': 'cellar',
  'The Ghost Climb': 'tower',
  'The Bell Loft': 'belfry',
  'The Fallen Hall': 'belfry',
  'The Storm': 'storm',
  'Ghost Stairs': 'tower',
  'Bell Lift': 'tower',
  'Try-out: the bell': 'belfry',
  'The Great Bell': 'belfry',
  'Great Bell': 'belfry',
  'The Topple': 'belfry',
  'Topple': 'belfry',
  'Sideways Stair': 'tower',
  'The Sideways Stair': 'tower',
  'Last Beam': 'tower',
  'The Last Beam': 'tower',
};

export const moodOf = (name: string): Mood => moods[ROOMS[name] ?? 'towerLow'];

export const seedOf = (words: string): number => [...words].reduce((n, c) => (Math.imul(n, 31) + c.charCodeAt(0)) >>> 0, 7);

/** The colour that lies `share` of the way from `a` to `b`. */
export function mix(a: number, b: number, share: number): number {
  const part = (shift: number): number => {
    const from = (a >> shift) & 255;
    return Math.round(from + (((b >> shift) & 255) - from) * share) << shift;
  };
  return part(16) | part(8) | part(0);
}

/** `color` as it looks with `tint`: both multiplied, as Pixi does it. */
export function tinted(color: number, tint: number): number {
  const part = (shift: number): number => Math.round((((color >> shift) & 255) * ((tint >> shift) & 255)) / 255) << shift;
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
