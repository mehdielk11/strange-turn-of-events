import { Container, Sprite, TilingSprite, type Texture } from 'pixi.js';
import type { Shot } from './camera';
import { css, moodOf, noiseFrom, seedOf, WALL_DARKEST, type Mood } from './palette';
import { lightTexture, paint, spotTexture, type Brush } from './paint';

/** How far each layer moves while the camera moves by one: the far ones less. */
const TOWN_MOVES = 0.12;
const MOON_MOVES = 0.3;
const WALL_MOVES = 0.5;
/** Metres across one piece of the wall, which repeats both ways, and pixels for each. */
const WALL = 16;
const WALL_DETAIL = 112;
const MOON = 3.1;
/** The windows of a piece of wall: middle, half width, and the heights of the sill and of where the arch begins. */
const WINDOWS = [
  { x: 3.9, w: 1.75, sill: 9.2, arch: 4.2 },
  { x: 11.6, w: 1.45, sill: 15, arch: 11.4 },
  { x: 11.2, w: 1.1, sill: 5.6, arch: 2.6 },
];

/** The three painted layers behind a room: sky and moon, the town, and the inside of the tower's wall, open to them. */
export class Backdrop {
  readonly shape = new Container();
  private readonly mood: Mood;
  private readonly sky: Sprite;
  private readonly stars: TilingSprite;
  private readonly halo: Sprite;
  private readonly moon: Sprite;
  private readonly town: TilingSprite;
  private readonly lights: TilingSprite;
  private readonly wall: TilingSprite;
  private readonly mist: Sprite;
  private readonly turns: number;
  /** Where the camera was when the heroes came here. */
  private from: Shot | null = null;

  constructor(name: string, turns = 0) {
    this.mood = moodOf(name);
    this.turns = turns;
    const { sky, town, wall, moon } = this.mood;
    this.sky = new Sprite(
      paint(`sky ${sky}`, 4, 256, 1, (c) => {
        const fall = c.createLinearGradient(0, 0, 0, 256);
        sky.forEach((color, i) => fall.addColorStop(i / 2, css(color)));
        c.fillStyle = fall;
        c.fillRect(0, 0, 4, 256);
      }),
    );
    this.stars = new TilingSprite({ texture: starsTexture(), width: 1, height: 1 });
    this.halo = new Sprite({ texture: lightTexture(), anchor: 0.5, tint: moon, blendMode: 'add', alpha: 0.42 });
    this.moon = new Sprite({ texture: moonTexture(), anchor: 0.5, tint: moon });
    this.town = new TilingSprite({ texture: townTexture(), width: 1, height: 1, tint: town });
    this.lights = new TilingSprite({ texture: townLights(), width: 1, height: 1, tint: 0xffc36b });
    this.wall = new TilingSprite({ texture: wallTexture(), width: 1, height: 1, tint: wall });
    this.mist = new Sprite({ texture: mistTexture(), tint: sky[2], alpha: 0.5 });
    this.shape.addChild(this.sky, this.stars, this.halo, this.moon, this.town, this.lights, this.wall, this.mist);
  }

