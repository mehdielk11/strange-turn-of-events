import { Container, Graphics, Sprite, Text } from 'pixi.js';
import type { Vec } from '../sim/math';
import { BROKEN, isLit } from '../sim/props';
import { distanceTo, type Bell, type Box, type Room } from '../sim/room';
import { BELL_STRIKE, DT, GLOW_RADIUS, GRAVITY } from '../sim/tuning';
import type { WorldView } from '../sim/world';
import { approach, clamp, dashes, PX } from './look';
import { COLOR, css, mix, moodOf, noiseFrom } from './palette';
import { lightTexture, part, type Brush } from './paint';
import { lanternSprite } from './stone';

/** Over this many metres before the end of Wren's light, a platform fades, so that nobody is surprised when it goes. */
const FADE = 1.2;
/** Lines that a floor shows from the first moment that Heavy stands on it to the last. */
const CRACKS = 9;
/** Seconds for which the pieces of a floor are seen to fall. */
const FALL_TIME = 0.9;
/** Seconds for which a bell that has fallen is in the air once more. */
const BOUNCE_TIME = 0.35;
/** Seconds for which a stroke of the bell is seen. */
const RING_TIME = 0.7;

/** Ghost platforms, cracked floors, the bell and the way out of one room: what changes while the heroes are in it. */
export class PropsArt {
  readonly shape = new Container();
  /** The way out, which is behind everything else. */
  readonly door: DoorArt;
  private readonly ghosts: GhostArt[];
  private readonly floors: FloorArt[];
  private readonly bell: BellArt | null;

  constructor(room: Room) {
    this.door = new DoorArt(room.exit, moodOf(room.name).stone);
    this.ghosts = room.ghosts.map((b) => new GhostArt(b));
    this.floors = room.cracked.map((b) => new FloorArt(b, room.tall === true));
    this.bell = room.bell ? new BellArt(room.bell, landingOf(room, room.bell)) : null;
    for (const art of [...this.ghosts, ...this.floors, this.bell]) if (art) this.shape.addChild(art.shape);
  }

  /** `isNew`: the heroes have just come here, so what is broken or rung already did not become so before anyone's eyes. */
  draw({ ghosts, cracked, bell, turned, heroes, chained }: WorldView, isNew: boolean, dt: number): void {
    const [wren] = heroes;
    this.door.draw(heroes.map((h) => h.pos), chained, isNew, dt);
    this.ghosts.forEach((art, i) => art.draw(ghosts[i], wren.pos, wren.glowing, dt));
    this.floors.forEach((art, i) => art.draw(cracked[i], isNew, dt));
    if (bell) this.bell?.draw(bell.angle, bell.rung, isNew, dt);
    this.bell?.fall(turned * DT);
  }
}

/** The highest floor below a bell. */
const landingOf = ({ boxes }: Room, { at }: Bell): number =>
  Math.max(...boxes.filter((b) => Math.abs(b.x - at.x) < b.hw && b.y + b.hh < at.y).map((b) => b.y + b.hh));

const cornersOf = ({ x, y, hw, hh }: Box): Vec[] =>
  [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([sx, sy]) => ({ x: (x + sx * hw) * PX, y: -(y + sy * hh) * PX }));
const fill = (g: Graphics, b: Box, color: number): Graphics => g.poly(cornersOf(b)).fill(color);

/** A dotted outline while soft, a slab of cold light while solid, and in between towards the edge of Wren's light. */
class GhostArt {
  readonly shape = new Container();
  private readonly outline: Graphics;
  private readonly inside: Graphics;
  private readonly edge: Graphics;
  private readonly shine: Sprite;
  private time: number;
  private bright = 0;

