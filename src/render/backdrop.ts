import { Container, ImageSource, Sprite, Texture, TilingSprite, type Renderer } from 'pixi.js';
import type { Room } from '../sim/room';
import type { Shot } from './camera';
import { artUrl } from './heroParts';
import { approach, clamp } from './look';
import { css, moodOf, noiseFrom, seedOf, type Mood } from './palette';
import { paint, spotTexture } from './paint';

/** The painting is so much larger than the screen, so that it can move. */
const LARGER = 1.16;
/** Seconds in which it comes up if it is there only after its room. */
const APPEARS = 0.5;

/** The paintings of all rooms, each loaded only when it is about to be needed. */
export class Paintings {
  private readonly textures = new Map<string, Texture | null>();
  private readonly renderer: Renderer;
  private isOver = false;
  private readonly leaving = new AbortController();

  constructor(renderer: Renderer) {
    this.renderer = renderer;
  }

  /** Null as long as it is not there. */
  get({ picture }: Mood): Texture | null {
    return this.textures.get(picture) ?? null;
  }

  /** Never fails: without its painting, a room has a plain sky. */
  async load({ picture }: Mood): Promise<void> {
    if (this.isOver || this.textures.has(picture)) return;
    this.textures.set(picture, null);
    try {
      const answer = await fetch(artUrl(picture), { signal: this.leaving.signal });
      if (!answer.ok) throw new Error(`${answer.status} for ${answer.url}`);
      // Read away from the page's own thread, so that no frame has to wait for it.
      const resource = await createImageBitmap(await answer.blob());
      if (this.isOver) return resource.close();
      const texture = new Texture({ source: new ImageSource({ resource, scaleMode: 'linear' }) });
      // Up to the graphics card now, and not when the room changes.
      this.renderer.texture.initSource(texture.source);
      this.textures.set(picture, texture);
    } catch (error) {
      if (this.isOver) return;
      console.info('A painting is missing.', error);
      this.textures.delete(picture);
    }
  }

  /** Also of those that are still on their way. */
  destroy(): void {
    this.isOver = true;
    this.leaving.abort();
    for (const texture of this.textures.values()) {
      const bitmap: ImageBitmap | undefined = texture?.source.resource;
      texture?.destroy(true);
      bitmap?.close();
    }
    this.textures.clear();
  }
}

/** What is behind a room: its painting, and mist that drifts in front of that. Turned with the room. */
export class Backdrop {
  readonly shape = new Container();
  readonly mood: Mood;
  private readonly paintings: Paintings;
  private readonly sky: Sprite;
  private readonly painting: Sprite;
  private readonly mist: TilingSprite[];
  private readonly turns: number;
  /** The middle of the room and half its size, in metres. */
  private readonly middle: { x: number; y: number };
  private readonly half: { x: number; y: number };
  private time = 0;

  constructor(room: Room, paintings: Paintings) {
    this.paintings = paintings;
    this.mood = moodOf(room.name);
    this.turns = room.turns ?? 0;
    const xs = room.boxes.flatMap((b) => [b.x - b.hw, b.x + b.hw]);
    const ys = [...room.spawns.map((s) => s.y), room.exit.y, room.hint.y];
    this.middle = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
    this.half = { x: (Math.max(...xs) - Math.min(...xs)) / 2, y: (Math.max(...ys) - Math.min(...ys)) / 2 + 3 };
    const { sky, tint } = this.mood;
    this.sky = new Sprite(
      paint(`sky ${sky}`, 4, 128, 1, (c) => {
        const fall = c.createLinearGradient(0, 0, 0, 128);
        sky.forEach((color, i) => fall.addColorStop(i, css(color)));
        c.fillStyle = fall;
        c.fillRect(0, 0, 4, 128);
      }),
    );
    this.painting = new Sprite({ anchor: 0.5, tint, alpha: 0 });
    this.mist = [0.13, 0.17].map((alpha) => new TilingSprite({ texture: mistTexture(), width: 1, height: 1, alpha, tint: 0xa9c6d4 }));
    this.shape.addChild(this.sky, this.painting, ...this.mist);
  }