  /** `roll` is how far the tower has tipped over while it falls, in radians. */
  draw(shot: Shot, width: number, height: number, isNew: boolean, roll = 0): void {
    if (isNew || !this.from) this.from = { ...shot };
    const { from, turns } = this;
    // All of it grows with the screen, not with the camera's zoom: it is far away.
    const metre = Math.max(width / 14, height / 9);
    const [dx, dy] = [(shot.x - from.x) * metre, (shot.y - from.y) * metre];
    this.sky.setSize(width, height);
    this.stars.setSize(width, height * 0.8);
    this.stars.tileScale.set(metre / 100);
    this.stars.tilePosition.set(-dx * 0.03, dy * 0.03);

    // At first the moon is in the middle of a window, whichever way the wall lies.
    const seen = { x: width * 0.69, y: height * 0.27 };
    const moon = { x: seen.x - dx * MOON_MOVES, y: seen.y + dy * MOON_MOVES };
    this.moon.position.copyFrom(moon);
    this.moon.setSize(MOON * metre);
    this.halo.position.copyFrom(moon);
    this.halo.setSize(MOON * 4.6 * metre);

    const horizon = height * 0.8 + dy * TOWN_MOVES;
    for (const layer of [this.town, this.lights]) {
      const scale = (metre * 4.4) / 400;
      layer.setSize(width, 400 * scale);
      layer.tileScale.set(scale);
      layer.y = horizon - 300 * scale;
      layer.tilePosition.x = -dx * TOWN_MOVES + width * 0.2;
    }

    // Large enough to cover the screen while it turns.
    const across = Math.hypot(width, height) * 1.02;
    const { wall } = this;
    wall.setSize(across, across);
    wall.anchor.set(0.5);
    wall.position.set(width / 2, height / 2);
    const turn = (turns * Math.PI) / 2 + roll;
    wall.rotation = turn;
    wall.tileScale.set(metre / WALL_DETAIL);
    // The place on the wall that is to be behind the moon.
    const window = { x: WINDOWS[0].x + 0.15, y: WINDOWS[0].arch + 0.4 };
    const offset = { x: seen.x - dx * WALL_MOVES - width / 2, y: seen.y + dy * WALL_MOVES - height / 2 };
    const [cos, sin] = [Math.cos(-turn), Math.sin(-turn)];
    wall.tilePosition.set(
      across / 2 + offset.x * cos - offset.y * sin - window.x * metre,
      across / 2 + offset.x * sin + offset.y * cos - window.y * metre,
    );

    this.mist.setSize(width, height * 0.55);
    this.mist.y = height * 0.45;
  }
}

const TOWN = 1600;

/** Crooked roofs and spires, the nearer ones darker, 1600 wide and seamless. */
function townTexture(): Texture {
  return paint('town', TOWN, 400, 1, (c) => {
    for (const row of townRows()) {
      c.fillStyle = `rgb(${row.grey} ${row.grey} ${row.grey})`;
      for (const h of row.houses) for (const x of [h.x, h.x - TOWN]) house(c, x, row.y, h);
      c.fillRect(0, row.y, TOWN, 400 - row.y);
    }
  }, true);
}

type House = { x: number; w: number; h: number; roof: number; lean: number; windows: [number, number][] };
function townRows(): { y: number; grey: number; houses: House[] }[] {
  const noise = noiseFrom(4211);
  return [
    { y: 262, grey: 255, size: 1.15 },
    { y: 300, grey: 226, size: 1 },
  ].map(({ y, grey, size }) => {
    const houses: House[] = [];
    for (let x = 0; x < TOWN - 30; ) {
      const isSpire = noise() < 0.16;
      const w = (isSpire ? 24 + noise() * 16 : 44 + noise() * 60) * size;
      const h = (isSpire ? 90 + noise() * 80 : 24 + noise() * 60) * size;
      const windows = Array.from({ length: Math.floor(noise() * 4) }, (): [number, number] => [0.2 + 0.6 * noise(), 0.12 + 0.6 * noise()]);
      houses.push({ x, w, h, roof: (isSpire ? 90 : 26 + noise() * 40) * size, lean: (noise() - 0.5) * 12, windows });
      x += w * (0.72 + noise() * 0.4);
    }
    return { y, grey, houses };
  });
}

function house(c: Brush, x: number, y: number, { w, h, roof, lean }: House): void {
  c.beginPath();
  c.moveTo(x, y + 2);
  c.lineTo(x + lean * 0.5, y - h);
  c.lineTo(x - 5 + lean * 0.5, y - h);
  c.quadraticCurveTo(x + w * 0.42 + lean, y - h - roof * 0.4, x + w / 2 + lean * 1.6, y - h - roof);
  c.quadraticCurveTo(x + w * 0.58 + lean, y - h - roof * 0.4, x + w + 5 + lean * 0.5, y - h);
  c.lineTo(x + w + lean * 0.5, y - h);
  c.lineTo(x + w, y + 2);
  c.fill();
  if (roof < 60) c.fillRect(x + w * 0.72 + lean, y - h - roof * 0.75, 6, roof * 0.6);
}

function townLights(): Texture {
  return paint('town lights', TOWN, 400, 1, (c) => {
    c.shadowColor = 'white';
    c.shadowBlur = 5;
    c.fillStyle = 'rgb(255 255 255 / 0.8)';
    for (const { y, houses } of townRows()) {
      for (const h of houses) for (const [u, v] of h.windows) c.fillRect(h.x + 5 + u * (h.w - 14), y - v * h.h - 8, 4, 6);
    }
  }, true);
}

