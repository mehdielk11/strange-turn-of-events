import { Application, Container, Graphics, Text } from 'pixi.js';
import { chainAtFirst } from '../sim/chainPath';
import type { Vec } from '../sim/math';
import { solidBoxes, solidIn } from '../sim/props';
import { distanceTo, wallBeside, type Bell, type Box, type Room } from '../sim/room';
import { CHAIN_CLEARANCE, CHAIN_LENGTH, GLOW_RADIUS } from '../sim/tuning';
import type { HeroView, WorldView } from '../sim/world';
import { Camera, rollOf } from './camera';
import { ChainView, LINKS, layLinks } from './chainView';
import { approach, COLOR, PX } from './look';
import { PropsArt } from './propsArt';
import type { Picture } from './roomChange';
import { SignalsArt, type Signs } from './signalsArt';

const LINK_LENGTH = (CHAIN_LENGTH / LINKS) * PX;
/** How far each link reaches over the next, in pixels. */
const LINK_OVERLAP = 6;
/** Seconds in which a hero turns round or takes a stance. */
const TURN_TIME = 0.08;
/** A hero slower than this, in m/s, goes on facing the way it did. */
const FACING_SPEED = 0.3;
/** With this much of the grip left, hands begin to tremble: it is the last second. */
const TIRED = 1 / 3;

/** What is ready of each room before the heroes come into it. `chain` hangs between the places where they start. */
type Ready = { room: Room; picture: Container; props: PropsArt; chain: ChainView };
/** The room that is shown. What moves is made anew whenever the heroes come into it. */
type Place = { room: Room; picture: Container; props: PropsArt; camera: Camera; chainView: ChainView };

/** Draws the room, the heroes and the chain. */
export class Scene {
  private readonly app: Application;
  private readonly host: HTMLElement;
  private readonly rooms: Ready[];
  private place: Place;
  /** What the last frame showed: the point in its middle, and metres from there to its sides. */
  private shown = { x: 0, half: 1 };
  private readonly world = new Container();
  /** As far as Wren's lantern reaches. */
  private readonly glow = new Graphics()
    .circle(0, 0, GLOW_RADIUS * PX)
    .fill({ color: COLOR.lamp, alpha: 0.09 })
    .stroke({ width: 5, color: COLOR.lamp, alpha: 0.6 });
  private readonly chainLine = new Graphics();
  private readonly links = Array.from({ length: LINKS }, (_, i) => new LinkArt(i % 2 === 0));
  /** All of the chain, with the cuffs. */
  private readonly chain = new Container();
  private readonly heroes = [new HeroArt('Wren'), new HeroArt('Bodkin')];
  private readonly exitText = text('Meet here', COLOR.exit);
  private readonly signals = new SignalsArt();
  /** Where in the room a point of the drawing is, going by the last frame. */
  private inRoom = (p: Vec): Vec => p;
  /** Over everything, when it is not quite light. */
  private readonly dark = new Graphics().rect(0, 0, 1, 1).fill(COLOR.back);

  /** For all rooms of a chapter: once it is there, going from one to another takes no time. */
  static async create(host: HTMLElement, rooms: Room[]): Promise<Scene> {
    const app = new Application();
    await app.init({ background: COLOR.back, antialias: true, autoDensity: true, autoStart: false });
    host.append(app.canvas);
    return new Scene(app, host, rooms);
  }

  /** Makes and drops an empty picture. */
  static async warmUp(): Promise<void> {
    const app = new Application();
    await app.init({ width: 1, height: 1, antialias: true, autoStart: false });
    app.render();
    app.destroy({ removeView: true });
  }

  private constructor(app: Application, host: HTMLElement, rooms: Room[]) {
    this.app = app;
    this.host = host;
    this.rooms = rooms.map((room) => {
      const picture = new Container({ visible: false });
      const props = new PropsArt(room);
      picture.addChild(drawGrid(room), ...(room.topples ? [] : [drawExit(room.exit)]), drawBoxes(room.boxes), props.shape);
      const chain = new ChainView(room.boxes);
      chain.update(chainAtFirst(room), false, 0);
      return { room, picture, props, chain };
    });
    this.place = this.placeIn(0);
    this.chain.addChild(this.chainLine, ...this.links.map((l) => l.shape), ...this.heroes.map((h) => h.cuff));
    this.world.addChild(...this.rooms.map((r) => r.picture), this.glow, ...this.heroes.map((h) => h.figure), this.chain);
    app.stage.addChild(this.world, this.exitText, ...this.heroes.map((h) => h.name), this.signals.shape, this.dark);
    // Pixi prepares a shape when it is first drawn: now, and not in the middle of play. It keeps it for as long as the
    // shape is part of the picture, seen or not.
    for (const { picture } of this.rooms) {
      picture.visible = true;
      app.render();
      picture.visible = false;
    }
  }

