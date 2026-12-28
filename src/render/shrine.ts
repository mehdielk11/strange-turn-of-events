import { Container, Sprite } from 'pixi.js';
import type { Vec } from '../sim/math';
import type { Room } from '../sim/room';
import { approach, PX } from './look';
import { COLOR, css, mix } from './palette';
import { lightTexture, part } from './paint';

/** What a shrine takes up, in metres. */
const HALF = 0.36;
const HEIGHT = 1.3;
/** It may stand this far to the side of where the heroes start, and this far above or below their feet. */
const FAR = 4.5;
const STEP_UP = 2.5;
/** Both are there when they are this near to it, in metres. */
const NEAR = 5;
/** Seconds before it lights, so that it is seen to, and seconds that this takes. */
const WAIT = 0.7;
const LIGHTS = 0.6;
/** The candles, in pixels from the middle of the foot. */
const CANDLES = [{ x: -21, y: -50 }, { x: 0, y: -57 }, { x: 21, y: -50 }];

/** The foot of the shrine: on solid ground, clear of all else, and as near as can be to where the heroes start. */
export function shrineOf({ boxes, ghosts, cracked, spawns: [a, b], exit, bell }: Room): Vec | null {
  const [x0, feet] = [(a.x + b.x) / 2, Math.min(a.y, b.y) - 0.5];
  let best: { at: Vec; far: number } | null = null;
  for (let i = -FAR * 10; i <= FAR * 10; i++) {
    const x = x0 + i / 10;
    for (const ground of boxes) {
      const y = ground.y + ground.hh;
      // All of its foot rests on one block.
      if (Math.abs(x - ground.x) > ground.hw - HALF || Math.abs(y - feet) > STEP_UP) continue;
      const inWay = [...boxes, ...ghosts, ...cracked, exit].some((o) => Math.abs(o.x - x) < o.hw + HALF && o.y + o.hh > y + 0.01 && o.y - o.hh < y + HEIGHT);
      if (inWay || (bell && Math.abs(bell.at.x - x) < 2)) continue;
      const far = Math.abs(x - x0) + 2 * Math.abs(y - feet);
      if (!best || far < best.far - 1e-9) best = { at: { x, y }, far };
    }
  }
  return best && best.at;
}

/** Stands where a room begins. Its candles light once both are there, and burn from then on. */
export class ShrineArt {
  readonly shape = new Container();
  private readonly flames: Container[];
  private readonly light = new Sprite({ texture: lightTexture(), anchor: 0.5, tint: 0xffb458, blendMode: 'add' });
  private time = 0;
  /** Seconds since both came, and how brightly it burns. */
  private since = 0;
  private on = 0;

  constructor(private readonly at: Vec, stone: number) {
    this.shape.position.set(at.x * PX, -at.y * PX);
    this.light.position.set(0, -62);
    this.light.setSize(420);
    this.flames = CANDLES.map(({ x, y }) => {
      const flame = part('candle flame', 14, 24, 7, 21, (c) => {
        const fall = c.createLinearGradient(0, -19, 0, 2);
        fall.addColorStop(0, '#ffb347');
        fall.addColorStop(0.55, '#ffe49a');
        fall.addColorStop(1, '#fffbe6');
        c.fillStyle = fall;
        c.beginPath();
        c.moveTo(0, -19);
        c.bezierCurveTo(2, -12, 5.5, -8, 5, -3);
        c.bezierCurveTo(4.5, 1.5, -4.5, 1.5, -5, -3);
        c.bezierCurveTo(-5.5, -8, -2, -12, 0, -19);
        c.fill();
      }, 4);
      const halo = new Sprite({ texture: lightTexture(), anchor: 0.5, tint: 0xffa53a, blendMode: 'add', y: -8, alpha: 0.75 });
      halo.setSize(74);
      const burning = new Container({ x, y });
      burning.addChild(halo, flame);
      return burning;
    });
    // Behind the stone, which would look like mist with it in front.
    this.shape.addChild(this.light, niche(mix(stone, COLOR.ink, 0.3)), ...this.flames);
  }

  /** `isNew`: the heroes have just come into the room. */
  draw(heroes: Vec[], isNew: boolean, dt: number): void {
    this.time += dt;
    if (isNew) this.since = this.on = 0;
    if (this.since > 0 || heroes.every((h) => Math.hypot(h.x - this.at.x, h.y - this.at.y - 0.5) < NEAR)) this.since += dt;
    this.on = approach(this.on, this.since > WAIT ? 1 : 0, dt / LIGHTS);
    const t = this.time;
    this.light.alpha = this.on * (0.85 + 0.05 * Math.sin(t * 7.3) + 0.03 * Math.sin(t * 12.1));
    this.flames.forEach((flame, i) => {
      // One after the other.
      const lit = Math.max(0, Math.min(1, this.on * 3 - i));
      flame.visible = lit > 0;
      flame.scale.set(lit * (1 + 0.06 * Math.sin(t * 11 + i * 2)), lit * (1 + 0.1 * Math.sin(t * 9 + i * 2.4)));
      flame.skew.x = 0.09 * Math.sin(t * 5.1 + i);
    });
  }
}

/** A foot, a bowl of a shelf with three candles on it, and a pointed arch behind them with two links of a chain. */
const niche = (stone: number): Sprite =>
  part(`shrine ${stone}`, 84, 140, 42, 134, (c) => {
    const ink = css(COLOR.ink);
    const block = (x: number, y: number, w: number, h: number, color: number): void => {
      c.fillStyle = css(color);
      c.fillRect(x, y, w, h);
      c.strokeRect(x, y, w, h);
      c.fillStyle = css(mix(color, 0xffffff, 0.35));
      c.fillRect(x + 2, y + 1.5, w - 4, 2);
    };
    const arch = (more: number): void => {
      c.beginPath();
      c.moveTo(-23 - more, -38);
      c.lineTo(-23 - more, -84);
      c.bezierCurveTo(-23 - more, -104 - more, -9, -116 - more, 0, -122 - more * 1.2);
      c.bezierCurveTo(9, -116 - more, 23 + more, -104 - more, 23 + more, -84);
      c.lineTo(23 + more, -38);
      c.closePath();
    };
    c.strokeStyle = ink;
    c.lineWidth = 3;
    arch(8);
    c.fillStyle = css(mix(stone, 0xffffff, 0.12));
    c.fill();
    c.stroke();
    arch(0);
    c.fillStyle = css(mix(stone, COLOR.ink, 0.72));
    c.fill();
    c.stroke();
    // Two links, one through the other.
    c.lineWidth = 3;
    c.strokeStyle = css(mix(COLOR.lamp, stone, 0.25));
    for (const x of [-6, 6]) {
      c.beginPath();
      c.ellipse(x, -91, 9, 5.5, 0, 0, 7);
      c.stroke();
    }
    c.strokeStyle = ink;
    c.lineWidth = 3;
    block(-28, -8, 56, 8, mix(stone, COLOR.ink, 0.12));
    block(-16, -31, 32, 23, mix(stone, COLOR.ink, 0.25));
    block(-33, -40, 66, 9, stone);
    c.lineWidth = 2;
    for (const { x, y } of CANDLES) {
      c.fillStyle = '#efe3c8';
      c.fillRect(x - 4.5, y, 9, -40 - y);
      c.strokeRect(x - 4.5, y, 9, -40 - y);
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x, y - 4);
      c.stroke();
    }
  });