function starsTexture(): Texture {
  return paint('stars', 900, 700, 1, (c) => {
    const noise = noiseFrom(88);
    for (let i = 0; i < 150; i++) {
      const r = 0.6 + noise() ** 6 * 2.2;
      c.fillStyle = `rgb(255 250 230 / ${0.25 + 0.6 * noise()})`;
      c.beginPath();
      c.arc(4 + noise() * 890, 4 + noise() * 690, r, 0, 7);
      c.fill();
    }
    // Long thin clouds.
    for (let i = 0; i < 9; i++) {
      const [x, y, w] = [noise() * 900, 150 + noise() * 500, 160 + noise() * 260];
      for (const px of [x, x - 900, x + 900]) {
        const fall = c.createRadialGradient(0, 0, 0, 0, 0, 1);
        fall.addColorStop(0, 'rgb(255 255 255 / 0.13)');
        fall.addColorStop(1, 'rgb(255 255 255 / 0)');
        c.save();
        c.translate(px, y);
        c.scale(w, 16 + noise() * 6);
        c.fillStyle = fall;
        c.fillRect(-1, -1, 2, 2);
        c.restore();
      }
    }
  }, true);
}

function moonTexture(): Texture {
  return paint('moon', 200, 200, 2, (c) => {
    c.save();
    c.beginPath();
    c.arc(100, 100, 94, 0, 7);
    const fall = c.createRadialGradient(80, 76, 10, 100, 100, 100);
    fall.addColorStop(0, '#ffffff');
    fall.addColorStop(0.7, '#f4f0e6');
    fall.addColorStop(1, '#d8d0c4');
    c.fillStyle = fall;
    c.fill();
    c.clip();
    // Seas, as soft blots.
    const noise = noiseFrom(17);
    c.fillStyle = 'rgb(150 140 140 / 0.17)';
    for (const [x, y, r] of [[70, 78, 26], [96, 62, 17], [122, 96, 30], [88, 122, 19], [140, 132, 14], [58, 112, 12], [118, 52, 9]]) {
      c.beginPath();
      for (let i = 0; i <= 14; i++) {
        const a = (i / 14) * 2 * Math.PI;
        const d = r * (0.82 + 0.3 * noise());
        c.lineTo(x + d * Math.cos(a), y + d * Math.sin(a) * 0.86);
      }
      c.fill();
    }
    c.restore();
  });
}

function mistTexture(): Texture {
  return paint('mist', 4, 128, 1, (c) => {
    const fall = c.createLinearGradient(0, 0, 0, 128);
    fall.addColorStop(0, 'rgb(255 255 255 / 0)');
    fall.addColorStop(1, 'rgb(255 255 255 / 1)');
    c.fillStyle = fall;
    c.fillRect(0, 0, 4, 128);
  });
}

type Window = (typeof WINDOWS)[number];
/** The outline of a pointed window, `more` metres larger than the hole. */
function gothic(c: Brush, { x, w, sill, arch }: Window, more = 0): void {
  const [hw, top] = [w + more, arch - w * 1.55 - more * 1.3];
  c.beginPath();
  c.moveTo(x - hw, sill + more * 0.6);
  c.lineTo(x - hw, arch);
  c.quadraticCurveTo(x - hw, arch - w * 0.95, x, top);
  c.quadraticCurveTo(x + hw, arch - w * 0.95, x + hw, arch);
  c.lineTo(x + hw, sill + more * 0.6);
  c.closePath();
}

/**
 * The inside of the tower: masonry, buttresses, old clockwork and tall broken windows, in greys that take the room's
 * colour. It repeats both ways, so everything that crosses an edge is painted on both sides of it.
 */