  constructor(private readonly box: Box) {
    const { x, y, hw, hh } = box;
    const inner = { ...box, hw: hw - 0.03, hh: hh - 0.03 };
    const noise = noiseFrom(Math.round(x * 100 + y * 10));
    this.time = noise() * 9;
    this.inside = fill(new Graphics(), box, 0x79c9bd);
    // Stones and runes that shimmer in it.
    const isTall = hh > hw;
    const long = 2 * Math.max(hw, hh);
    const count = Math.max(1, Math.round(long / 0.5));
    for (let i = 0; i < count; i++) {
      const at = -long / 2 + ((i + 0.5) * long) / count;
      const [sx, sy] = [(isTall ? x : x + at) * PX, -(isTall ? y + at : y) * PX];
      const [w, h] = isTall ? [hw * 2 * PX - 9, (long / count) * PX - 5] : [(long / count) * PX - 5, hh * 2 * PX - 9];
      this.inside.roundRect(sx - w / 2, sy - h / 2, w, h, 5).fill(mix(0x9fe3d6, COLOR.ghost, noise()));
      this.inside.circle(sx, sy, 4.5).stroke({ width: 2, color: 0x4f9c94 }).moveTo(sx, sy - 7).lineTo(sx, sy + 7).stroke({ width: 1.6, color: 0x4f9c94 });
    }
    this.edge = new Graphics().poly(cornersOf(inner)).stroke({ width: 5, color: 0xf2fffb, join: 'round' });
    this.outline = dashes(new Graphics(), cornersOf(inner), 3, 12).stroke({ width: 5.5, color: 0xffffff, cap: 'round' });
    this.shine = new Sprite({ texture: lightTexture(), anchor: 0.5, tint: 0x58c8b4, blendMode: 'add' });
    this.shine.position.set(x * PX, -y * PX);
    this.shine.setSize((hw * 2 + 1.5) * PX, (hh * 2 + 1.5) * PX);
    this.shape.addChild(this.shine, this.inside, this.edge, this.outline);
  }

  draw(solid: boolean, wren: Vec, glowing: boolean, dt: number): void {
    this.time += dt;
    // In the light and still soft: somebody, or the chain, is in the way.
    const isBlocked = !solid && glowing && isLit(this.box, wren);
    const nearness = solid ? clamp((GLOW_RADIUS - distanceTo(this.box, wren)) / FADE, 0, 1) : 0;
    this.bright = approach(this.bright, solid ? 1 : 0, dt * 6);
    this.inside.alpha = solid ? 0.4 + 0.6 * nearness : isBlocked ? 0.25 : 0.07;
    this.edge.visible = solid && nearness === 1;
    this.outline.visible = !this.edge.visible;
    this.outline.tint = isBlocked ? COLOR.danger : solid ? COLOR.light : COLOR.ghost;
    this.outline.alpha = solid || isBlocked ? 1 : 0.68 + 0.22 * Math.sin(this.time * 1.7);
    this.inside.tint = isBlocked ? COLOR.danger : 0xffffff;
    this.shine.alpha = 0.1 + 0.28 * this.bright * (0.9 + 0.1 * Math.sin(this.time * 3));
  }
}

/** Old planks, with a few fine lines, that crack more and more and fall to pieces. */
class FloorArt {
  readonly shape = new Container();
  private readonly floor = new Container();
  private readonly cracks: Graphics[];
  private readonly pieces: { shape: Graphics; from: Vec; v: Vec; spin: number }[];
  private was = 0;
  private time = 0;
  /** Seconds since it broke. */
  private falling = FALL_TIME;
  /** Where it will be again: in tall rooms the planks come back. */
  private readonly ghost: Graphics | null;
  /** How much of it is back, from 0 to 1. */
  private back = 1;

