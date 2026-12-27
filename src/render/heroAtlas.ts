/** Made by `tools/pack_heroes.py`, which has the table to change. */

/** A part's place in the picture: x, y, width and height; and its joints in there. All in pixels. */
export type Piece = { frame: number[]; from: number[]; to?: number[] };

/** Pixels for each unit of the drawing. */
export const DETAIL = 5;

export const ATLAS = {
  wren: {
    head: {"frame": [739, 0, 178, 152], "from": [101.6, 135.4]},
    hat: {"frame": [486, 0, 249, 154], "from": [124.3, 81.3], "to": [55.9, 5.3]},
    torso: {"frame": [306, 0, 112, 177], "from": [60.0, 151.5], "to": [59.1, 26.5]},
    cloak: {"frame": [124, 0, 178, 198], "from": [134.4, 23.7], "to": [91.2, 186.9]},
    cape: {"frame": [307, 213, 115, 86], "from": [70.7, 23.7]},
    upper: {"frame": [257, 213, 46, 97], "from": [28.3, 18.1], "to": [23.0, 80.4]},
    fore: {"frame": [426, 213, 57, 85], "from": [15.0, 13.7], "to": [44.3, 71.8]},
    thigh: {"frame": [207, 213, 46, 103], "from": [23.5, 16.2], "to": [16.9, 93.5]},
    shin: {"frame": [564, 213, 35, 72], "from": [22.7, 12.0], "to": [16.8, 89.3]},
    foot: {"frame": [603, 213, 70, 64], "from": [18.6, 28.3]},
    lantern: {"frame": [107, 213, 54, 112], "from": [26.9, 3.1], "to": [27.5, 108.1]},
  },
  bodkin: {
    head: {"frame": [921, 0, 99, 140], "from": [50.4, 109.8]},
    hat: {"frame": [677, 213, 91, 64], "from": [86.7, 56.4], "to": [5.8, 39.4]},
    torso: {"frame": [0, 0, 120, 209], "from": [61.0, 176.4], "to": [64.8, 26.4]},
    shoulder: {"frame": [487, 213, 73, 83], "from": [38.6, 36.0], "to": [20.3, 76.0]},
    upper: {"frame": [165, 213, 38, 110], "from": [18.1, 17.8], "to": [18.1, 97.8]},
    fore: {"frame": [50, 213, 53, 132], "from": [24.5, 14.0], "to": [29.6, 113.8]},
    thigh: {"frame": [0, 213, 46, 139], "from": [25.0, 18.2], "to": [23.0, 123.2]},
    shin: {"frame": [422, 0, 60, 172], "from": [29.5, 29.8], "to": [17.8, 159.2]},
    foot: {"frame": [772, 213, 98, 39], "from": [20.9, 6.8]},
  },
} satisfies Record<string, Record<string, Piece>>;

/** Half of a hero is lighter than this, and half darker. */
export const HERO_TONES = {
  wren: 0xb3592d,
  bodkin: 0x627c96,
};

/** Half of a backdrop is darker than the first colour, and three quarters of it than the second. */
export const BACKDROP_TONES = {
  'tower': [0x20252a, 0x313437],
  'tower-low': [0x1f272a, 0x28353b],
  'belfry': [0x262e34, 0x32404a],
  'cellar': [0x232d2e, 0x313a3e],
  'dawn': [0x50617b, 0x767e90],
};
