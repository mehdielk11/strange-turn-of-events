import { CanvasSource, Sprite, Texture } from 'pixi.js';

export type Brush = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

/** Painted once per page, however many games there are in it. */
const painted = new Map<string, Texture>();

/**
 * A picture made by code: `w` by `h` units, with `scale` pixels each. `draw` gets a brush that counts in units. `key` names
 * it, so that the same one is painted only once.
 */
export function paint(key: string, w: number, h: number, scale: number, draw: (c: Brush) => void, repeats = false): Texture {
  const known = painted.get(key);
  if (known) return known;
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(w * scale);
  canvas.height = Math.ceil(h * scale);
  const c = canvas.getContext('2d')!;
  c.scale(scale, scale);
  c.lineJoin = c.lineCap = 'round';
  draw(c);
  const source = new CanvasSource({
    resource: canvas,
    resolution: scale,
    autoGenerateMipmaps: true,
    scaleMode: 'linear',
    addressMode: repeats ? 'repeat' : 'clamp-to-edge',
  });
  const texture = new Texture({ source });
  painted.set(key, texture);
  return texture;
}

/** A sprite of such a picture, drawn with 0, 0 at `ax`, `ay` from its upper left corner. */
export function part(key: string, w: number, h: number, ax: number, ay: number, draw: (c: Brush) => void, scale = 3): Sprite {
  const texture = paint(key, w, h, scale, (c) => {
    c.translate(ax, ay);
    draw(c);
  });
  return new Sprite({ texture, anchor: { x: ax / w, y: ay / h } });
}

/** Light that fades out evenly to nothing at the edge, 256 across. To be added, and tinted. */
export const lightTexture = (): Texture =>
  paint('light', 256, 256, 1, (c) => {
    const fall = c.createRadialGradient(128, 128, 0, 128, 128, 128);
    for (let i = 0; i <= 12; i++) {
      const r = i / 12;
      fall.addColorStop(r, `rgb(255 255 255 / ${((1 - r) ** 2 * (1 + 2 * r)) ** 1.25})`);
    }
    c.fillStyle = fall;
    c.fillRect(0, 0, 256, 256);
  });

/** A soft round spot, 32 across: dust, sparks, motes. */
export const spotTexture = (): Texture =>
  paint('spot', 32, 32, 2, (c) => {
    const fall = c.createRadialGradient(16, 16, 0, 16, 16, 16);
    fall.addColorStop(0, 'rgb(255 255 255 / 1)');
    fall.addColorStop(0.55, 'rgb(255 255 255 / 0.85)');
    fall.addColorStop(1, 'rgb(255 255 255 / 0)');
    c.fillStyle = fall;
    c.fillRect(0, 0, 32, 32);
  });
