import { CanvasSource, Texture } from 'pixi.js';
import { COLOR, css } from './palette';
import type { Brush } from './paint';

/**
 * The parts that the two puppets are made of. A part is a picture with a joint in it, `from`, at which it hangs, and for
 * most a second one, `to`: the next joint of a bone, the shoulders of a torso, or the end of what is loose. All look to
 * the right. Arms and legs are there once, and are used for both sides.
 */
export type PartName = 'head' | 'hat' | 'torso' | 'cloak' | 'upper' | 'fore' | 'thigh' | 'shin' | 'foot' | 'lantern';

/**
 * A painted part: a file in `public/art`, and places in it in pixels. `frame` is the piece of it that is used: x, y, width
 * and height. `length` is what lies between the joints in the drawing's units, 100 to the metre; for the bones of arms and
 * legs the skeleton says it.
 */
export type Picture = { file: string; from: [number, number]; to?: [number, number]; length?: number; scale?: number; frame?: [number, number, number, number] };

/** Painted parts, as soon as there are any. A hero with one missing or not loaded is drawn by code, all of them. */
export const PICTURES: Record<'wren' | 'bodkin', Partial<Record<PartName, Picture>>> = { wren: {}, bodkin: {} };

/** A part ready for use. Places are in pixels of the texture. */
export type Cut = {
  texture: Texture;
  /** The same in dark iron. */
  iron: Texture;
  /** Its outline, a little larger, in white, with the same places. */
  halo: Texture;
  from: { x: number; y: number };
  to: { x: number; y: number } | null;
  /** Units for each pixel, where the skeleton does not say. */
  scale: number;
};
export type Kit = Partial<Record<PartName, Cut>>;

/** Pixels that are left free around a part for the outline, as a share of what a unit takes. */
const PAD = 5;
/** How far the outline stands out, in units. */
const HALO = 1.7;
/** Pixels for each unit in parts drawn by code. */
const DETAIL = 5;

let kits: Promise<{ wren: Kit; bodkin: Kit }> | undefined;

/** Both heroes' parts, made once for each page. */
export const loadKits = (): Promise<{ wren: Kit; bodkin: Kit }> =>
  (kits ??= Promise.all([kitOf('wren'), kitOf('bodkin')]).then(([wren, bodkin]) => ({ wren, bodkin })));

async function kitOf(hero: 'wren' | 'bodkin'): Promise<Kit> {
  const pictures = Object.entries(PICTURES[hero]) as [PartName, Picture][];
  if (pictures.length > 0) {
    try {
      return Object.fromEntries(await Promise.all(pictures.map(async ([name, p]) => [name, await cutOut(p)])));
    } catch (error) {
      console.info(`The painted ${hero} could not be loaded, so a drawn one takes the stage.`, error);
    }
  }
  return Object.fromEntries(Object.entries(DRAWN[hero]).map(([name, part]) => [name, draw(part)]));
}

async function cutOut({ file, from, to, length, scale, frame }: Picture): Promise<Cut> {
  const image = new Image();
  image.src = `${import.meta.env?.BASE_URL ?? '/'}art/${file}`;
  await image.decode();
  const [x, y, w, h] = frame ?? [0, 0, image.naturalWidth, image.naturalHeight];
  const units = scale ?? (to && length ? length / Math.hypot(to[0] - from[0], to[1] - from[1]) : 0.2);
  return finish(w, h, units, (c) => c.drawImage(image, x, y, w, h, 0, 0, w, h), [from[0] - x, from[1] - y], to && [to[0] - x, to[1] - y]);
}

function draw({ size: [w, h, ax, ay], from = [0, 0], to, paint }: Drawn): Cut {
  const paintIt = (c: Brush): void => {
    c.scale(DETAIL, DETAIL);
    c.translate(ax, ay);
    c.lineJoin = c.lineCap = 'round';
    paint(c);
  };
  const place = ([x, y]: [number, number]): [number, number] => [(x + ax) * DETAIL, (y + ay) * DETAIL];
  return finish(w * DETAIL, h * DETAIL, 1 / DETAIL, paintIt, place(from), to && place(to));
}