  /** `roll` is how far the tower has tipped over while it falls, in radians. */
  draw(shot: Shot, width: number, height: number, isNew: boolean, roll: number, dt: number): void {
    this.time += dt;
    this.sky.setSize(width, height);
    const { painting, middle, half } = this;
    const texture = this.paintings.get(this.mood);
    if (texture) {
      if (painting.texture !== texture) painting.texture = texture;
      painting.alpha = isNew ? 1 : approach(painting.alpha, 1, dt / APPEARS);
      const turn = (this.turns * Math.PI) / 2 + roll;
      painting.rotation = turn;
      // As large as it takes to fill the screen at this angle, and a little more, by which it moves.
      const [cos, sin] = [Math.abs(Math.cos(turn)), Math.abs(Math.sin(turn))];
      const scale = LARGER * Math.max((width * cos + height * sin) / texture.width, (width * sin + height * cos) / texture.height);
      painting.scale.set(scale);
      const spare = (of: number, a: number, b: number): number => Math.max(0, (scale * (texture.width * a + texture.height * b) - of) / 2);
      painting.position.set(
        width / 2 - spare(width, cos, sin) * clamp((shot.x - middle.x) / half.x, -1, 1) * (roll === 0 ? 1 : 0.3),
        height / 2 + spare(height, sin, cos) * clamp((shot.y - middle.y) / half.y, -1, 1) * (roll === 0 ? 1 : 0.3),
      );
    }
    this.mist.forEach((mist, i) => {
      const size = height * (0.5 + 0.2 * i);
      mist.setSize(width, size);
      mist.y = height - size * (0.86 - 0.1 * i);
      mist.tileScale.set(size / 256);
      mist.tilePosition.set(-shot.x * shot.zoom * (0.2 + 0.18 * i) + this.time * (7 + 6 * i) * (i ? -1 : 1), 0);
    });
  }
}

/** Soft banks of mist, seamless from left to right. */
const mistTexture = (): Texture =>
  paint('mist', 1024, 256, 1, (c) => {
    const noise = noiseFrom(77);
    for (let i = 0; i < 34; i++) {
      const [x, y, w, h] = [noise() * 1024, 110 + noise() * 80, 110 + noise() * 170, 22 + noise() * 38];
      const alpha = 0.16 + noise() * 0.3;
      for (const px of [x - 1024, x, x + 1024]) {
        const fall = c.createRadialGradient(0, 0, 0, 0, 0, 1);
        fall.addColorStop(0, `rgb(255 255 255 / ${alpha})`);
        fall.addColorStop(1, 'rgb(255 255 255 / 0)');
        c.save();
        c.translate(px, y);
        c.scale(w, h);
        c.fillStyle = fall;
        c.fillRect(-1, -1, 2, 2);
        c.restore();
      }
    }
  }, true);

/** Specks of dust in the light, which drift with the camera. */
export class Motes {
  readonly shape = new Container();
  private readonly motes: { shape: Sprite; x: number; y: number; depth: number; phase: number }[];
  private time = 0;

  constructor() {
    const noise = noiseFrom(seedOf('motes'));
    this.motes = Array.from({ length: 36 }, () => {
      const depth = 0.55 + noise() * 0.6;
      const shape = new Sprite({ texture: spotTexture(), anchor: 0.5, tint: 0xffe2a8, blendMode: 'add' });
      this.shape.addChild(shape);
      return { shape, x: noise(), y: noise(), depth, phase: noise() * 7 };
    });
  }

  draw(shot: Shot, width: number, height: number, dt: number): void {
    this.time += dt;
    const t = this.time;
    for (const { shape, x, y, depth, phase } of this.motes) {
      const px = x * width - shot.x * shot.zoom * depth + (t * 5 + 20 * Math.sin(t * 0.3 + phase)) * depth;
      const py = y * height + shot.y * shot.zoom * depth - (t * 7 + 14 * Math.sin(t * 0.4 + phase * 2)) * depth;
      shape.position.set(((px % width) + width) % width, ((py % height) + height) % height);
      shape.setSize((shot.zoom / 100) * 6 * depth);
      shape.alpha = 0.12 + 0.3 * (0.5 + 0.5 * Math.sin(t * 0.9 + phase * 3)) ** 2;
    }
  }
}
