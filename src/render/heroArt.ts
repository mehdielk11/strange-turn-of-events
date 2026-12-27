import { Container, Graphics, MeshPlane, Sprite, Text } from 'pixi.js';
import type { Vec } from '../sim/math';
import type { HeroView } from '../sim/world';
import type { Cut, Kit, PartName } from './heroParts';
import { BODKIN, HeroPose, WREN, type Around, type Body, type Limb } from './heroPose';
import { approach, clamp, ease, PX } from './look';
import { COLOR } from './palette';

/** Seconds in which a hero turns round. */
const TURN_TIME = 0.09;
/** With this much of the grip left, hands begin to tremble: it is the last second. */
const TIRED = 1 / 3;
/** What lies on the far side of the body is a little darker. */
const FAR = 0x93a0b8;

/** How a hero differs from the other, beside the parts. Places are in units from the joint of the neck. */
type Looks = {
  title: string;
  color: number;
  build: typeof WREN;
  /** Where the hat, or the plume, sits. */
  hat: Vec;
  eyes: { x: number; y: number; w: number; h: number }[];
  /** What the eyes look like when they are shut. */
  lid: { fill: number; line: number };
  /** The line of light round the hero. */
  halo: number;
};

const LOOKS: Record<'wren' | 'bodkin', Looks> = {
  wren: {
    title: 'Wren',
    color: COLOR.wren,
    build: WREN,
    hat: { x: 2, y: -23 },
    eyes: [{ x: 3.6, y: -14, w: 3, h: 4.2 }, { x: 11, y: -14, w: 3, h: 4.2 }],
    lid: { fill: COLOR.skin, line: 0x5a2a1c },
    halo: 0xffd9a0,
  },
  bodkin: {
    title: 'Bodkin',
    color: COLOR.bodkin,
    build: BODKIN,
    hat: { x: 1, y: -33 },
    eyes: [{ x: 2.8, y: -16.3, w: 3, h: 3.2 }, { x: 9.6, y: -16.3, w: 3, h: 3.2 }],
    lid: { fill: COLOR.ink, line: 0xb9ae88 },
    halo: 0xcfe6ff,
  },
};

/** A part of a puppet, with the line of light that shows round it where nothing else is behind. */
class PartArt {
  readonly shape: Sprite;
  readonly halo: Sprite;
  private readonly cut: Cut;
  /** The way from one joint to the next in the picture. */
  private readonly way: number;

  constructor(cut: Cut, isFar: boolean) {
    this.cut = cut;
    const { from, to, texture } = cut;
    const anchor = { x: from.x / texture.width, y: from.y / texture.height };
    this.shape = new Sprite({ texture, anchor, tint: isFar ? FAR : 0xffffff });
    this.halo = new Sprite({ texture: cut.halo, anchor });
    this.way = to ? Math.atan2(to.y - from.y, to.x - from.x) : 0;
    this.scale(cut.scale);
  }

  set iron(on: boolean) {
    this.shape.texture = on ? this.cut.iron : this.cut.texture;
  }

  /** From one joint to the next. */
  along(from: Vec, to: Vec): void {
    const { cut, way } = this;
    if (cut.to) this.scale(Math.hypot(to.x - from.x, to.y - from.y) / Math.hypot(cut.to.x - cut.from.x, cut.to.y - cut.from.y));
    this.put(from, Math.atan2(to.y - from.y, to.x - from.x) - way);
  }

  put({ x, y }: Vec, rotation: number): void {
    for (const s of [this.shape, this.halo]) {
      s.position.set(x, y);
      s.rotation = rotation;
    }
  }

  private scale(units: number): void {
    this.shape.scale.set(units);
    this.halo.scale.set(units);
  }
}

const ACROSS = 5;
const DOWN = 7;
/** Something soft, which bends the more the further it is from where it is fixed: hat, plume, cloak. */
class SoftArt {
  readonly shape: MeshPlane;
  readonly halo: MeshPlane;
  private readonly cut: Cut;
  /** Each corner of the net at rest, from the joint, and how far along it is: 0 at the joint, 1 at the end. */
  private readonly rest: { x: number; y: number; far: number }[] = [];