function finish(w: number, h: number, scale: number, paintIt: (c: Brush) => void, from: [number, number], to?: [number, number]): Cut {
  const pad = Math.ceil(PAD / scale / 2);
  const make = (work: (c: CanvasRenderingContext2D) => void): HTMLCanvasElement => {
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [Math.ceil(w) + 2 * pad, Math.ceil(h) + 2 * pad];
    work(canvas.getContext('2d')!);
    return canvas;
  };
  const picture = make((c) => {
    c.translate(pad, pad);
    paintIt(c);
  });
  const halo = make((c) => {
    for (let i = 0; i < 16; i++) c.drawImage(picture, (HALO / scale) * Math.cos((i * Math.PI) / 8), (HALO / scale) * Math.sin((i * Math.PI) / 8));
    c.globalCompositeOperation = 'source-in';
    c.fillStyle = 'white';
    c.fillRect(0, 0, c.canvas.width, c.canvas.height);
  });
  const iron = make((c) => {
    c.drawImage(picture, 0, 0);
    for (const [how, color] of [['saturation', '#808080'], ['multiply', '#76829c']] as const) {
      c.globalCompositeOperation = how;
      c.fillStyle = color;
      c.fillRect(0, 0, c.canvas.width, c.canvas.height);
    }
    c.globalCompositeOperation = 'destination-in';
    c.drawImage(picture, 0, 0);
  });
  const texture = (resource: HTMLCanvasElement): Texture => new Texture({ source: new CanvasSource({ resource, autoGenerateMipmaps: true, scaleMode: 'linear' }) });
  const shifted = ([x, y]: [number, number]): { x: number; y: number } => ({ x: x + pad, y: y + pad });
  return { texture: texture(picture), iron: texture(iron), halo: texture(halo), from: shifted(from), to: to ? shifted(to) : null, scale };
}

/** Drawn by code, in units. `size` is width, height, and where 0, 0 is. */
type Drawn = { size: [number, number, number, number]; from?: [number, number]; to?: [number, number]; paint: (c: Brush) => void };

const INK = css(COLOR.ink);

function filled(c: Brush, fill: string | CanvasGradient, width = 3): void {
  c.fillStyle = fill;
  c.strokeStyle = INK;
  c.lineWidth = width;
  c.stroke();
  c.fill();
}

/** From one color to the next, evenly from `x0`, `y0` to `x1`, `y1`. */
function shade(c: Brush, [x0, y0, x1, y1]: number[], ...colors: string[]): CanvasGradient {
  const fall = c.createLinearGradient(x0, y0, x1, y1);
  colors.forEach((color, i) => fall.addColorStop(i / (colors.length - 1), color));
  return fall;
}

/** An outline through `points`: of two numbers each, or of four for a curve, whose first two pull at it. */
function outline(c: Brush, points: number[][]): void {
  c.beginPath();
  points.forEach((p, i) => (i === 0 ? c.moveTo(p[0], p[1]) : p.length === 2 ? c.lineTo(p[0], p[1]) : c.quadraticCurveTo(p[0], p[1], p[2], p[3])));
  c.closePath();
}

function line(c: Brush, color: string, width: number, points: number[][]): void {
  c.beginPath();
  points.forEach((p, i) => (i === 0 ? c.moveTo(p[0], p[1]) : p.length === 2 ? c.lineTo(p[0], p[1]) : c.quadraticCurveTo(p[0], p[1], p[2], p[3])));
  c.strokeStyle = color;
  c.lineWidth = width;
  c.stroke();
}

function sleeve(c: Brush, long: number, wide: number, fill: CanvasGradient): void {
  outline(c, [[-wide, 0], [0, -wide * 1.7, wide, 0], [wide * 0.86, long], [0, long + wide, -wide * 0.86, long]]);
  filled(c, fill);
}

/** Striped wool, with a round end at both joints. */
function stocking(c: Brush, long: number, wide: number): void {
  outline(c, [[-wide, 0], [0, -wide * 1.8, wide, 0], [wide * 0.8, long], [0, long + wide, -wide * 0.8, long]]);
  filled(c, '#f3e3c4');
  c.save();
  c.clip();
  c.fillStyle = '#8f3340';
  for (let y = -2; y < long + 4; y += 6) c.fillRect(-9, y, 18, 3);
  c.fillStyle = 'rgb(60 20 50 / 0.22)';
  c.fillRect(-9, -9, 9 - wide * 0.3, long + 20);
  c.restore();
}

const ORANGE = [css(COLOR.wrenDeep), css(COLOR.wren), css(COLOR.wrenLight)];
const HAIR = '#e2661f';