function wallTexture(): Texture {
  // Greys no darker than what keeps the heroes and the floor clear of it.
  const grey = (light: number, alpha = 1): string => {
    const v = Math.round(255 * (WALL_DARKEST + (1 - WALL_DARKEST) * light));
    return `rgb(${v} ${v} ${v} / ${alpha})`;
  };
  return paint('wall', WALL, WALL, WALL_DETAIL, (c) => {
    const noise = noiseFrom(1207);
    c.fillStyle = grey(0.45);
    c.fillRect(0, 0, WALL, WALL);
    /** Paints at a place and wherever that shows up again at the other edges. */
    const all = (x: number, y: number, r: number, draw: () => void): void => {
      for (const ox of [-WALL, 0, WALL]) {
        for (const oy of [-WALL, 0, WALL]) {
          if (x + ox + r < 0 || x + ox - r > WALL || y + oy + r < 0 || y + oy - r > WALL) continue;
          c.save();
          c.translate(x + ox, y + oy);
          draw();
          c.restore();
        }
      }
    };
    // Broad strokes of a wet brush.
    for (let i = 0; i < 90; i++) {
      const [x, y, w, h, a] = [noise() * WALL, noise() * WALL, 1 + noise() * 2.6, 0.4 + noise() * 1.2, noise() * 3.1];
      const color = grey(noise() < 0.5 ? 0 : 1, 0.16);
      all(x, y, 4, () => {
        c.rotate(a);
        c.scale(w, h);
        const fall = c.createRadialGradient(0, 0, 0.1, 0, 0, 1);
        fall.addColorStop(0, color);
        fall.addColorStop(1, 'rgb(230 230 230 / 0)');
        c.fillStyle = fall;
        c.fillRect(-1, -1, 2, 2);
      });
    }
    // Courses of stone, only here and there, as an illustrator hints at them.
    for (let row = 0; row < WALL / 0.5; row++) {
      for (let x = row % 2 ? 0.35 : 0; x < WALL; ) {
        const w = 0.6 + noise() * 0.6;
        const light = noise();
        if (noise() < 0.42) {
          const at = x;
          all(at, row * 0.5, 1.3, () => {
            c.beginPath();
            c.roundRect(0.03, 0.03, w - 0.06, 0.44, 0.09);
            c.fillStyle = grey(light, 0.5);
            c.fill();
            c.strokeStyle = grey(0, 0.5);
            c.lineWidth = 0.025;
            c.stroke();
          });
        }
        x += w;
      }
    }
    // Two buttresses that run all the way up, and a ring of stone round the tower.
    for (const x of [7.6, 15.2]) {
      const across = c.createLinearGradient(x - 0.5, 0, x + 0.5, 0);
      across.addColorStop(0, grey(1, 0.95));
      across.addColorStop(0.25, grey(0.75, 0.95));
      across.addColorStop(1, grey(0, 0.95));
      c.fillStyle = across;
      c.fillRect(x - 0.5, 0, 1, WALL);
      c.strokeStyle = grey(0, 0.7);
      c.lineWidth = 0.03;
      for (let y = 0.4; y < WALL; y += 0.8) c.strokeRect(x - 0.5, y, 1, 0.8);
    }
    gears(c, grey);
    for (const w of WINDOWS) windowIn(c, w, grey, noise);
    // Moonlight that falls in through the windows.
    c.globalCompositeOperation = 'source-atop';
    for (const { x, w, sill, arch } of WINDOWS) {
      const ray = c.createLinearGradient(x, arch, x - 3.4, sill + 3);
      ray.addColorStop(0, 'rgb(255 255 255 / 0.5)');
      ray.addColorStop(1, 'rgb(255 255 255 / 0)');
      c.fillStyle = ray;
      c.beginPath();
      c.moveTo(x - w, arch);
      c.lineTo(x + w, sill);
      c.lineTo(x + w - 3.6, sill + 3.4);
      c.lineTo(x - w - 3.6, sill + 0.6);
      c.fill();
    }
  }, true);
}