  constructor(box: Box, mends: boolean) {
    const { x, y, hw, hh } = box;
    const noise = noiseFrom(Math.round(x * 100 + y * 10));
    const [left, top, w, h] = [(x - hw) * PX, -(y + hh) * PX, hw * 2 * PX, hh * 2 * PX];
    const wood = new Graphics().rect(left, top, w, h).fill(COLOR.ink);
    const planks = Math.max(1, Math.round(hw * 2 / 0.55));
    for (let i = 0; i < planks; i++) {
      const [px, pw] = [left + (w * i) / planks + 1.5, w / planks - 3];
      const color = mix(COLOR.wood, i % 2 ? 0x8a5f3f : 0x5b3b29, noise() * 0.8);
      wood.roundRect(px, top + noise() * 1.5, pw, h - 2 - noise() * 4, 3).fill(color);
      for (let n = 0; n < 3; n++) {
        const gy = top + h * (0.3 + 0.22 * n + 0.08 * noise());
        wood.moveTo(px + 4, gy).quadraticCurveTo(px + pw / 2, gy + (noise() - 0.5) * 7, px + pw - 4, gy);
      }
      wood.stroke({ width: 1.6, color: mix(color, COLOR.ink, 0.45) });
      for (const nx of [px + 6, px + pw - 6]) wood.circle(nx, top + h * 0.2, 2).fill(COLOR.ink);
    }
    wood.moveTo(left + 1, top + 1).lineTo(left + w - 1, top + 1).stroke({ width: 4, color: COLOR.woodLight });
    this.floor.addChild(wood);
    // From the top to the bottom, with a bend or two. The first are there from the start.
    const line = (i: number, of: number, width: number): Graphics => {
      const g = new Graphics();
      let px = x - hw + (2 * hw * (i + 0.25 + 0.5 * noise())) / of;
      g.moveTo(px * PX, -(y + hh) * PX);
      for (let n = 1; n <= 3; n++) {
        px = clamp(px + (noise() - 0.5) * 0.35, x - hw + 0.03, x + hw - 0.03);
        g.lineTo(px * PX, -(y + hh - (2 * hh * n) / 3) * PX);
      }
      return g.stroke({ width, color: COLOR.ink, join: 'round', cap: 'round' });
    };
    const few = Math.max(2, Math.round(hw * 2));
    this.floor.addChild(...Array.from({ length: few }, (_, i) => line(i, few, 3)));
    // In an order that does not run from left to right.
    this.cracks = Array.from({ length: CRACKS }, (_, i) => line((i * 4) % CRACKS, CRACKS, 6));
    this.floor.addChild(...this.cracks);

    const across = Math.max(2, Math.round((hw * 2) / 0.4));
    this.pieces = Array.from({ length: across * 2 }, (_, i) => {
      const [w, h] = [(2 * hw) / across, hh];
      const from = { x: x - hw + w * ((i % across) + 0.5), y: y + (i < across ? hh / 2 : -hh / 2) };
      const cut = (): number => 0.36 + 0.16 * noise();
      const shape = new Graphics()
        .poly([-w * cut(), -h * cut(), w * cut(), -h * cut(), w * cut(), h * cut(), -w * cut(), h * cut()].map((n) => n * PX))
        .fill(i < across ? 0x8a5f3f : COLOR.wood)
        .stroke({ width: 3, color: COLOR.ink });
      return { shape, from, v: { x: (noise() - 0.5) * 3, y: (noise() - 0.6) * 2 }, spin: (noise() - 0.5) * 9 };
    });
    this.ghost = mends ? dashes(new Graphics(), cornersOf({ ...box, hw: hw - 0.03, hh: hh - 0.03 }), 10, 14).stroke({ width: 3, color: COLOR.woodLight, cap: 'round' }) : null;
    if (this.ghost) this.shape.addChild(this.ghost);
    this.shape.addChild(this.floor, ...this.pieces.map((p) => p.shape));
  }

  draw(cracked: number, isNew: boolean, dt: number): void {
    const isBroken = cracked === BROKEN;
    this.time += dt;
    if (isNew || !isBroken) this.falling = FALL_TIME;
    else if (this.was !== BROKEN) this.falling = 0;
    else this.falling = Math.min(FALL_TIME, this.falling + dt);
    this.back = isBroken ? 0 : isNew ? 1 : approach(this.back, 1, dt * 3);
    this.was = cracked;
    if (this.ghost) {
      this.ghost.visible = isBroken;
      this.ghost.alpha = 0.3 + 0.12 * Math.sin(this.time * 3);
    }

    this.floor.visible = !isBroken;
    this.floor.alpha = 0.35 + 0.65 * this.back;
    // It trembles before it goes, by no more than what an edge may be off.
    this.floor.y = isBroken ? 0 : cracked * 2.4 * Math.sin(this.time * 70);
    this.cracks.forEach((g, i) => (g.visible = cracked * CRACKS > i));
    const t = this.falling;
    for (const { shape, from, v, spin } of this.pieces) {
      shape.visible = t < FALL_TIME;
      shape.position.set((from.x + v.x * t) * PX, -(from.y + v.y * t - (GRAVITY * t * t) / 2) * PX);
      shape.rotation = spin * t;
      shape.alpha = 1 - t / FALL_TIME;
    }
  }
}

