import { Container, Graphics, Sprite } from 'pixi.js';
import type { Vec } from '../sim/math';
import { gustOf } from '../sim/props';
import type { Room, Wind } from '../sim/room';
import type { WorldView } from '../sim/world';
import { approach, clamp, PX } from './look';
import { COLOR, mix, noiseFrom } from './palette';
import { lightTexture, paint, part } from './paint';
import { lanternSprite } from './stone';

/** From a hero's middle to the ground. */
const FEET = 0.5;
/** Metres of wind for each streak in it. */
const STREAK_AREA = 5;
/** Ticks before a gust in which the air begins to stir, so that nobody is surprised. */
const WARNING = 50;
/** Seconds for which a touched bell swings. */
const SWINGS = 2.4;

/** What there is only in the tall rooms: wind, the lantern that the two have lit, and the hidden bells. */
export class ClimbArt {
  /** Behind the heroes. */
  readonly shape = new Container();
  /** In front of them. */
  readonly air = new Container();
  private readonly winds: WindArt[];
  private readonly chimes: ChimeArt[];
  private readonly lantern = new LanternArt();

  constructor({ winds = [], chimes = [] }: Room) {
    this.winds = winds.map((wind) => new WindArt(wind));
    this.chimes = chimes.map((at) => new ChimeArt(at));
    this.shape.addChild(...this.chimes.map((c) => c.shape), this.lantern.shape);
    this.air.addChild(...this.winds.map((w) => w.shape), this.lantern.ring);
  }

  draw({ since, chimes, lantern, heroes }: WorldView, isNew: boolean, dt: number): void {
    for (const wind of this.winds) wind.draw(since, dt);
    this.chimes.forEach((art, i) => art.draw(chimes[i] ?? false, isNew, dt));
    const [a, b] = heroes.map((h) => h.pos);
    this.lantern.draw(lantern?.at ?? null, lantern?.lighting ?? 0, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, isNew, dt);
  }
}

/** Long thin streaks that fly the way the wind blows: hardly seen while it is still, and many when it comes. */
class WindArt {
  readonly shape = new Container();
  private readonly streaks: { shape: Sprite; x: number; y: number; fast: number; long: number }[];
  private gone = 0;

  constructor(private readonly wind: Wind) {
    const { x, y, hw, hh } = wind.inside;
    const noise = noiseFrom(Math.round(x * 100 + y * 10));
    this.streaks = Array.from({ length: Math.min(60, Math.ceil((4 * hw * hh) / STREAK_AREA)) }, () => {
      const shape = new Sprite({ texture: streakTexture(), anchor: 0.5, tint: 0xdcecf4, alpha: 0 });
      this.shape.addChild(shape);
      return { shape, x: noise() * 2 * hw, y: y - hh + noise() * 2 * hh, fast: 0.7 + 0.6 * noise(), long: 0.7 + 0.9 * noise() };
    });
  }

  draw(since: number, dt: number): void {
    const { inside, push, every, after = 0 } = this.wind;
    const way = push < 0 ? -1 : 1;
    const strength = Math.abs(gustOf(this.wind, since) / push);
    const at = since - after;
    const toCome = at < 0 ? -at : every - (at % every);
    const stirs = toCome < WARNING ? 1 - toCome / WARNING : 0;
    const speed = 1.2 + 2.5 * stirs + 15 * strength;
    this.gone += way * speed * dt;
    const wide = 2 * inside.hw;
    for (const { shape, x, y, fast, long } of this.streaks) {
      const along = (((x + this.gone * fast) % wide) + wide) % wide;
      shape.position.set((inside.x - inside.hw + along) * PX, -y * PX);
      shape.setSize((0.5 + 1.8 * strength) * long * PX, (2 + 3 * strength) * long);
      // They come and go at the sides, not all at once.
      const edge = clamp(Math.min(along, wide - along) / 0.8, 0, 1);
      shape.alpha = edge * (0.1 + 0.22 * stirs + 0.5 * strength);
    }
  }
}

/** A thin line that fades at both ends, 128 long. */
const streakTexture = () =>
  paint('streak', 128, 8, 1, (c) => {
    const fall = c.createLinearGradient(0, 0, 128, 0);
    for (const [at, alpha] of [[0, 0], [0.45, 0.9], [0.7, 1], [1, 0]]) fall.addColorStop(at, `rgb(255 255 255 / ${alpha})`);
    c.fillStyle = fall;
    c.beginPath();
    c.ellipse(64, 4, 64, 3.4, 0, 0, 7);
    c.fill();
  });

/** A lantern on a post that the two have driven into the stone, and the ring that closes while they do. */
class LanternArt {
  readonly shape = new Container({ visible: false });
  readonly ring = new Graphics();
  private readonly light = new Sprite({ texture: lightTexture(), anchor: 0.5, tint: COLOR.glow, blendMode: 'add' });
  private at: Vec | null = null;
  /** From 0 to 1, as it comes up. */
  private up = 1;
  private time = 0;

