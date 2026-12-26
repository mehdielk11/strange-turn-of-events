import { Application, Container, Graphics, Text } from 'pixi.js';
import type { Vec } from '../sim/math';
import type { Box, Room } from '../sim/room';
import { CHAIN_LENGTH } from '../sim/tuning';
import type { HeroView, WorldView } from '../sim/world';
import { Camera } from './camera';
import { ChainView, LINKS, layLinks } from './chainView';

/** Shapes are drawn at this many pixels per metre and scaled to the camera's zoom. On the screen, y points down. */
const PX = 100;

const COLOR = {
  back: 0x232831,
  grid: 0x2e3541,
  box: 0x687182,
  boxEdge: 0xa9b3c2,
  ink: 0x12151a,
  wren: 0xff8c32,
  bodkin: 0x4a9cf5,
  iron: 0x3a4456,
  light: 0xf6f3ea,
  chain: 0xaab4c3,
  tight: 0xffe3a0,
  flag: 0x7bd88f,
};

const LINK_LENGTH = (CHAIN_LENGTH / LINKS) * PX;
/** How far each link reaches over the next, in pixels. */
const LINK_OVERLAP = 6;
/** Seconds in which a hero turns round or takes a stance. */
const TURN_TIME = 0.08;
/** A hero slower than this, in m/s, goes on facing the way it did. */
const FACING_SPEED = 0.3;

/** Draws the room, the heroes and the chain. */
export class Scene {
  private readonly app: Application;
  private readonly host: HTMLElement;
  private readonly camera: Camera;
  private readonly chainView: ChainView;
  private readonly world = new Container();
  private readonly chainLine = new Graphics();
  private readonly links = Array.from({ length: LINKS }, (_, i) => new LinkArt(i % 2 === 0));
  private readonly heroes = [new HeroArt('Wren'), new HeroArt('Bodkin')];
  private readonly flagText = text('Meet here', COLOR.flag);
  private readonly flagTop: Vec;

  static async create(host: HTMLElement, room: Room): Promise<Scene> {
    const app = new Application();
    await app.init({ background: COLOR.back, antialias: true, autoDensity: true, autoStart: false });
    host.append(app.canvas);
    return new Scene(app, host, room);
  }

  /** Makes and drops an empty picture. */
  static async warmUp(): Promise<void> {
    const app = new Application();
    await app.init({ width: 1, height: 1, antialias: true, autoStart: false });
    app.render();
    app.destroy({ removeView: true });
  }

  private constructor(app: Application, host: HTMLElement, room: Room) {
    this.app = app;
    this.host = host;
    this.camera = new Camera(room);
    this.chainView = new ChainView(room.boxes);
    this.flagTop = { x: room.flag.x, y: room.flag.y + room.flag.hh };
    this.world.addChild(
      drawGrid(room),
      drawFlag(room.flag),
      drawBoxes(room.boxes),
      ...this.heroes.map((h) => h.figure),
      this.chainLine,
      ...this.links.map((l) => l.shape),
      ...this.heroes.map((h) => h.cuff),
    );
    app.stage.addChild(this.world, this.flagText, ...this.heroes.map((h) => h.name));
  }

  /** `dt` is the time since the last frame, in seconds. */
  draw(v: WorldView, dt: number): void {
    const { width, height } = this.fitToHost();
    if (width === 0 || height === 0) return;
    const [wren, bodkin] = v.heroes;
    const shot = this.camera.follow([wren.pos, bodkin.pos], width, height, dt);
    const onScreen = (p: Vec): Vec => ({
      x: width / 2 + (p.x - shot.x) * shot.zoom,
      y: height / 2 - (p.y - shot.y) * shot.zoom,
    });
    this.world.scale.set(shot.zoom / PX);
    this.world.position.copyFrom(onScreen({ x: 0, y: 0 }));

    this.drawChain([wren.pos, ...v.bends, bodkin.pos], v.taut, dt);
    this.heroes.forEach((art, i) => art.pose(v.heroes[i], dt));
    this.placeNames(v, onScreen);
    this.app.render();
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

  private drawChain(points: Vec[], taut: boolean, dt: number): void {
    const line = this.chainView.update(points, taut, dt);
    const { tightness } = this.chainView;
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
    this.flagText.position.copyFrom(onScreen({ x: this.flagTop.x, y: this.flagTop.y + 0.12 }));
    raise(this.flagText, lower);
    raise(this.flagText, upper);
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
    this.figure.addChild(this.feet, this.body);
  }

  pose(hero: HeroView, dt: number): void {
    if (Math.abs(hero.vel.x) > FACING_SPEED) this.turnedTo = hero.vel.x > 0 ? 1 : -1;
    const step = dt / TURN_TIME;
    this.facing = approach(this.facing, this.turnedTo, 2 * step);
    this.braced = approach(this.braced, hero.bracing ? 1 : 0, step);
    this.heaviness = approach(this.heaviness, hero.heavy ? 1 : 0, step);

    this.figure.position.set(hero.pos.x * PX, -hero.pos.y * PX);
    this.cuff.position.copyFrom(this.figure.position);
    this.face.scale.x = this.facing;
    // Bracing: feet spread, knees bent, feet still on the ground.
    this.feet.visible = this.braced > 0;
    this.feet.scale.x = this.braced;
    this.body.scale.set(1 + 0.1 * this.braced, 1 - 0.1 * this.braced);
    this.body.y = 5 * this.braced;
    if (this.iron) this.iron.alpha = this.heaviness;
    this.name.text = hero.heavy ? `${this.title}: heavy` : hero.bracing ? `${this.title}: braced` : this.title;
  }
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

/** The pole stands in the middle of the place where both heroes must be. */
function drawFlag(flag: Box): Graphics {
  const [x, top, bottom] = [flag.x * PX, -(flag.y + flag.hh) * PX, -(flag.y - flag.hh) * PX];
  const hw = flag.hw * PX;
  return new Graphics()
    .rect(x - hw, top, hw * 2, bottom - top)
    .fill({ color: COLOR.flag, alpha: 0.22 })
    .rect(x - 3, top, 6, bottom - top)
    .fill(COLOR.light)
    .poly([x + 3, top + 4, x + 62, top + 24, x + 3, top + 44])
    .fill(COLOR.flag);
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

const approach = (from: number, to: number, step: number): number =>
  from < to ? Math.min(to, from + step) : Math.max(to, from - step);

/** The colour that lies `share` of the way from `a` to `b`. */
function mix(a: number, b: number, share: number): number {
  const part = (shift: number): number => {
    const from = (a >> shift) & 255;
    return Math.round(from + (((b >> shift) & 255) - from) * share) << shift;
  };
  return part(16) | part(8) | part(0);
}