/**
 * The way out: an arch in the wall with warm light behind it, wide enough for two. Over it hang two lanterns on one chain,
 * an orange one and a blue one. Each lights up when its hero is here; when both do, the light comes out to them.
 */
class DoorArt {
  readonly shape = new Container();
  private readonly exit: Box;
  private readonly inside: Sprite;
  private readonly shine: Sprite;
  private readonly lamps: { shape: Sprite; light: Sprite; on: number; color: number }[];
  private readonly words: Text;
  private time = 0;
  private both = 0;

  constructor(exit: Box, stone: number) {
    this.exit = exit;
    const [x, bottom] = [exit.x * PX, -(exit.y - exit.hh) * PX];
    const [hw, h] = [Math.min(exit.hw, 1.1) * 84, Math.min(exit.hh * 2, 1.6) * PX];
    const spring = -h * 0.46;
    /** The pointed arch, `more` larger, from the middle of the sill. */
    const arch = (c: Brush, more: number): void => {
      c.beginPath();
      c.moveTo(-hw - more, 0);
      c.lineTo(-hw - more, spring);
      c.bezierCurveTo(-hw - more, spring - h * 0.4, -hw * 0.34, -h * 1.02 - more, 0, -h * 1.16 - more * 1.3);
      c.bezierCurveTo(hw * 0.34, -h * 1.02 - more, hw + more, spring - h * 0.4, hw + more, spring);
      c.lineTo(hw + more, 0);
      c.closePath();
    };
    const noise = noiseFrom(Math.round(exit.x * 31 + exit.y * 7));
    const [w, tall] = [2 * hw + 60, h * 1.16 + 40];
    const picture = (name: string, draw: (c: Brush) => void): Sprite => {
      const sprite = part(`${name} ${hw} ${h} ${stone} ${exit.x} ${exit.y}`, w, tall, w / 2, tall, draw, 2.5);
      sprite.position.set(x, bottom);
      return sprite;
    };
    const frame = picture('arch', (c) => {
      c.save();
      arch(c, 21);
      c.fillStyle = css(COLOR.ink);
      c.fill();
      c.clip();
      // Wedges of stone that all point to the middle.
      const count = 17;
      for (let i = 0; i < count; i++) {
        const [a, b] = [i, i + 1].map((n) => Math.PI * (1 + n / count));
        const far = 2 * h;
        const middle = { x: 0, y: -h * 0.42 };
        c.beginPath();
        c.moveTo(middle.x + 1.6 * Math.cos((a + b) / 2), middle.y);
        c.lineTo(middle.x + far * Math.cos(a + 0.014), middle.y + far * Math.sin(a + 0.014));
        c.lineTo(middle.x + far * Math.cos(b - 0.014), middle.y + far * Math.sin(b - 0.014));
        c.closePath();
        c.fillStyle = css(mix(stone, i % 2 ? COLOR.ink : 0xc09a78, noise() * 0.3));
        c.fill();
      }
      for (const side of [-1, 1]) {
        for (let y = 0; y > -h * 0.42; y -= h * 0.14) {
          c.fillStyle = css(mix(stone, COLOR.ink, noise() * 0.3));
          c.fillRect(side * (hw + 11) - 12, y - h * 0.14 + 2, 24, h * 0.14 - 3);
        }
      }
      c.restore();
      arch(c, 20);
      c.strokeStyle = css(COLOR.ink);
      c.lineWidth = 4;
      c.stroke();
      arch(c, 3);
      c.fillStyle = css(COLOR.ink);
      c.fill();
    });
    // Warm light, and steps in it that lead on upwards.
    this.inside = picture('way out', (c) => {
      arch(c, 0);
      c.clip();
      const fall = c.createRadialGradient(0, -h * 0.5, 4, 0, -h * 0.42, h * 0.86);
      for (const [r, color] of [[0, '#f0b56a'], [0.3, '#d98a45'], [0.65, '#a65530'], [1, '#5c2a22']] as const) fall.addColorStop(r, color);
      c.fillStyle = fall;
      c.fillRect(-hw, -h * 1.3, 2 * hw, h * 1.3);
      for (let i = 4; i >= 0; i--) {
        const [half, y] = [hw * (0.98 - 0.13 * i), -h * 0.082 * i];
        c.fillStyle = css(mix(0x5a2e22, 0xd98d4a, i * 0.2));
        c.fillRect(-half, y - h * 0.082, 2 * half, h * 0.084);
        c.fillStyle = 'rgb(255 214 150 / 0.55)';
        c.fillRect(-half, y - h * 0.082, 2 * half, 2.4);
      }
      // The arch throws its shadow inwards.
      arch(c, 0);
      c.strokeStyle = 'rgb(60 22 14 / 0.35)';
      c.lineWidth = 14;
      c.stroke();
    });
    this.shine = new Sprite({ texture: lightTexture(), anchor: 0.5, tint: COLOR.glow, blendMode: 'add' });
    this.shine.position.set(x, bottom - h * 0.45);
    this.shape.addChild(frame, this.inside, this.shine);

    const chain = new Graphics();
    const high = bottom - h * 1.16 - 52;
    chain.moveTo(x - 34, high + 4).quadraticCurveTo(x, high + 26, x + 34, high + 4).stroke({ width: 5, color: COLOR.ink });
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      chain.ellipse(x - 34 + 68 * t, high + 4 + 44 * t * (1 - t), 3.4, 2.2);
    }
    chain.stroke({ width: 1.8, color: COLOR.chain });
    this.shape.addChild(chain);
    this.lamps = [COLOR.wren, COLOR.bodkin].map((color, i) => {
      const light = new Sprite({ texture: lightTexture(), anchor: 0.5, tint: color, blendMode: 'add' });
      const shape = lanternSprite();
      const place = { x: x + (i === 0 ? -34 : 34), y: high + 22 };
      light.position.copyFrom(place);
      light.setSize(130);
      shape.position.copyFrom(place);
      shape.scale.set(shape.scale.x * 1.15);
      this.shape.addChild(light, shape);
      return { shape, light, on: 0, color };
    });
    this.words = new Text({
      text: 'Meet here',
      anchor: { x: 0.5, y: 1 },
      resolution: 3 * window.devicePixelRatio,
      style: { fontFamily: 'Georgia, Times New Roman, serif', fontStyle: 'italic', fontSize: 15, fill: COLOR.light, stroke: { color: COLOR.ink, width: 3.5, join: 'round' } },
    });
    this.words.position.set(x, high - 6);
    this.shape.addChild(this.words);
  }

  draw(heroes: Vec[], chained: boolean, isNew: boolean, dt: number): void {
    this.time += dt;
    const { exit } = this;
    const here = heroes.map((p) => Math.abs(p.x - exit.x) <= exit.hw && Math.abs(p.y - exit.y) <= exit.hh);
    this.lamps.forEach((lamp, i) => {
      lamp.on = isNew ? (here[i] ? 1 : 0) : approach(lamp.on, here[i] ? 1 : 0, dt * 5);
      lamp.shape.tint = mix(mix(lamp.color, COLOR.ink, 0.5), mix(lamp.color, 0xffffff, 0.45), lamp.on);
      lamp.light.alpha = 0.12 + 0.75 * lamp.on * (0.94 + 0.06 * Math.sin(this.time * 9 + i));
    });
    this.both = approach(this.both, here.every((h) => h) && chained ? 1 : 0, dt * 3);
    this.inside.tint = mix(0xb8a89e, 0xffffff, this.both);
    this.shine.setSize((2.6 + 1.5 * this.both) * 1.5 * PX);
    this.shine.alpha = 0.22 + 0.2 * this.both + 0.03 * Math.sin(this.time * 6);
    this.words.alpha = 0.8 * (1 - this.both);
  }
}