  private placeIn(n: number): Place {
    const { room, picture, props, chain } = this.rooms[n];
    return { room, picture, props, camera: new Camera(room), chainView: chain.copy() };
  }

  /** Where something at `x` is on the screen: from -1 at the left edge to 1 at the right, and beyond if it is not in view. */
  sideOf(x: number): number {
    return (x - this.shown.x) / this.shown.half;
  }

  /** How fast the links of the chain move as they are drawn, in m/s; 0 while there is no chain. */
  get chainSpeed(): number {
    return this.chain.visible ? this.place.chainView.speed : 0;
  }

  /** `dt` is the time since the last frame, in seconds. */
  draw({ view: v, light, isNew }: Picture, dt: number, signs?: Signs): void {
    if (isNew) {
      const before = this.place;
      this.place.picture.visible = false;
      this.place = this.placeIn(v.room);
      // The tower has just fallen: camera and chain turn with it.
      if (v.turned === v.since && before.room.topples) {
        this.place.camera.turnFrom(before.camera);
        this.place.chainView = before.chainView;
        this.place.chainView.turn();
      }
      this.place.picture.visible = true;
    }
    const { width, height } = this.fitToHost();
    if (width === 0 || height === 0) return;
    const [wren, bodkin] = v.heroes;
    const shot = this.place.camera.follow([wren.pos, bodkin.pos], width, height, dt);
    this.shown = { x: shot.x, half: width / 2 / shot.zoom };
    const roll = rollOf(v);
    const [cos, sin] = [Math.cos(roll.angle), Math.sin(roll.angle)];
    const onScreen = (p: Vec): Vec => {
      const [x, y] = [p.x - shot.x + roll.x, p.y - shot.y + roll.y];
      return { x: width / 2 + (x * cos - y * sin) * shot.zoom, y: height / 2 - (x * sin + y * cos) * shot.zoom };
    };
    this.inRoom = (p) => {
      const [x, y] = [(p.x - width / 2) / shot.zoom, (height / 2 - p.y) / shot.zoom];
      return { x: shot.x - roll.x + x * cos + y * sin, y: shot.y - roll.y - x * sin + y * cos };
    };
    this.world.scale.set(shot.zoom / PX);
    this.world.rotation = -roll.angle;
    this.world.position.copyFrom(onScreen({ x: 0, y: 0 }));

    const { room, props } = this.place;
    props.draw(v, isNew, dt);
    this.glow.visible = wren.glowing;
    this.glow.position.set(wren.pos.x * PX, -wren.pos.y * PX);
    const solid = solidBoxes(room, solidIn(room, v));
    const { bends, boxes } = room.bell ? swungWith(room.bell, v.bell!.angle, v.bends, solid) : { bends: v.bends, boxes: solid };
    // One that snaps on is tight for a moment.
    const snapsOn = v.chained && !this.chain.visible && !isNew;
    if (snapsOn) this.place.chainView = new ChainView();
    this.chain.visible = v.chained;
    if (v.chained) this.drawChain([wren.pos, ...bends, bodkin.pos], v.taut || snapsOn, dt, boxes);
    this.heroes.forEach((art, i) => art.pose(v.heroes[i], wallBeside(solid, v.heroes[i].pos)?.side ?? 1, dt));
    // On the screen they stay upright, and go head over heels while the tower turns.
    this.heroes.forEach((art, i) => (art.figure.rotation = roll.angle * (i === 0 ? 5 : -3)));
    this.placeNames(v, onScreen);
    const names = this.heroes.map((h) => h.name);
    if (signs) this.signals.draw(signs, room.hint, v.heroes.map((h) => onScreen(h.pos)), names, this.exitText, onScreen, { width, height }, dt);
    this.dark.visible = light * roll.light < 1;
    this.dark.alpha = 1 - light * roll.light;
    this.dark.scale.set(width, height);
    this.app.render();
  }

  /** The place in the room that is seen at this point of the window. */
  placeAt(client: Vec): Vec {
    const { left, top } = this.host.getBoundingClientRect();
    return this.inRoom({ x: client.x - left, y: client.y - top });
  }

  destroy(): void {
    this.app.destroy({ removeView: true }, { children: true });
  }