  constructor(cut: Cut) {
    this.cut = cut;
    const { from, to, texture } = cut;
    const [wx, wy] = [to!.x - from.x, to!.y - from.y];
    const square = wx * wx + wy * wy;
    this.shape = new MeshPlane({ texture, verticesX: ACROSS, verticesY: DOWN });
    this.halo = new MeshPlane({ texture: cut.halo, verticesX: ACROSS, verticesY: DOWN });
    for (let i = 0; i < ACROSS * DOWN; i++) {
      const x = ((i % ACROSS) / (ACROSS - 1)) * texture.width - from.x;
      const y = (Math.floor(i / ACROSS) / (DOWN - 1)) * texture.height - from.y;
      this.rest.push({ x, y, far: Math.max(0, (x * wx + y * wy) / square) });
    }
    for (const mesh of [this.shape, this.halo]) {
      mesh.autoResize = false;
      mesh.scale.set(cut.scale);
    }
  }

  set iron(on: boolean) {
    this.shape.texture = on ? this.cut.iron : this.cut.texture;
  }

  /** `bend` is how far the end is turned from where it is at rest, in radians. */
  put({ x, y }: Vec, rotation: number, bend: number): void {
    for (const mesh of [this.shape, this.halo]) {
      mesh.position.set(x, y);
      mesh.rotation = rotation;
      const places = mesh.geometry.positions;
      this.rest.forEach(({ x, y, far }, i) => {
        const a = bend * Math.min(1.5, far) ** 1.4;
        const [cos, sin] = [Math.cos(a), Math.sin(a)];
        places[2 * i] = x * cos - y * sin;
        places[2 * i + 1] = x * sin + y * cos;
      });
      mesh.geometry.getBuffer('aPosition').update();
    }
  }
}

type Pair = { near: PartArt; far: PartArt };

/** A puppet of cut-out parts on a skeleton. It is drawn as if it faced right, 100 to the metre, with its middle at 0, 0. */
export class HeroArt {
  readonly figure = new Container();
  readonly name: Text;
  readonly pose: HeroPose;
  private readonly looks: Looks;
  /** Turned round to the left with the hero, and tipped with a hero who hangs. */
  private readonly body = new Container();
  private readonly halos = new Container({ alpha: 0.62 });
  private readonly parts: (PartArt | SoftArt)[] = [];
  private readonly torso: PartArt;
  private readonly head: PartArt;
  private readonly hat: SoftArt;
  private readonly cloak: SoftArt | null;
  private readonly limbs: Record<'upper' | 'fore' | 'thigh' | 'shin' | 'foot', Pair>;
  private readonly lantern: PartArt | null;
  private readonly lids = new Graphics();
  /** On the belt: here the chain ends. */
  private readonly ring = new Graphics().circle(0, 0, 4.6).fill(COLOR.ink).circle(0, 0, 2.8).stroke({ width: 2.2, color: COLOR.chain });
  /** How much of the grip is left, beside the head. */
  private readonly grip = new Graphics();
  private time = 0;
  private facing = 1;
  private turned = 1;
  private nextBlink = 2;
  /** Where loose things are blown to: late after the hero's speed, and past it before they come to rest. */
  private readonly wind = { x: 0, y: 0, vx: 0, vy: 0 };
  private carried: Vec = { x: 0, y: 0 };

  constructor(who: 'wren' | 'bodkin', kit: Kit) {
    const looks = (this.looks = LOOKS[who]);
    this.pose = new HeroPose(looks.build);
    this.name = nameTag(looks.title, looks.color);

    const part = (name: PartName, isFar = false): PartArt => this.add(new PartArt(kit[name]!, isFar));
    const pair = (name: PartName): Pair => ({ far: part(name, true), near: part(name) });
    this.limbs = { upper: pair('upper'), fore: pair('fore'), thigh: pair('thigh'), shin: pair('shin'), foot: pair('foot') };
    this.cloak = kit.cloak ? this.add(new SoftArt(kit.cloak)) : null;
    this.torso = part('torso');
    this.head = part('head');
    this.hat = this.add(new SoftArt(kit.hat!));
    this.lantern = kit.lantern ? part('lantern') : null;

    const { upper, fore, thigh, shin, foot } = this.limbs;
    // From the back to the front. A plume comes out behind the helmet, a hat sits on the head.
    const isHat = who === 'wren';
    const order = [
      upper.far, fore.far, thigh.far, shin.far, foot.far, thigh.near, shin.near, foot.near, this.torso, this.cloak, this.ring,
      isHat ? null : this.hat, this.head, this.lids, isHat ? this.hat : null, this.lantern, upper.near, fore.near,
    ];
    for (const p of this.parts) this.halos.addChild(p.halo);
    this.body.addChild(this.halos);
    for (const p of order) if (p) this.body.addChild(p instanceof Graphics ? p : p.shape);
    this.figure.addChild(this.body, this.grip);
  }