const wren: Record<string, Drawn> = {
  head: {
    size: [66, 60, 34, 32],
    from: [-1, 15],
    paint: (c) => {
      // A mop with ends that stand out to all sides, the face in it, and a few locks over the forehead.
      outline(c, [[4, -15], [-14, -18, -20, -8], [-17, -5, -15, -2], [-19, 2, -25, 4], [-19, 8, -16, 7], [-17, 13, -22, 17], [-14, 17, -9, 13], [-7, 18, -9, 22], [-2, 19, 3, 12], [16, 6, 12, -10]]);
      filled(c, shade(c, [-20, -10, 8, 14], HAIR, '#a83f12'));
      line(c, '#ff9a55', 1.5, [[-12, -4], [-15, 1, -19, 3]]);
      line(c, '#ff9a55', 1.5, [[-10, 2], [-12, 8, -16, 12]]);
      outline(c, [[-9, -9], [14, -14, 14.6, -1], [14.6, 9, 6.4, 13], [-3, 14.6, -8, 7]]);
      filled(c, shade(c, [-9, 0, 14, -2], '#f0b98a', css(COLOR.skin), '#ffeccf'), 2.6);
      c.fillStyle = 'rgb(240 110 80 / 0.4)';
      for (const [x, r] of [[-1.4, 3], [12, 2.2]]) {
        c.beginPath();
        c.ellipse(x, 6, r, 1.9, 0, 0, 7);
        c.fill();
      }
      for (const x of [2.6, 10]) {
        c.fillStyle = INK;
        c.beginPath();
        c.ellipse(x, 1, 2.4, 3.6, 0, 0, 7);
        c.fill();
        c.fillStyle = 'white';
        c.beginPath();
        c.arc(x + 0.8, -0.5, 1, 0, 7);
        c.fill();
      }
      line(c, '#c77c55', 1.2, [[7, 3.6], [8.6, 4.8, 7, 5.2]]);
      line(c, '#7a2f22', 1.6, [[4, 8], [7.4, 10.6, 10.4, 7.6]]);
      outline(c, [[-12, -11], [-13, 2, -9.6, 7], [-7, 1, -5.4, -3], [-3, -2, -1.6, -4.6], [1.6, -2.4, 4, -6], [8, -3.4, 12, -6.6], [13, -13]]);
      filled(c, HAIR, 1.8);
    },
  },
  hat: {
    size: [70, 60, 36, 50],
    to: [-19, -36],
    paint: (c) => {
      outline(c, [[-13, -3], [-13, -14, -11, -20], [-10, -30, -22, -40], [-2, -40, 6, -24], [11, -16, 13, -4]]);
      filled(c, shade(c, [-14, 0, 12, -8], '#2f2145', '#58407a', '#7c61a3'), 3.2);
      line(c, '#8f74b8', 1.6, [[-2, -30], [3, -25, 5, -18]]);
      line(c, '#2a1c3d', 1.8, [[-9, -20], [-3, -18, 2, -21]]);
      outline(c, [[-13.4, -3], [-12.8, -9], [0, -11, 12, -9.4], [13.4, -4]]);
      filled(c, '#c9772e', 2);
      c.strokeStyle = css(COLOR.lamp);
      c.lineWidth = 2;
      c.strokeRect(2, -10, 6.4, 6);
      outline(c, [[-27, 1], [-12, -7, 0, -6], [14, -7, 27, -2], [15, 4, 0, 3], [-15, 6, -27, 1]]);
      filled(c, shade(c, [-26, 0, 26, -2], '#3a2a55', '#5f4685', '#7c61a3'), 3.2);
    },
  },
  torso: {
    size: [40, 52, 20, 34],
    to: [0, -21],
    paint: (c) => {
      outline(c, [[-6, -23], [0, -25, 6, -23], [6, -10, 8, -2], [11, 6, 12, 10], [0, 15, -12, 10], [-10, 4, -7, -4], [-7, -12, -6, -23]]);
      filled(c, shade(c, [-10, 0, 10, 0], '#5a3322', '#85502f', '#a56a3f'));
      line(c, '#4a291b', 1.3, [[-3, 0], [-4, 6, -5, 11]]);
      line(c, '#4a291b', 1.3, [[4, 0], [5, 6, 5, 11]]);
      line(c, INK, 5, [[-7, -7], [0, -5, 7, -7]]);
      line(c, '#d9a24e', 2.4, [[-6, -7], [0, -5, 6, -7]]);
    },
  },
  cloak: {
    size: [54, 60, 36, 12],
    to: [-10, 34],
    paint: (c) => {
      outline(c, [[-5, -5], [2, -8, 7, -3], [10, 4, 8, 9], [2, 10, 0, 7], [2, 20, -2, 32], [-7, 29, -11, 34], [-15, 30, -22, 31], [-14, 14, -5, -5]]);
      filled(c, shade(c, [-18, 10, 8, 2], ...ORANGE));
      line(c, css(COLOR.wrenDeep), 1.6, [[-4, 6], [-6, 18, -10, 30]]);
      line(c, css(COLOR.wrenLight), 1.6, [[0, 10], [-1, 20, -4, 27]]);
      c.fillStyle = css(COLOR.lamp);
      c.beginPath();
      c.arc(4, 0, 2.4, 0, 7);
      c.fill();
    },
  },
  upper: { size: [20, 32, 10, 10], to: [0, 12.5], paint: (c) => sleeve(c, 12.5, 4, shade(c, [-5, 0, 5, 0], ...ORANGE)) },
  fore: {
    size: [24, 34, 12, 9],
    to: [0, 12.5],
    paint: (c) => {
      c.beginPath();
      c.arc(0, 12.5, 4, 0, 7);
      filled(c, css(COLOR.skin), 2.6);
      outline(c, [[-3.6, 0], [0, -6, 3.6, 0], [5.4, 9], [0, 11, -5.4, 9]]);
      filled(c, shade(c, [-5, 0, 5, 0], ...ORANGE), 2.6);
    },
  },
  thigh: { size: [20, 36, 10, 10], to: [0, 17], paint: (c) => stocking(c, 17, 3.9) },
  shin: { size: [20, 36, 10, 10], to: [0, 17], paint: (c) => stocking(c, 17, 3.4) },
  foot: {
    size: [30, 24, 11, 14],
    paint: (c) => {
      outline(c, [[-5, -9], [0, -10, 5, -9], [4.6, -3, 8.4, -1.6], [13.4, -0.6, 12.8, 3.5], [-5.2, 3.5], [-5.8, -2, -5, -9]]);
      filled(c, shade(c, [-5, 0, 10, 0], '#5b3521', '#8a5636', '#ab7449'));
      line(c, '#c98f5e', 2.2, [[-3.8, -7], [3.8, -7]]);
      line(c, INK, 2, [[-5.2, 4], [12.8, 4]]);
    },
  },
  lantern: {
    size: [32, 48, 16, 6],
    to: [0, 21],
    paint: (c) => {
      c.translate(0, 19);
      outline(c, [[-7, -9], [7, -9], [9.5, 12], [-9.5, 12]]);
      const fall = c.createRadialGradient(0, 2, 1, 0, 2, 14);
      for (const [r, color] of [[0, '#fffbe6'], [0.45, '#ffd877'], [1, '#f08c2c']] as const) fall.addColorStop(r, color);
      filled(c, fall, 2.6);
      line(c, INK, 1.4, [[-2.4, -9], [-3.2, 12]]);
      line(c, INK, 1.4, [[2.4, -9], [3.2, 12]]);
      outline(c, [[-10.5, -8], [-2, -11, 0, -18], [2, -11, 10.5, -8]]);
      c.fillStyle = INK;
      c.fill();
      c.fillRect(-11, 11, 22, 4);
      c.beginPath();
      c.arc(0, -19, 2.6, 0, 7);
      c.strokeStyle = INK;
      c.lineWidth = 2;
      c.stroke();
    },
  },
};