  /** The size of the drawing in CSS pixels, brought up to date with the page and the screen it is on. */
  private fitToHost(): { width: number; height: number } {
    const { renderer } = this.app;
    const { clientWidth: width, clientHeight: height } = this.host;
    const resolution = window.devicePixelRatio;
    const { screen } = renderer;
    if (screen.width !== width || screen.height !== height || renderer.resolution !== resolution) {
      renderer.resize(width, height, resolution);
    }
    return { width, height };
  }

  private drawChain(points: Vec[], taut: boolean, dt: number, boxes: Box[]): void {
    const { chainView } = this.place;
    const line = chainView.update(points, taut, dt, boxes);
    const { tightness } = chainView;
    this.chainLine.clear();
    line.forEach((p, i) => (i === 0 ? this.chainLine.moveTo(p.x * PX, -p.y * PX) : this.chainLine.lineTo(p.x * PX, -p.y * PX)));
    // A glow when tight, over a dark thread that leads round corners which the stiff links cut.
    this.chainLine.stroke({ width: 26, color: COLOR.tight, alpha: 0.22 * tightness, cap: 'round', join: 'round' });
    this.chainLine.stroke({ width: 7, color: COLOR.ink, cap: 'round', join: 'round' });
    layLinks(line, LINKS).forEach((place, i) => {
      const { shape, metal } = this.links[i];
      shape.position.set(place.x * PX, -place.y * PX);
      shape.rotation = -place.angle;
      shape.scale.x = Math.max(0.6, (place.length * PX) / LINK_LENGTH);
      metal.tint = mix(COLOR.chain, COLOR.tight, tightness);
    });
  }

  /** Names stand above the heroes' heads. Where words would cover each other, the higher ones make way. */
  private placeNames(v: WorldView, onScreen: (p: Vec) => Vec): void {
    const names = this.heroes.map((h) => h.name);
    names.forEach((name, i) => {
      const { pos } = v.heroes[i];
      name.position.copyFrom(onScreen({ x: pos.x, y: pos.y + 0.62 }));
    });
    const [upper, lower] = v.heroes[0].pos.y >= v.heroes[1].pos.y ? names : [names[1], names[0]];
    raise(upper, lower);
    const { exit, topples } = this.place.room;
    // There is no way out before it falls.
    this.exitText.visible = !topples;
    this.exitText.position.copyFrom(onScreen({ x: exit.x, y: exit.y + exit.hh + 0.12 }));
    raise(this.exitText, lower);
    raise(this.exitText, upper);
  }
}

/** One link, seen from the front as a ring or from the side as a bar, as they alternate in a chain. */
class LinkArt {
  readonly shape = new Container();
  /** The part that takes the colour of the chain. */
  readonly metal: Graphics;

  constructor(front: boolean) {
    const length = LINK_LENGTH + LINK_OVERLAP;
    const bar = (width: number, height: number): Graphics =>
      new Graphics().roundRect(-width / 2, -height / 2, width, height, height / 2);
    this.metal = front ? bar(length - 3, 10).stroke({ width: 4, color: 0xffffff }) : bar(length, 5).fill(0xffffff);
    const outline = front
      ? bar(length - 3, 10).stroke({ width: 8, color: COLOR.ink })
      : bar(length + 4, 9).fill(COLOR.ink);
    this.shape.addChild(outline, this.metal);
  }
}

/** A hero is 1 m tall and 0.5 m wide. Wren is round, Bodkin angular. */
class HeroArt {
  readonly figure = new Container();
  /** Holds the end of the chain, and is drawn over it. */
  readonly cuff = new Graphics().circle(0, 0, 7).fill(COLOR.light).stroke({ width: 4, color: COLOR.ink });
  readonly name: Text;
  private readonly title: string;
  private readonly body = new Container();
  private readonly face = new Container();
  private readonly feet: Graphics;
  private readonly iron: Graphics | null;
  /** From -1, facing left, to 1. */
  private facing = 1;
  private turnedTo: -1 | 1 = 1;
  private braced = 0;
  private heaviness = 0;
  /** Drawn towards the right. */
  private readonly hands: Graphics;
  /** How much of the grip is left, beside the head. */
  private readonly grip = new Graphics();
  private readonly lantern: Graphics | null;
  private time = 0;