  draw(hero: HeroView, around: Around, isNew: boolean, dt: number): void {
    this.time += dt;
    if (isNew) {
      this.pose.forget();
      Object.assign(this.wind, { x: 0, y: 0, vx: 0, vy: 0 });
    }
    const body = this.pose.take(hero, around, dt);
    const { side } = this.pose;
    this.facing = isNew ? side : approach(this.facing, side, (2 * dt) / TURN_TIME);
    this.blow(hero, dt);
    this.figure.position.set(hero.pos.x * PX, -hero.pos.y * PX);
    // Never quite edge on.
    this.body.scale.x = Math.abs(this.facing) < 0.25 ? 0.25 * side : this.facing;
    this.body.rotation = body.turn * side;
    for (const p of this.parts) p.iron = hero.heavy;
    this.halos.tint = hero.heavy ? 0xffc38a : hero.glowing ? COLOR.lamp : this.looks.halo;
    this.halos.alpha = hero.heavy ? 1 : 0.62;
    this.dress(body);
    this.look(body, dt);
    if (this.lantern) this.carry(hero, body, dt);
    this.drawGrip(hero, -side);
  }

  private add<T extends PartArt | SoftArt>(part: T): T {
    this.parts.push(part);
    return part;
  }

  /** Puts everything where the bones are. */
  private dress(body: Body): void {
    const { upper, fore, thigh, shin, foot } = this.limbs;
    const limb = (a: PartArt, b: PartArt, { root, joint, end }: Limb): void => {
      a.along(root, joint);
      b.along(joint, end);
    };
    limb(upper.near, fore.near, body.nearArm);
    limb(upper.far, fore.far, body.farArm);
    limb(thigh.near, shin.near, body.nearLeg);
    limb(thigh.far, shin.far, body.farLeg);
    foot.near.put(body.nearLeg.end, body.nearToe);
    foot.far.put(body.farLeg.end, body.farToe);
    this.torso.along(body.hip, body.shoulder);
    const { wind } = this;
    this.cloak?.put(body.shoulder, body.lean * 0.5, clamp(-wind.x * 0.055 - wind.y * 0.035 * Math.sign(-wind.x || 1), -0.5, 1.5));
  }

  private look(body: Body, dt: number): void {
    const { pose, looks, head, hat, wind } = this;
    this.turned = approach(this.turned, pose.looksBack ? -1 : 1, dt * 12);
    const flip = Math.abs(this.turned) < 0.3 ? 0.3 * Math.sign(this.turned || 1) : this.turned;
    const tilt = (body.tilt + pose.gaze.y * 0.22) * Math.sign(flip);
    head.put(body.shoulder, tilt * Math.sign(flip));
    for (const s of [head.shape, head.halo]) s.scale.x = Math.abs(s.scale.y) * flip;
    /** A place on the head. */
    const on = ({ x, y }: Vec): Vec => {
      const [cos, sin] = [Math.cos(tilt * Math.sign(flip)), Math.sin(tilt * Math.sign(flip))];
      return { x: body.shoulder.x + x * flip * cos - y * sin, y: body.shoulder.y + x * flip * sin + y * cos };
    };
    const sway = Math.sin(this.time * 2.1) * 0.05;
    hat.put(on(looks.hat), tilt * Math.sign(flip), clamp(wind.x * 0.05 + wind.y * 0.022, -0.8, 0.8) * Math.sign(flip) + sway);
    for (const s of [hat.shape, hat.halo]) s.scale.x = Math.abs(s.scale.y) * flip;

    this.nextBlink -= dt;
    if (this.nextBlink < -0.13) this.nextBlink = 1.4 + Math.random() * 3.4;
    this.lids.visible = this.nextBlink < 0 || pose.doing === 'cheer';
    if (!this.lids.visible) return;
    this.lids.clear();
    for (const { x, y, w, h } of looks.eyes) {
      const [at, left, right, low] = [on({ x, y }), on({ x: x - w, y }), on({ x: x + w, y }), on({ x, y: y + h * (pose.doing === 'cheer' ? -0.8 : 0.6) })];
      this.lids.ellipse(at.x, at.y, w, h).fill(looks.lid.fill);
      this.lids.moveTo(left.x, left.y).quadraticCurveTo(low.x, low.y, right.x, right.y).stroke({ width: 1.7, color: looks.lid.line, cap: 'round' });
    }
  }