function windowIn(c: Brush, w: Window, grey: (light: number, alpha?: number) => string, noise: () => number): void {
  gothic(c, w, 0.34);
  c.fillStyle = grey(0.95);
  c.fill();
  c.strokeStyle = grey(0, 0.8);
  c.lineWidth = 0.05;
  c.stroke();
  // The stones of the frame.
  for (let y = w.arch; y < w.sill; y += 0.55) {
    for (const side of [-1, 1]) {
      c.beginPath();
      c.moveTo(w.x + side * (w.w + 0.02), y);
      c.lineTo(w.x + side * (w.w + 0.34), y + 0.04);
      c.stroke();
    }
  }
  c.save();
  c.globalCompositeOperation = 'destination-out';
  c.fillStyle = 'black';
  gothic(c, w);
  c.fill();
  c.restore();

  // What is left of the tracery and the glass.
  c.save();
  gothic(c, w);
  c.clip();
  const top = w.arch - w.w * 1.55;
  c.strokeStyle = grey(0.1);
  c.lineWidth = 0.13;
  c.beginPath();
  c.moveTo(w.x, top);
  c.lineTo(w.x, w.arch - 0.2);
  c.moveTo(w.x, w.sill);
  c.lineTo(w.x + 0.02, w.sill - (w.sill - w.arch) * 0.38);
  c.moveTo(w.x - w.w, w.arch);
  c.quadraticCurveTo(w.x - w.w * 0.5, w.arch - w.w * 0.9, w.x, w.arch - 0.1);
  c.quadraticCurveTo(w.x + w.w * 0.5, w.arch - w.w * 0.9, w.x + w.w, w.arch);
  c.stroke();
  c.lineWidth = 0.045;
  for (let i = 0; i < 9; i++) {
    const side = noise() < 0.5 ? -1 : 1;
    const y = w.arch + noise() * (w.sill - w.arch);
    const [reach, h] = [0.25 + noise() * 0.6, 0.35 + noise() * 0.5];
    c.beginPath();
    c.moveTo(w.x + side * w.w, y);
    c.lineTo(w.x + side * (w.w - reach), y + h * (0.2 + noise() * 0.6));
    c.lineTo(w.x + side * w.w, y + h);
    c.closePath();
    c.fillStyle = 'rgb(255 255 255 / 0.32)';
    c.fill();
    c.stroke();
  }
  // Broken stones along the sill.
  c.fillStyle = grey(0.3);
  for (let x = w.x - w.w; x < w.x + w.w; x += 0.4) {
    const h = 0.1 + noise() * 0.42;
    c.beginPath();
    c.roundRect(x, w.sill - h, 0.42, h + 0.2, 0.08);
    c.fill();
  }
  c.restore();
}

/** The clockwork of the tower, long stopped. */
function gears(c: Brush, grey: (light: number, alpha?: number) => string): void {
  for (const [x, y, r, teeth, light] of [[6.4, 12.6, 1.7, 16, 0.15], [4.2, 14, 0.95, 10, 0.05], [8.7, 8.6, 0.75, 9, 0.1]]) {
    c.beginPath();
    for (let i = 0; i < teeth * 4; i++) {
      const a = ((i + 0.5) / (teeth * 4)) * 2 * Math.PI;
      const d = i % 4 < 2 ? r : r * 0.86;
      c.lineTo(x + d * Math.cos(a), y + d * Math.sin(a));
    }
    c.closePath();
    c.moveTo(x + r * 0.66, y);
    c.arc(x, y, r * 0.66, 0, 7);
    c.fillStyle = grey(light, 0.95);
    c.fill('evenodd');
    c.strokeStyle = grey(1, 0.5);
    c.lineWidth = 0.04;
    c.stroke();
    c.strokeStyle = grey(light, 0.95);
    c.lineWidth = r * 0.13;
    c.beginPath();
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * 2 * Math.PI + 0.3;
      c.moveTo(x, y);
      c.lineTo(x + r * 0.7 * Math.cos(a), y + r * 0.7 * Math.sin(a));
    }
    c.stroke();
    c.beginPath();
    c.arc(x, y, r * 0.2, 0, 7);
    c.fillStyle = grey(light);
    c.fill();
  }
}

/** Specks of dust in the moonlight, which drift with the camera. */
export class Motes {
  readonly shape = new Container();
  private readonly motes: { shape: Sprite; x: number; y: number; depth: number; phase: number }[];
  private time = 0;

  constructor(name = '') {
    const noise = noiseFrom(seedOf(name) + 5);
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
      shape.setSize((shot.zoom / 100) * 7 * depth);
      shape.alpha = 0.16 + 0.3 * (0.5 + 0.5 * Math.sin(t * 0.9 + phase * 3)) ** 2;
    }
  }
}