  constructor(title: 'Wren' | 'Bodkin') {
    this.title = title;
    const isWren = title === 'Wren';
    this.name = text(title, isWren ? COLOR.wren : COLOR.bodkin);

    const shape = (g: Graphics): Graphics =>
      isWren ? g.roundRect(-23, -48, 46, 96, 23) : g.poly([-12, -48, 12, -48, 23, -32, 23, 48, -23, 48, -23, -32]);
    const outline = { width: 5, color: COLOR.ink, join: 'round' } as const;
    this.body.addChild(shape(new Graphics()).fill(isWren ? COLOR.wren : COLOR.bodkin).stroke(outline));
    this.iron = isWren ? null : drawIron(shape(new Graphics()));
    if (this.iron) this.body.addChild(this.iron);

    if (isWren) {
      this.face.addChild(
        new Graphics().poly([20, -26, 35, -19, 20, -13]).fill(COLOR.wren).stroke({ ...outline, width: 4 }),
        new Graphics().circle(4, -26, 6).circle(17, -26, 6).fill(COLOR.light),
        new Graphics().circle(6, -26, 3).circle(19, -26, 3).fill(COLOR.ink),
      );
    } else {
      this.face.addChild(
        new Graphics().poly([-8, -32, 32, -32, 26, -16, -8, -16]).fill(COLOR.ink),
        new Graphics().rect(5, -27, 6, 6).rect(17, -27, 6, 6).fill(COLOR.light),
      );
    }
    this.body.addChild(this.face);

    this.feet = new Graphics()
      .poly([-18, 12, -52, 50, -18, 50])
      .poly([18, 12, 52, 50, 18, 50])
      .fill(COLOR.light)
      .stroke({ ...outline, width: 4 });
    this.hands = new Graphics()
      .roundRect(8, -14, 24, 13, 6)
      .roundRect(8, 8, 24, 13, 6)
      .fill(COLOR.light)
      .stroke({ ...outline, width: 4 });
    this.lantern = isWren ? drawLantern() : null;
    this.figure.addChild(this.feet, this.body, this.hands, this.grip);
    if (this.lantern) this.figure.addChild(this.lantern);
  }

  /** `wall` is the side on which the hero can hold on: -1 or 1. */
  pose(hero: HeroView, wall: -1 | 1, dt: number): void {
    this.time += dt;
    if (hero.grabbing) this.turnedTo = wall;
    else if (Math.abs(hero.vel.x) > FACING_SPEED) this.turnedTo = hero.vel.x > 0 ? 1 : -1;
    const step = dt / TURN_TIME;
    this.facing = approach(this.facing, this.turnedTo, 2 * step);
    this.braced = approach(this.braced, hero.bracing ? 1 : 0, step);
    this.heaviness = approach(this.heaviness, hero.heavy ? 1 : 0, step);

    this.figure.position.set(hero.pos.x * PX, -hero.pos.y * PX);
    this.cuff.position.copyFrom(this.figure.position);
    const isTired = hero.grabbing && hero.grip < TIRED;
    if (isTired) this.figure.x += 2.5 * Math.sin(this.time * 70);
    this.face.scale.x = this.facing;
    this.hands.visible = hero.grabbing;
    this.hands.scale.x = wall;
    this.drawGrip(hero, isTired, -wall);
    if (this.lantern) {
      this.lantern.visible = hero.glowing;
      this.lantern.x = 30 * this.facing;
    }
    // Bracing: feet spread, knees bent, feet still on the ground.
    this.feet.visible = this.braced > 0;
    this.feet.scale.x = this.braced;
    this.body.scale.set(1 + 0.1 * this.braced, 1 - 0.1 * this.braced);
    this.body.y = 5 * this.braced;
    if (this.iron) this.iron.alpha = this.heaviness;
    const does = hero.heavy
      ? 'heavy'
      : hero.bracing
        ? 'braced'
        : hero.grabbing
          ? hero.grip > 0
            ? 'holding on'
            : 'slipping'
          : hero.glowing
            ? 'glowing'
            : '';
    this.name.text = does ? `${this.title}: ${does}` : this.title;
  }

  /** A ring that runs out. It is there as long as any of it is missing. */
  private drawGrip({ grip, grabbing }: HeroView, isTired: boolean, side: number): void {
    this.grip.visible = grabbing || grip < 1;
    if (!this.grip.visible) return;
    const [x, y, r] = [44 * side, -40, 13];
    this.grip.clear().circle(x, y, r).stroke({ width: 13, color: COLOR.ink });
    if (grip === 0) this.grip.circle(x, y, r).stroke({ width: 4, color: COLOR.danger });
    else {
      const from = -Math.PI / 2;
      const color = isTired || grip < TIRED ? COLOR.danger : COLOR.light;
      this.grip
        .moveTo(x + r * Math.cos(from), y + r * Math.sin(from))
        .arc(x, y, r, from, from + 2 * Math.PI * grip)
        .stroke({ width: 7, color });
    }
  }
}