const STEEL = [css(COLOR.bodkinDeep), css(COLOR.bodkin), css(COLOR.bodkinLight), css(COLOR.bodkin)];

/** A bent sheet of steel, light on the side of the face. */
function plate(c: Brush, corners: number[][], round: number): void {
  const xs = corners.map(([x]) => x);
  const n = corners.length;
  const middle = (i: number): [number, number] => [(corners[i % n][0] + corners[(i + 1) % n][0]) / 2, (corners[i % n][1] + corners[(i + 1) % n][1]) / 2];
  c.beginPath();
  c.moveTo(...middle(n - 1));
  for (let i = 0; i < n; i++) c.arcTo(corners[i][0], corners[i][1], ...middle(i), round);
  c.closePath();
  filled(c, shade(c, [Math.min(...xs), 0, Math.max(...xs), 0], ...STEEL));
}

const bodkin: Record<string, Drawn> = {
  head: {
    size: [48, 50, 22, 28],
    from: [0, 15],
    paint: (c) => {
      outline(c, [[-10.4, 10], [-11, -5], [-10, -17.4, 1, -19.4], [11.6, -17, 12, -5], [13.4, 2], [9.4, 12], [0, 15.4, -10.4, 10]]);
      filled(c, shade(c, [-11, 0, 13, 3], ...STEEL), 3.4);
      line(c, '#e6f4ff', 1.6, [[0.4, -17], [4.6, -12, 4.4, -7]]);
      c.fillStyle = INK;
      c.beginPath();
      c.roundRect(-4, -5.8, 18, 9, 2.4);
      c.fill();
      for (const [x, y] of [[3, 6.6], [6, 6.6], [9, 6.4], [4.4, 9.4], [7.4, 9.4]]) {
        c.beginPath();
        c.arc(x, y, 0.95, 0, 7);
        c.fill();
      }
      // The outer ends of the eyes hang: he worries.
      c.fillStyle = '#fff3c4';
      for (const [x, tilt] of [[2.8, -0.3], [9.6, 0.3]]) {
        c.beginPath();
        c.ellipse(x, -1.3, 2.3, 2.5, tilt, 0, 7);
        c.fill();
      }
      c.beginPath();
      c.arc(-6.4, -1, 2, 0, 7);
      filled(c, css(COLOR.bodkinLight), 1.6);
    },
  },
  hat: {
    size: [48, 40, 36, 32],
    to: [-24, -8],
    paint: (c) => {
      outline(c, [[3, 3], [6, -14, -4, -22], [-18, -26, -28, -9], [-19, -13, -13, -11], [-15, -7, -18, -4], [-9, -8, -4, 3]]);
      filled(c, shade(c, [-24, -8, 2, -10], '#b9b2a4', css(COLOR.plume), '#ffffff'), 2.8);
      line(c, '#a9a698', 1.4, [[0, 1], [0, -14, -12, -17]]);
    },
  },
  torso: {
    size: [44, 60, 21, 42],
    to: [0, -29],
    paint: (c) => {
      plate(c, [[-8, -1], [0.4, -1], [-0.6, 9.4], [-9.8, 8]], 1.4);
      plate(c, [[0, -1], [8, -1], [10, 7.6], [1.4, 9.4]], 1.4);
      c.beginPath();
      c.rect(-6.4, -10, 12.6, 9);
      filled(c, css(COLOR.bodkinDeep));
      plate(c, [[-10.6, -27], [-4, -31], [5, -31], [11, -27], [12, -18], [7.4, -7.4], [-7, -7.4], [-10.8, -16]], 3);
      line(c, '#e6f4ff', 1.5, [[3.4, -28], [5.4, -18, 2.6, -9.4]]);
      line(c, INK, 6.4, [[-7.4, -2], [8, -2]]);
      line(c, '#8a5636', 3.4, [[-7, -2], [7.6, -2]]);
      // A neat white necktie, on armour.
      outline(c, [[1, -30], [-4, -33], [-4.4, -27.4], [1, -29.4], [-0.6, -21.6], [3.4, -19.6], [4.6, -23], [2.6, -29.4], [7.8, -27], [7.8, -32.6]]);
      filled(c, css(COLOR.plume), 2);
    },
  },
  upper: {
    size: [32, 42, 16, 14],
    to: [0, 16],
    paint: (c) => {
      plate(c, [[-3.6, 0], [3.6, 0], [3.2, 17], [-3.2, 17]], 1.6);
      plate(c, [[-7.4, 1], [6.8, 1], [5.6, 7.4], [-6.4, 7.4]], 2);
      plate(c, [[-8.4, 2.6], [-7.6, -4.6], [0, -8], [7.4, -4.6], [8.2, 2.6]], 2.4);
    },
  },
  fore: {
    size: [24, 38, 12, 8],
    to: [0, 16],
    paint: (c) => {
      plate(c, [[-3, 0], [3, 0], [4.6, 9.4], [-4.6, 9.4]], 1.4);
      plate(c, [[-3.8, -3.6], [3.8, -3.6], [4, 2.8], [-4, 2.8]], 2.6);
      plate(c, [[-4, 11], [4, 11], [4.8, 16.6], [2, 20], [-2.6, 20], [-4.4, 16.6]], 2);
      plate(c, [[-5.6, 7.6], [5.6, 7.6], [4.2, 12], [-4.2, 12]], 1);
    },
  },
  thigh: { size: [24, 40, 12, 9], to: [0, 20.5], paint: (c) => plate(c, [[-4.8, -3], [4.8, -3], [4.2, 20], [-3.8, 20]], 2) },
  shin: {
    size: [26, 40, 12, 9],
    to: [0, 20.5],
    paint: (c) => {
      plate(c, [[-3.4, 1], [4, 1], [3.2, 21], [-3, 21]], 2);
      plate(c, [[-4.4, -4], [4, -4.6], [7.4, 0], [4, 4.4], [-4.4, 3.6]], 1.6);
    },
  },
  foot: {
    size: [32, 22, 11, 12],
    paint: (c) => {
      plate(c, [[-4.6, -5], [3.4, -5], [8, -1], [15.4, 3.6], [-5.4, 3.6]], 1.2);
      line(c, INK, 1.2, [[4, -3.4], [2.8, 2.6]]);
      line(c, INK, 1.2, [[8.4, -0.6], [7.4, 2.6]]);
    },
  },
};

const DRAWN = { wren, bodkin };
