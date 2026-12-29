import { Container, Sprite } from 'pixi.js';
import type { GameEvent } from '../app/events';
import type { Vec } from '../sim/math';
import { PX } from './look';
import { COLOR, mix } from './palette';
import { spotTexture } from './paint';


const MOST = 180;
/** Half the height of a hero. */
const FEET = 0.5;

type Kind = 'dust' | 'spark' | 'crumb' | 'drop';
type Bit = { shape: Sprite; kind: Kind; x: number; y: number; vx: number; vy: number; age: number; life: number; size: number; alpha: number };
const TINT: Record<Kind, number> = { dust: 0xd8c9b2, spark: COLOR.lamp, crumb: 0x8a7a70, drop: 0xd8f2ff };

/** Dust, sparks and crumbs. They only follow the game, and are different in the two windows. */
export class Particles {
  readonly shape = new Container();
  /** How hard the picture shakes, in metres. It dies away by itself. */
  shake = 0;
  private readonly free: Sprite[];
  private bits: Bit[] = [];

  constructor() {
    this.free = Array.from({ length: MOST }, () => new Sprite({ texture: spotTexture(), anchor: 0.5, visible: false }));
    this.shape.addChild(...this.free);
  }

  /** Shows something that happened. Call it once for each. */
  happened(event: GameEvent): void {
    switch (event.t) {
      case 'land':
        return this.puff(below(event.at), 3 + 9 * event.strength, 0.8 + 1.6 * event.strength);
      case 'jump':
        return this.puff(below(event.at), 4, 0.7);
      case 'brace':
        return this.puff(below(event.at), 7, 1.5);
      case 'heavy':
        this.shakeBy(0.05);
        return this.puff(below(event.at), 12, 2);
      case 'grab':
      case 'slip':
        return this.crumbs(event.at, 4);
      case 'tug':
        return this.sparks(event.at, 6);
      case 'glow':
        return this.sparks({ x: event.at.x, y: event.at.y + 0.4 }, 12);
      case 'return':
        return this.puff(event.at, 14, 1.4);
      case 'chainTight':
        return this.shakeBy(0.03 * event.strength);
      case 'crack':
        this.shakeBy(0.09);
        this.crumbs(event.at, 14);
        return this.puff(event.at, 16, 2.2);
      case 'ghostSolid':
        return this.sparks(event.at, 10, COLOR.ghost);
      case 'ring':
        this.shakeBy(0.12);
        return this.sparks(event.at, 18, COLOR.bronzeLight);
      case 'plunge':
        this.shakeBy(0.05 + 0.12 * event.strength);
        return this.puff(below(event.at), 14, 2.4);
      case 'lantern':
        return this.sparks({ x: event.at.x, y: event.at.y + 0.46 }, 22);
      case 'chime':
        return this.sparks(event.at, 16, COLOR.bronzeLight);
      case 'room':
        return this.clear();
      case 'topple':
        return this.shakeBy(0.3);
    }
  }

  puff(at: Vec, count: number, speed: number): void {
    for (let i = 0; i < count; i++) {
      const way = i % 2 ? 1 : -1;
      const vx = way * (0.3 + Math.random()) * speed;
      this.add('dust', { x: at.x + way * Math.random() * 0.18, y: at.y + 0.04, vx, vy: 0.25 + Math.random() * 0.6, life: 0.45 + Math.random() * 0.4, size: 0.12 + Math.random() * 0.13, alpha: 0.5 });
    }
  }

  sparks(at: Vec, count: number, tint = COLOR.lamp): void {
    for (let i = 0; i < count; i++) {
      const [a, v] = [Math.random() * 6.3, 1 + Math.random() * 2.6];
      const bit = this.add('spark', { ...at, vx: v * Math.cos(a), vy: v * Math.sin(a) + 1, life: 0.22 + Math.random() * 0.35, size: 0.05 + Math.random() * 0.04, alpha: 1 });
      if (bit) bit.shape.tint = mix(tint, 0xffffff, Math.random() * 0.6);
    }
  }

  crumbs(at: Vec, count: number): void {
    for (let i = 0; i < count; i++) {
      const [x, y] = [at.x + (Math.random() - 0.5) * 0.4, at.y + (Math.random() - 0.5) * 0.3];
      this.add('crumb', { x, y, vx: (Math.random() - 0.5) * 3, vy: Math.random() * 2, life: 0.7, size: 0.04 + Math.random() * 0.05, alpha: 1 });
    }
  }

  /** Of a hero whose hands give way. */
  sweat(at: Vec, way: number): void {
    this.add('drop', { x: at.x + way * 0.2, y: at.y + 0.3, vx: way * (0.6 + Math.random()), vy: 1.4 + Math.random(), life: 0.45, size: 0.06, alpha: 0.95 });
  }

  /** Takes away all that flies about. A shake dies away by itself: that of the tower's fall begins with the new room. */
  clear(): void {
    for (const { shape } of this.bits) this.release(shape);
    this.bits = [];
  }

  draw(dt: number): void {
    this.shake = this.shake < 0.002 ? 0 : this.shake * Math.exp(-dt / 0.13);
    this.bits = this.bits.filter((b) => {
      b.age += dt;
      if (b.age >= b.life) {
        this.release(b.shape);
        return false;
      }
      const isDust = b.kind === 'dust';
      const drag = Math.exp(-dt * (isDust ? 5 : 1));
      b.vx *= drag;
      b.vy = b.vy * drag - (isDust ? 0 : 12) * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      const left = 1 - b.age / b.life;
      b.shape.position.set(b.x * PX, -b.y * PX);
      b.shape.alpha = b.alpha * (isDust ? left : Math.min(1, left * 2));
      const size = b.size * PX * (isDust ? 1.7 - left : 1);
      if (b.kind === 'spark') {
        // Drawn out along the way it flies.
        b.shape.rotation = -Math.atan2(b.vy, b.vx);
        b.shape.setSize(size * (1 + Math.hypot(b.vx, b.vy) * 0.7), size * 0.8);
      } else b.shape.setSize(size);
      return true;
    });
  }

  private shakeBy(metres: number): void {
    this.shake = Math.max(this.shake, metres);
  }

  private add(kind: Kind, start: Omit<Bit, 'shape' | 'kind' | 'age'>): Bit | null {
    const shape = this.free.pop();
    if (!shape) return null;
    shape.visible = true;
    shape.rotation = 0;
    shape.blendMode = kind === 'spark' ? 'add' : 'normal';
    shape.tint = TINT[kind];
    const bit: Bit = { shape, kind, age: 0, ...start };
    this.bits.push(bit);
    return bit;
  }

  private release(shape: Sprite): void {
    shape.visible = false;
    this.free.push(shape);
  }
}

const below = ({ x, y }: Vec): Vec => ({ x, y: y - FEET });