/** Held out in front, with its light around it. */
function drawLantern(): Graphics {
  return new Graphics()
    .circle(0, 6, 26)
    .fill({ color: COLOR.lamp, alpha: 0.35 })
    .roundRect(-9, -6, 18, 24, 5)
    .fill(COLOR.lamp)
    .stroke({ width: 4, color: COLOR.ink })
    .moveTo(0, -6)
    .lineTo(0, -16)
    .stroke({ width: 4, color: COLOR.ink });
}

/** The chain runs over the clapper as if that hung still, but is drawn where the clapper is drawn. */
function swungWith({ at, clapper }: Bell, angle: number, bends: Vec[], boxes: Box[]): { bends: Vec[]; boxes: Box[] } {
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const swung = ({ x, y }: Vec): Vec => ({
    x: at.x + (x - at.x) * cos - (y - at.y) * sin,
    y: at.y + (x - at.x) * sin + (y - at.y) * cos,
  });
  const isOnIt = (p: Vec): boolean => distanceTo(clapper, p) < 2 * CHAIN_CLEARANCE;
  return {
    bends: bends.map((p) => (isOnIt(p) ? swung(p) : p)),
    boxes: boxes.map((b) => (b === clapper ? { ...b, ...swung(b) } : b)),
  };
}

/** Dark iron over the hero, with a weight on the chest. */
function drawIron(shape: Graphics): Graphics {
  return shape
    .fill(COLOR.iron)
    .stroke({ width: 5, color: COLOR.light, join: 'round' })
    .circle(0, 8, 7)
    .stroke({ width: 4, color: COLOR.light })
    .poly([-10, 14, 10, 14, 16, 36, -16, 36])
    .fill(COLOR.light);
}

function drawBoxes(boxes: Box[]): Graphics {
  const g = new Graphics();
  const add = (b: Box): Graphics => g.rect((b.x - b.hw) * PX, -(b.y + b.hh) * PX, b.hw * 2 * PX, b.hh * 2 * PX);
  // All edges first, so that boxes which touch look like one.
  for (const b of boxes) add(b).stroke({ width: 8, color: COLOR.boxEdge, join: 'round' });
  for (const b of boxes) add(b).fill(COLOR.box);
  return g;
}

/** Lines a metre apart, so that movement shows against the empty background. */
function drawGrid(room: Room): Graphics {
  const g = new Graphics();
  const far = 20;
  const left = Math.floor(Math.min(...room.boxes.map((b) => b.x - b.hw))) - far;
  const right = Math.ceil(Math.max(...room.boxes.map((b) => b.x + b.hw))) + far;
  const bottom = Math.floor(room.fallY) - far;
  const top = Math.ceil(Math.max(...room.boxes.map((b) => b.y + b.hh))) + far;
  for (let x = left; x <= right; x++) g.moveTo(x * PX, -bottom * PX).lineTo(x * PX, -top * PX);
  for (let y = bottom; y <= top; y++) g.moveTo(left * PX, -y * PX).lineTo(right * PX, -y * PX);
  return g.stroke({ width: 2, color: COLOR.grid });
}

/** The place where both heroes must be, with a flag in the middle. */
function drawExit(exit: Box): Graphics {
  const [x, top, bottom] = [exit.x * PX, -(exit.y + exit.hh) * PX, -(exit.y - exit.hh) * PX];
  const hw = exit.hw * PX;
  return new Graphics()
    .rect(x - hw, top, hw * 2, bottom - top)
    .fill({ color: COLOR.exit, alpha: 0.22 })
    .rect(x - 3, top, 6, bottom - top)
    .fill(COLOR.light)
    .poly([x + 3, top + 4, x + 62, top + 24, x + 3, top + 44])
    .fill(COLOR.exit);
}

function text(words: string, color: number): Text {
  return new Text({
    text: words,
    anchor: { x: 0.5, y: 1 },
    resolution: 2 * window.devicePixelRatio,
    style: {
      fontFamily: 'system-ui, Segoe UI, sans-serif',
      fontSize: 15,
      fontWeight: '600',
      fill: color,
      stroke: { color: COLOR.ink, width: 4, join: 'round' },
    },
  });
}

/** Moves `words` up to just above `other` if they would cover each other. */
function raise(words: Text, other: Text): void {
  const beside = Math.abs(words.x - other.x) >= (words.width + other.width) / 2 + 6;
  const above = words.y <= other.y - other.height;
  const below = words.y - words.height >= other.y;
  if (!beside && !above && !below) words.y = other.y - other.height;
}

/** The colour that lies `share` of the way from `a` to `b`. */
function mix(a: number, b: number, share: number): number {
  const part = (shift: number): number => {
    const from = (a >> shift) & 255;
    return Math.round(from + (((b >> shift) & 255) - from) * share) << shift;
  };
  return part(16) | part(8) | part(0);
}
