import { CanvasSource, Texture } from 'pixi.js';
import { ATLAS, DETAIL, type Piece } from './heroAtlas';

/**
 * The parts that the two puppets are made of. A part hangs by its joint `from`; most have a second one, `to`: the next
 * joint of a bone, the shoulders of a torso, or the end of what is loose. All look to the right. Arms and legs are there
 * once, and are used for both sides.
 */
export type PartName = 'head' | 'hat' | 'torso' | 'cloak' | 'cape' | 'shoulder' | 'upper' | 'fore' | 'thigh' | 'shin' | 'foot' | 'lantern';

/** A part ready for use. Places are in pixels of the texture. */
export type Cut = {
  texture: Texture;
  /** The same in dark iron. */
  iron: Texture;
  /** Its outline, a little larger, in white, with the same places. */
  halo: Texture;
  from: { x: number; y: number };
  to: { x: number; y: number } | null;
};
export type Kit = Partial<Record<PartName, Cut>>;
export type Kits = { wren: Kit; bodkin: Kit };

/** How far the outline stands out, in units. */
const HALO = 1.5;
const PAD = Math.ceil((HALO + 1) * DETAIL);

let kits: Promise<Kits> | undefined;

/** Both heroes' parts, made once for each page. */
export function loadKits(): Promise<Kits> {
  // One that failed can be tried again.
  return (kits ??= load().catch((error: unknown) => {
    kits = undefined;
    throw error;
  }));
}

export const artUrl = (file: string): string => `${import.meta.env.BASE_URL}art/${file}.webp`;

async function load(): Promise<Kits> {
  const image = new Image();
  image.src = artUrl('heroes');
  await image.decode();
  const kit = (pieces: Record<string, Piece>): Kit => Object.fromEntries(Object.entries(pieces).map(([name, piece]) => [name, cut(image, piece)]));
  return { wren: kit(ATLAS.wren), bodkin: kit(ATLAS.bodkin) };
}

function cut(image: HTMLImageElement, { frame: [x, y, w, h], from, to }: Piece): Cut {
  const make = (work: (c: CanvasRenderingContext2D) => void): HTMLCanvasElement => {
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [w + 2 * PAD, h + 2 * PAD];
    work(canvas.getContext('2d')!);
    return canvas;
  };
  const picture = make((c) => c.drawImage(image, x, y, w, h, PAD, PAD, w, h));
  const halo = make((c) => {
    for (let i = 0; i < 16; i++) c.drawImage(picture, HALO * DETAIL * Math.cos((i * Math.PI) / 8), HALO * DETAIL * Math.sin((i * Math.PI) / 8));
    c.globalCompositeOperation = 'source-in';
    c.fillStyle = 'white';
    c.fillRect(0, 0, c.canvas.width, c.canvas.height);
  });
  const iron = make((c) => {
    c.drawImage(picture, 0, 0);
    for (const [how, color] of [['saturation', '#808080'], ['multiply', '#8a93a8']] as const) {
      c.globalCompositeOperation = how;
      c.fillStyle = color;
      c.fillRect(0, 0, c.canvas.width, c.canvas.height);
    }
    c.globalCompositeOperation = 'destination-in';
    c.drawImage(picture, 0, 0);
  });
  const texture = (resource: HTMLCanvasElement): Texture => new Texture({ source: new CanvasSource({ resource, autoGenerateMipmaps: true, scaleMode: 'linear' }) });
  const place = ([px, py]: number[]): { x: number; y: number } => ({ x: px + PAD, y: py + PAD });
  return { texture: texture(picture), iron: texture(iron), halo: texture(halo), from: place(from), to: to ? place(to) : null };
}