  /** The lantern is in one hand, or on the belt when both are needed. */
  private carry(hero: HeroView, body: Body, dt: number): void {
    const isHeld = hero.glowing || !this.pose.busy;
    const to = isHeld ? body.nearArm.end : { x: body.hip.x - 9, y: body.hip.y - 5 };
    const time = isHeld ? 0.02 : 0.05;
    this.carried = { x: ease(this.carried.x, to.x, dt, time), y: ease(this.carried.y, to.y, dt, time) };
    // It hangs straight down, whatever the hero does, but for its swinging.
    const size = hero.glowing ? 20 : 14.5;
    const a = -body.turn + clamp(-this.wind.x * 0.03, -0.9, 0.9);
    this.lantern!.along(this.carried, { x: this.carried.x - size * Math.sin(a), y: this.carried.y + size * Math.cos(a) });
  }

  /** Where the flame is, in the room; without a lantern, the middle. */
  flame({ pos }: HeroView): Vec {
    if (!this.lantern) return pos;
    const [cos, sin] = [Math.cos(this.body.rotation), Math.sin(this.body.rotation)];
    const [x, y] = [this.carried.x * this.body.scale.x, this.carried.y + 14];
    return { x: pos.x + (x * cos - y * sin) / PX, y: pos.y - (x * sin + y * cos) / PX };
  }

  private blow(hero: HeroView, dt: number): void {
    const { wind } = this;
    const to = { x: -hero.vel.x * this.pose.side * 4, y: hero.vel.y * 3 };
    for (let left = Math.min(dt, 0.1); left > 0; left -= 1 / 120) {
      const h = Math.min(left, 1 / 120);
      wind.vx += ((to.x - wind.x) * 170 - wind.vx * 13) * h;
      wind.vy += ((to.y - wind.y) * 170 - wind.vy * 13) * h;
      wind.x += wind.vx * h;
      wind.y += wind.vy * h;
    }
  }

  /** A ring that runs out. It is there as long as any of it is missing. */
  private drawGrip({ grip, grabbing }: HeroView, side: number): void {
    this.grip.visible = grabbing || grip < 1;
    if (!this.grip.visible) return;
    const [x, y, r] = [44 * side, -40, 11];
    this.grip.clear().circle(x, y, r).stroke({ width: 11, color: COLOR.ink });
    if (grip === 0) this.grip.circle(x, y, r).stroke({ width: 4, color: COLOR.danger });
    else {
      const from = -Math.PI / 2;
      this.grip
        .moveTo(x, y - r)
        .arc(x, y, r, from, from + 2 * Math.PI * grip)
        .stroke({ width: 5.5, color: grip < TIRED ? COLOR.danger : COLOR.light });
    }
  }
}

function nameTag(words: string, color: number): Text {
  return new Text({
    text: words,
    anchor: { x: 0.5, y: 1 },
    alpha: 0.85,
    resolution: 2 * window.devicePixelRatio,
    style: {
      fontFamily: 'Georgia, Times New Roman, serif',
      fontSize: 13,
      fontWeight: '600',
      fill: color,
      stroke: { color: COLOR.ink, width: 3.5, join: 'round' },
    },
  });
}