/** The bell cut open, so that the clapper is seen in it, and a star on it for each stroke that it takes. */
class BellArt {
  readonly shape = new Container();
  private readonly clapper = new Container();
  private readonly body = new Container();
  private readonly shine: Sprite;
  private readonly wave: Graphics;
  private readonly stars: { shape: Graphics; light: Sprite }[];
  private rung = 0;
  /** Seconds since the last stroke, and on which side that was. */
  private since = RING_TIME;
  private side = 1;
  private readonly reach: number;
  private readonly drop: number;

  /** `floor`: the height that it comes to lie on, if it is loose. */
  constructor(
    private readonly bell: Bell,
    private readonly floor: number,
  ) {
    const { at, clapper, swings, loose } = bell;
    // On its side, one that is loose has the mouth to the left.
    const drop = loose ? at.x - clapper.x : at.y - clapper.y;
    const hw = loose ? clapper.hh : clapper.hw;
    const hh = loose ? clapper.hw : clapper.hh;
    this.drop = drop * PX;
    this.shape.position.set(at.x * PX, -at.y * PX);
    /** Where the clapper touches the bell. */
    this.reach = (drop * Math.sin(BELL_STRIKE) + hw * Math.cos(BELL_STRIKE)) * PX;
    const [w, h] = [this.reach + 9, drop * PX];
    /** The outer line of the bell, `more` pixels further out. */
    const line = (g: Graphics, more: number): Graphics =>
      g
        .moveTo(-w - 22 - more, h + 12)
        .quadraticCurveTo(-w - more, h - 10, -w * 0.82 - more, h * 0.55)
        .bezierCurveTo(-w * 0.72 - more, h * 0.05, -w * 0.4 - more * 0.4, -26 - more, 0, -26 - more)
        .bezierCurveTo(w * 0.4 + more * 0.4, -26 - more, w * 0.72 + more, h * 0.05, w * 0.82 + more, h * 0.55)
        .quadraticCurveTo(w + more, h - 10, w + 22 + more, h + 12);
    const bronze = new Graphics();
    // Its beam and the strap that holds it.
    bronze.roundRect(-w * 0.7, -86, w * 1.4, 26, 5).fill(0x3a2a22).stroke({ width: 4, color: COLOR.ink });
    bronze.moveTo(-w * 0.62, -81).lineTo(w * 0.62, -82).stroke({ width: 3, color: 0x7a5538 });
    bronze.roundRect(-13, -64, 26, 36, 6).fill(COLOR.bronzeDeep).stroke({ width: 4, color: COLOR.ink });
    // The hollow inside, dark at the top; then the rim of the cut.
    line(bronze, 0).closePath().fill({ color: 0x2c2230, alpha: 0.72 });
    for (let i = 1; i < 5; i++) {
      const y = h * (0.16 + 0.2 * i);
      const half = w * (0.5 + 0.095 * i);
      bronze.moveTo(-half, y).quadraticCurveTo(0, y + 16, half, y);
    }
    bronze.stroke({ width: 2.5, color: COLOR.bronzeDeep, alpha: 0.75 });
    line(bronze, 7).stroke({ width: 23, color: COLOR.ink, cap: 'round', join: 'round' });
    line(bronze, 7).stroke({ width: 16, color: COLOR.bronze, cap: 'round', join: 'round' });
    line(bronze, 11).stroke({ width: 4, color: COLOR.bronzeLight, cap: 'round', join: 'round' });
    line(bronze, 2).stroke({ width: 3, color: COLOR.bronzeDeep, cap: 'round', join: 'round' });
    this.shine = new Sprite({ texture: lightTexture(), anchor: 0.5, tint: 0xffb347, blendMode: 'add' });
    this.shine.position.set(0, h * 0.5);
    this.shine.setSize(w * 5, h * 2.3);
    this.wave = new Graphics().circle(0, 0, 40).stroke({ width: 6, color: COLOR.bronzeLight });

    const [cw, ch] = [hw * PX, hh * PX];
    const rod = (width: number, color: number): Graphics => new Graphics().moveTo(0, 0).lineTo(0, h).stroke({ width, color, cap: 'round' });
    this.clapper.addChild(
      rod(12, COLOR.ink),
      rod(6, 0xb9a58a),
      new Graphics()
        .roundRect(-cw, h - ch, cw * 2, ch * 2, 9)
        .fill(0x8f7a62)
        .stroke({ width: 5, color: COLOR.ink, alignment: 1 })
        .roundRect(-cw + 5, h - ch + 5, cw * 0.5, ch * 2 - 12, 4)
        .fill(0xcdb795)
        .rect(-cw + 2, h - ch, cw * 2 - 4, 4)
        .fill(COLOR.light),
      new Graphics().circle(0, 0, 9).fill(0xb9a58a).stroke({ width: 4, color: COLOR.ink }),
    );
    this.stars = Array.from({ length: swings }, (_, i) => {
      const x = (i - (swings - 1) / 2) * 34;
      const y = h * 0.3 + 0.012 * x * x * 0.3;
      const shape = new Graphics().star(0, 0, 5, 11, 5).fill(0xffffff).stroke({ width: 2.5, color: COLOR.ink });
      const light = new Sprite({ texture: lightTexture(), anchor: 0.5, tint: COLOR.glow, blendMode: 'add' });
      shape.position.set(x, y);
      light.position.set(x, y);
      light.setSize(76);
      return { shape, light };
    });
    this.body.addChild(bronze, ...this.stars.flatMap((s) => [s.light, s.shape]));
    this.shape.addChild(this.shine, this.body, this.wave, this.clapper);
  }