  constructor() {
    const post = new Graphics()
      .moveTo(-20, 0).lineTo(-20, -118).quadraticCurveTo(-18, -134, 0, -130).lineTo(0, -112)
      .stroke({ width: 8, color: COLOR.ink, cap: 'round', join: 'round' })
      .moveTo(-20, -2).lineTo(-20, -116)
      .stroke({ width: 3, color: COLOR.bronze, cap: 'round' })
      .poly([-34, 2, -6, 2, -14, -12, -26, -12]).fill(COLOR.ink);
    const lamp = lanternSprite();
    lamp.position.set(0, -96);
    lamp.scale.set(lamp.scale.x * 1.35);
    this.light.position.set(0, -96);
    this.shape.addChild(this.light, post, lamp);
  }

  draw(at: Vec | null, lighting: number, between: Vec, isNew: boolean, dt: number): void {
    this.time += dt;
    if (at && (at.x !== this.at?.x || at.y !== this.at.y)) this.up = isNew ? 1 : 0;
    this.at = at;
    this.up = approach(this.up, 1, dt * 3);
    this.shape.visible = at !== null;
    if (at) this.shape.position.set(at.x * PX, -(at.y - FEET) * PX);
    this.shape.scale.set(1, 0.3 + 0.7 * this.up);
    // It flares as it is lit.
    this.light.setSize((4.6 + 5 * (1 - this.up)) * PX);
    this.light.alpha = 0.62 + 0.04 * Math.sin(this.time * 8) + 0.3 * (1 - this.up);

    this.ring.clear();
    if (lighting <= 0 || lighting >= 1) return;
    const [x, y] = [between.x * PX, -(between.y + 1.5) * PX];
    this.ring.circle(x, y, 21).stroke({ width: 11, color: COLOR.ink, alpha: 0.85 });
    this.ring.arc(x, y, 21, -Math.PI / 2, -Math.PI / 2 + lighting * 2 * Math.PI).stroke({ width: 6, color: COLOR.lamp, cap: 'round' });
  }
}

/** A small bell on a bracket: dull and still, and golden once it was touched. */
class ChimeArt {
  readonly shape: Container;
  private readonly bell: Sprite;
  private readonly light = new Sprite({ texture: lightTexture(), anchor: 0.5, tint: COLOR.glow, blendMode: 'add' });
  private isFound = false;
  private gold = 0;
  private since = SWINGS;
  private time: number;

  constructor(at: Vec) {
    this.time = at.x + at.y;
    this.shape = new Container({ x: at.x * PX, y: -at.y * PX });
    this.bell = part('chime', 44, 48, 22, 4, (c) => {
      const fall = c.createLinearGradient(-14, 0, 14, 0);
      for (const [r, color] of [[0, '#b98a4a'], [0.35, '#fff3c8'], [1, '#a8743a']] as const) fall.addColorStop(r, color);
      c.fillStyle = fall;
      c.strokeStyle = '#0b1019';
      c.lineWidth = 3;
      c.beginPath();
      c.arc(0, 36, 4.5, 0, 7);
      c.fill();
      c.stroke();
      c.beginPath();
      c.moveTo(-17, 33);
      c.quadraticCurveTo(-10, 27, -9.5, 17);
      c.quadraticCurveTo(-8, 5, 0, 5);
      c.quadraticCurveTo(8, 5, 9.5, 17);
      c.quadraticCurveTo(10, 27, 17, 33);
      c.closePath();
      c.fill();
      c.stroke();
      c.beginPath();
      c.arc(0, 2, 3, 0, 7);
      c.stroke();
    }, 4);
    this.bell.y = -20;
    this.shape.addChild(this.light, this.bell);
  }

  draw(isFound: boolean, isNew: boolean, dt: number): void {
    this.time += dt;
    if (isFound && !this.isFound && !isNew) this.since = 0;
    this.isFound = isFound;
    this.since = Math.min(SWINGS, this.since + dt);
    this.gold = isNew ? Number(isFound) : approach(this.gold, Number(isFound), dt * 4);
    const loud = 1 - this.since / SWINGS;
    this.bell.rotation = loud > 0 ? 0.7 * loud * loud * Math.sin(this.since * 15) : 0.05 * Math.sin(this.time * 1.3);
    this.bell.tint = mix(0xb59a78, 0xffffff, this.gold);
    // A glimmer now and then, for those who look about.
    const glimmer = Math.max(0, Math.sin(this.time * 1.1)) ** 12;
    this.light.setSize((1.1 + 1.4 * loud) * PX);
    this.light.alpha = 0.16 + 0.22 * glimmer + 0.3 * this.gold + 0.5 * loud;
  }
}