  /** A loose one falls with the tower, `since` seconds long, bounces once, and lies there behind the heroes. */
  fall(since: number): void {
    const { at, loose } = this.bell;
    if (!loose) return;
    const rest = this.floor + (this.reach + 9) / PX;
    const time = Math.sqrt((2 * Math.max(0, at.y - rest)) / GRAVITY);
    const after = since - time;
    const hop = after > 0 && after < BOUNCE_TIME ? (GRAVITY / 2) * after * (BOUNCE_TIME - after) : 0;
    const y = after < 0 ? at.y - (GRAVITY / 2) * since * since : rest + hop;
    this.shape.position.set(at.x * PX, -y * PX);
    this.shape.rotation = Math.PI / 2 + (after > 0 ? 0.12 * Math.exp(-3 * Math.min(after, 9)) * Math.sin(after * 14) : 0);
    this.shape.alpha = after > 0 ? Math.max(0.5, 1 - after) : 1;
  }

  draw(angle: number, rung: number, isNew: boolean, dt: number): void {
    this.since = Math.min(RING_TIME, this.since + dt);
    // A stroke is where the clapper stands still for a moment, also when all lights are on already.
    const strikes = Math.abs(angle) >= BELL_STRIKE - 1e-9;
    if (isNew) this.since = RING_TIME;
    else if (strikes && this.since > 0.2) {
      this.since = 0;
      this.side = Math.sign(angle);
    }
    this.rung = approach(this.rung, rung, isNew ? Infinity : dt * 8);

    // On the screen, angles go the other way.
    this.clapper.rotation = -angle;
    const loud = 1 - this.since / RING_TIME;
    const full = rung >= this.stars.length ? 1 : 0;
    this.shine.alpha = 0.16 + 0.5 * loud + 0.3 * full;
    this.body.rotation = this.side * loud * 0.05 * Math.cos(this.since * 40);
    this.wave.visible = loud > 0;
    this.wave.position.set(this.side * this.reach, this.drop);
    this.wave.scale.set(1 + 3 * (1 - loud));
    this.wave.alpha = loud;
    this.stars.forEach(({ shape, light }, i) => {
      const on = clamp(this.rung - i, 0, 1);
      shape.tint = mix(COLOR.bronzeDeep, 0xfff0b8, on);
      shape.scale.set(1 + 0.25 * on);
      light.alpha = 0.85 * on;
    });
  }
}
