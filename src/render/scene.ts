import { Application, Container, Graphics, Sprite, type Text } from 'pixi.js';
import { chainAtFirst } from '../sim/chainPath';
import type { GameEvent } from '../app/events';
import type { Names } from '../net/names';
import type { Vec } from '../sim/math';
import { solidBoxes, solidIn } from '../sim/props';
import { distanceTo, wallBeside, type Bell, type Box, type Room } from '../sim/room';
import { CHAIN_CLEARANCE, CHAIN_LENGTH, DT, GLOW_RADIUS } from '../sim/tuning';
import type { HeroView, WorldView } from '../sim/world';
import { Backdrop, Motes, Paintings } from './backdrop';
import { BooksArt } from './books';
import { Camera, rollOf } from './camera';
import { ChainView, layLinks } from './chainView';
import { ClimbArt } from './climbArt';
import { HeroArt } from './heroArt';
import { loadKits, type Kits } from './heroParts';
import { gripOf, type Around } from './heroPose';
import { approach, clamp, COLOR, dashes, PX } from './look';
import { lightTexture, paint, part } from './paint';
import { mix, moodOf } from './palette';
import { Particles } from './particles';
import { PropsArt } from './props';
import type { Picture } from './roomChange';
import { ShrineArt, shrineOf } from './shrine';
import { SignalsArt, type Signs } from './signalsArt';
import { StoneArt } from './stone';

/** Links that are drawn: more and finer ones than the chain has joints. */
const SHOWN = 42;
const LINK_LENGTH = (CHAIN_LENGTH / SHOWN) * PX;
/** How far each link reaches over the next, in pixels. */
const LINK_OVERLAP = 5;
/** Sparks fly where the chain slides over a corner faster than this, in m/s. */
const SPARKS_FROM = 2.2;
/** What browsers say of a part of the page that did not come over the line. */
const NOT_LOADED = /dynamically imported module|module script/i;
/** Longest wait for the first painting, in ms. */
const PATIENCE = 1500;

/** What is ready of each room before the heroes come into it. `chain` hangs between the places where they start. */
type Ready = { room: Room; behind: Container; front: Container; stone: StoneArt; backdrop: Backdrop; props: PropsArt; chain: ChainView; shrine: ShrineArt | null; books: BooksArt | null; climb: ClimbArt | null };
/** The room that is shown. What moves is made anew whenever the heroes come into it. */
type Place = Ready & { camera: Camera; chainView: ChainView };

/** Draws the room, the heroes and the chain. */
export class Scene {
  /** No shaking, no looking ahead and no more zooming than it takes to see both. At first, what the computer asks for. */
  calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  /** Whether it was destroyed. */
  isOver = false;
  private readonly app: Application;
  private readonly host: HTMLElement;
  private readonly paintings: Paintings;
  private readonly rooms: Ready[];
  private place: Place;
  /** What the last frame showed: the point in its middle, and metres from there to its sides. */
  private shown = { x: 0, half: 1 };
  private readonly backdrops = new Container();
  private readonly world = new Container();
  private readonly motes = new Motes();
  /** As far as Wren's lantern reaches. */
  private readonly glow = new Container();
  private readonly glowLight = new Sprite({ texture: lightTexture(), anchor: 0.5, tint: 0xffb347, blendMode: 'add' });
  /** Around Wren's flame, also when it is only carried. */
  private readonly flame = new Sprite({ texture: lightTexture(), anchor: 0.5, tint: COLOR.glow, blendMode: 'add' });
  private glowing = 0;
  private readonly chainLine = new Graphics();
  private readonly chainLight = new Graphics({ blendMode: 'add' });
  private readonly links = Array.from({ length: SHOWN }, (_, i) => new LinkArt(i % 2 === 0));
  private readonly chain = new Container();
  private readonly signals = new SignalsArt();
  /** Where in the room a point of the drawing is, going by the last frame. */
  private inRoom = (p: Vec): Vec => p;
  /** How long the chain was to its first and its last bend, to see it slide. */
  private slid: { bends: number; first: number } | null = null;
  private readonly heroes: [HeroArt, HeroArt];
  private readonly particles = new Particles();
  private readonly vignette: Sprite;
  /** Over everything, when it is not quite light. */
  private readonly dark = new Graphics().rect(0, 0, 1, 1).fill(COLOR.back);
  private time = 0;
  /** Seconds for which the picture stays wide after somebody hung or swung. */
  private hanging = 0;

  /** For all rooms of a chapter: once it is there, going from one to another takes no time. */
  static async create(host: HTMLElement, rooms: Room[]): Promise<Scene> {
    const app = new Application();
    const [kits] = await Promise.all([
      loadKits(),
      // Pixi would throw away what was not drawn for a minute, and with it all the rooms that were made ready below.
      app.init({ background: COLOR.back, antialias: true, autoDensity: true, autoStart: false, preference: ['webgl', 'webgpu'], gcActive: false }),
    ]);
    const paintings = new Paintings(app.renderer);
    // The painting is wanted at once, but the game does not wait for long.
    await Promise.race([paintings.load(moodOf(rooms[0].name)), new Promise((resolve) => setTimeout(resolve, PATIENCE))]);
    host.append(app.canvas);
    return new Scene(app, host, rooms, kits, paintings);
  }

  /**
   * Makes and drops an empty picture. If that does not work though all of it is there, as when the browser's graphics are
   * turned off, the error's `cause` is 'picture'. All other errors are of things that did not come over the line.
   */
  static async warmUp(): Promise<void> {
    try {
      const app = new Application();
      await app.init({ width: 1, height: 1, antialias: true, autoStart: false, preference: ['webgl', 'webgpu'] });
      app.render();
      app.destroy({ removeView: true });
    } catch (error) {
      throw NOT_LOADED.test(String(error)) ? error : new Error(`The picture cannot start. ${error}`, { cause: 'picture' });
    }
    await loadKits();
  }

  get names(): Names {
    return [this.heroes[0].name.text, this.heroes[1].name.text];
  }

  /** What stands over the heroes. */
  set names(names: Names) {
    this.heroes.forEach((hero, i) => (hero.name.text = names[i]));
  }

  private constructor(app: Application, host: HTMLElement, rooms: Room[], kits: Kits, paintings: Paintings) {
    this.app = app;
    this.host = host;
    this.paintings = paintings;
    this.heroes = [new HeroArt('wren', kits.wren), new HeroArt('bodkin', kits.bodkin)];
    this.rooms = rooms.map((room, n) => {
      const [stone, props, backdrop] = [new StoneArt(rooms, n), new PropsArt(room), new Backdrop(room, paintings)];
      const behind = new Container({ visible: false });
      const front = new Container({ visible: false });
      // After the fall the two are still where they were: nothing new begins there, but all that stood on shelves comes down.
      const hasFallen = room.bell?.loose === true;
      const at = hasFallen ? null : shrineOf(room);
      const shrine = at && new ShrineArt(at, moodOf(room.name).stone);
      const books = hasFallen ? new BooksArt(room) : null;
      // There is no way out of a tower before it falls.
      behind.addChild(...(room.topples ? [] : [props.door.shape]), stone.behind);
      for (const art of [shrine, books]) if (art) behind.addChild(art.shape);
      const climb = room.tall ? new ClimbArt(room) : null;
      if (climb) behind.addChild(climb.shape);
      front.addChild(props.shape, stone.front, stone.light);
      if (climb) front.addChild(climb.air);
      backdrop.shape.visible = false;
      const chain = new ChainView(room.boxes);
      chain.update(chainAtFirst(room), false, 0);
      return { room, behind, front, stone, backdrop, props, chain, shrine, books, climb };
    });
    this.place = this.placeIn(0);

    const reach = Array.from({ length: 48 }, (_, i) => (i / 48) * 2 * Math.PI).map((a) => ({ x: GLOW_RADIUS * PX * Math.cos(a), y: GLOW_RADIUS * PX * Math.sin(a) }));
    this.glowLight.setSize(2.5 * GLOW_RADIUS * PX);
    this.glow.addChild(this.glowLight, dashes(new Graphics(), reach, 22, 30).stroke({ width: 4, color: COLOR.lamp, alpha: 0.65, cap: 'round' }));
    this.chain.addChild(this.chainLight, this.chainLine, ...this.links.map((l) => l.shape));
    this.world.addChild(
      ...this.rooms.map((r) => r.behind),
      ...this.rooms.map((r) => r.front),
      this.glow,
      this.flame,
      this.chain,
      // Wren in front: she is the smaller one.
      this.heroes[1].figure,
      this.heroes[0].figure,
      this.particles.shape,
    );
    this.backdrops.addChild(...this.rooms.map((r) => r.backdrop.shape));
    this.vignette = new Sprite(
      paint('vignette', 256, 160, 1, (c) => {
        const fall = c.createRadialGradient(0, 0, 0.5, 0, 0, 1.12);
        fall.addColorStop(0, 'rgb(6 9 16 / 0)');
        fall.addColorStop(1, 'rgb(6 9 16 / 0.62)');
        c.translate(128, 80);
        c.scale(128, 80);
        c.fillStyle = fall;
        c.fillRect(-1, -1, 2, 2);
      }),
    );
    app.stage.addChild(this.backdrops, this.world, this.motes.shape, this.vignette, ...this.heroes.map((h) => h.name), this.signals.shape, this.dark);
    // Pixi prepares a shape when it is first drawn: now, and not in the middle of play. It keeps it until the
    // picture is destroyed, seen or not.
    for (const { behind, front, backdrop } of this.rooms) {
      for (const c of [behind, front, backdrop.shape]) c.visible = true;
      app.render();
      for (const c of [behind, front, backdrop.shape]) c.visible = false;
    }
  }

  /** Something that happened once and for certain: dust, sparks, a shake. */
  happened(event: GameEvent): void {
    this.particles.happened(event);
    if (event.t === 'tug') this.heroes[event.who].pose.tug();
  }

  private placeIn(n: number): Place {
    const ready = this.rooms[n];
    return { ...ready, camera: new Camera(ready.room), chainView: ready.chain.copy() };
  }

  private showPlace(visible: boolean): void {
    const { behind, front, backdrop } = this.place;
    for (const c of [behind, front, backdrop.shape]) c.visible = visible;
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
    this.time += dt;
    if (isNew) {
      const before = this.place;
      this.showPlace(false);
      this.place = this.placeIn(v.room);
      // The tower has just fallen: camera and chain turn with it.
      if (v.turned === v.since && before.room.topples) {
        this.place.camera.turnFrom(before.camera);
        this.place.chainView = before.chainView;
        this.place.chainView.turn();
      }
      this.showPlace(true);
      this.particles.clear();
      this.slid = null;
      // This room's and the next one's.
      for (const { room } of this.rooms.slice(v.room, v.room + 2)) void this.paintings.load(moodOf(room.name));
    }
    const { width, height } = this.fitToHost();
    if (width === 0 || height === 0) return;
    const [wren, bodkin] = v.heroes;
    const { room, props, stone, backdrop, camera, shrine, books, climb } = this.place;
    this.hanging = v.heroes.some((h) => !h.grounded) && (v.taut || v.heroes.some((h) => h.grabbing)) ? 0.6 : Math.max(0, this.hanging - dt);
    const shot = camera.follow([wren.pos, bodkin.pos], width, height, dt, (wren.vel.x + bodkin.vel.x) / 2, this.calm, this.hanging > 0);
    const { shake } = this.particles;
    const [t, rocks] = [this.time, this.calm ? 0 : shake * shot.zoom];
    const middle = { x: width / 2 + rocks * Math.sin(t * 71), y: height / 2 + rocks * Math.sin(t * 89 + 1) };
    this.shown = { x: shot.x, half: width / 2 / shot.zoom };
    const roll = rollOf(v, this.calm);
    const [cos, sin] = [Math.cos(roll.angle), Math.sin(roll.angle)];
    const onScreen = (p: Vec): Vec => {
      const [x, y] = [p.x - shot.x + roll.x, p.y - shot.y + roll.y];
      return { x: middle.x + (x * cos - y * sin) * shot.zoom, y: middle.y - (x * sin + y * cos) * shot.zoom };
    };
    this.inRoom = (p) => {
      const [x, y] = [(p.x - middle.x) / shot.zoom, (middle.y - p.y) / shot.zoom];
      return { x: shot.x - roll.x + x * cos + y * sin, y: shot.y - roll.y - x * sin + y * cos };
    };
    this.world.scale.set(shot.zoom / PX);
    this.world.rotation = -roll.angle;
    this.world.position.copyFrom(onScreen({ x: 0, y: 0 }));
    backdrop.draw(shot, width, height, isNew, -roll.angle, dt);
    this.motes.draw(shot, width, height, dt);
    this.vignette.setSize(width, height);

    stone.draw(dt, v.turned);
    props.draw(v, isNew, dt);
    shrine?.draw([wren.pos, bodkin.pos], isNew, dt);
    climb?.draw(v, isNew, dt);
    books?.draw(this.calm ? Infinity : v.turned * DT);
    const solid = solidBoxes(room, solidIn(room, v));
    const { bends, boxes } = room.bell ? swungWith(room.bell, v.bell!.angle, v.bends, solid) : { bends: v.bends, boxes: solid };
    // One that snaps on is tight for a moment.
    const snapsOn = v.chained && !this.chain.visible && !isNew;
    if (snapsOn) this.place.chainView = new ChainView();
    this.chain.visible = v.chained;
    const path = [wren.pos, ...bends, bodkin.pos];
    if (v.chained) {
      const by = v.heroes.findIndex((h) => h.climb !== null) as 0 | 1 | -1;
      this.drawChain(path, v.taut || snapsOn, dt, boxes, by === -1 ? null : { by, at: this.handOf(path, by, v.heroes[by]) });
      this.slide(path, v.taut, dt);
    }

    const { exit } = room;
    const cheer = v.finished || v.heroes.every((h) => h.grounded && Math.abs(h.pos.x - exit.x) <= exit.hw && Math.abs(h.pos.y - exit.y) <= exit.hh);
    this.heroes.forEach((art, i) => {
      const hero = v.heroes[i];
      const next = i === 0 ? path[1] : path[path.length - 2];
      const [dx, dy] = [next.x - hero.pos.x, next.y - hero.pos.y];
      const toHold = Math.hypot(dx, dy);
      const around: Around = {
        chain: v.chained && toHold > 0.05 ? { x: dx / toHold, y: dy / toHold } : null,
        toHold,
        taut: v.taut,
        wall: holdFor(solid, hero.pos),
        partner: v.heroes[1 - i].pos,
        cheer,
      };
      art.draw(hero, around, isNew, dt);
      if (hero.grabbing && around.wall && hero.grip < 1 / 3 && Math.random() < dt * 14) this.particles.sweat(hero.pos, -around.wall.side);
    });
    // On the screen they stay upright, and go head over heels while the tower turns.
    this.heroes.forEach((art, i) => (art.figure.rotation = roll.angle * (i === 0 ? 5 : -3)));
    this.glowing = isNew ? (wren.glowing ? 1 : 0) : approach(this.glowing, wren.glowing ? 1 : 0, dt * 7);
    const flicker = 1 + 0.03 * Math.sin(t * 9) + 0.02 * Math.sin(t * 15.7);
    this.glow.visible = this.glowing > 0;
    this.glow.alpha = this.glowing;
    this.glow.position.set(wren.pos.x * PX, -wren.pos.y * PX);
    this.glow.scale.set(0.75 + 0.25 * this.glowing);
    this.glowLight.alpha = 0.3 * flicker;
    const { flame } = this.heroes[0];
    this.flame.position.set((wren.pos.x + flame.x) * PX, -(wren.pos.y + flame.y) * PX);
    this.flame.setSize((1.7 + 1.1 * this.glowing) * PX);
    this.flame.alpha = (0.5 - 0.05 * this.glowing) * flicker;
    this.particles.draw(dt);

    this.placeNames(v, onScreen);
    const names = this.heroes.map((h) => h.name);
    if (signs) this.signals.draw(signs, v.heroes.map((h) => onScreen(h.pos)), shot.zoom, names, onScreen, { width, height }, dt);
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
    this.isOver = true;
    this.paintings.destroy();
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

  /** Where a hero who climbs holds the chain, or presses it onto the edge that the hands are on. */
  private handOf(path: Vec[], i: 0 | 1, { climb, edge }: HeroView): Vec {
    const [from, to] = i === 0 ? [path[0], path[1]] : [path[path.length - 1], path[path.length - 2]];
    if (edge) return path.length > 2 ? to : edge;
    const way = Math.hypot(to.x - from.x, to.y - from.y) || 1;
    const share = Math.min(gripOf(this.heroes[i].build, climb!), way * 0.98) / way;
    return { x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share };
  }

  private drawChain(points: Vec[], taut: boolean, dt: number, boxes: Box[], held: { by: 0 | 1; at: Vec } | null): void {
    const { chainView } = this.place;
    const line = chainView.update(points, taut, dt, boxes, held);
    // From belt to belt, and not from the middles of the heroes. The belts are where they were in the last frame.
    for (const [i, end] of [line[0], line[line.length - 1]].entries()) {
      const { x, y } = this.heroes[i].fastening;
      end.x += x;
      end.y += y;
    }
    const { tightness } = chainView;
    const color = mix(COLOR.chain, COLOR.tight, tightness);
    for (const g of [this.chainLine, this.chainLight]) {
      g.clear();
      line.forEach((p, i) => (i === 0 ? g.moveTo(p.x * PX, -p.y * PX) : g.lineTo(p.x * PX, -p.y * PX)));
    }
    // A glow, warm when it hangs and cold and strong when tight, over a dark thread that leads round corners which the
    // stiff links cut.
    const glow = mix(COLOR.glow, 0x9fdcff, tightness);
    this.chainLight.stroke({ width: 44, color: glow, alpha: 0.07 + 0.08 * tightness, cap: 'round', join: 'round' });
    this.chainLight.stroke({ width: 26, color: glow, alpha: 0.12 + 0.2 * tightness, cap: 'round', join: 'round' });
    this.chainLine.stroke({ width: 5, color: COLOR.ink, cap: 'round', join: 'round' });
    layLinks(line, SHOWN).forEach((place, i) => {
      const { shape, length } = this.links[i];
      shape.position.set(place.x * PX, -place.y * PX);
      shape.rotation = -place.angle;
      shape.scale.x = length * Math.max(0.6, (place.length * PX) / LINK_LENGTH);
      shape.tint = color;
    });
  }

  /** Sparks where a tight chain runs over a corner. */
  private slide(path: Vec[], taut: boolean, dt: number): void {
    const first = Math.hypot(path[1].x - path[0].x, path[1].y - path[0].y);
    const was = this.slid;
    this.slid = { bends: path.length - 2, first };
    if (!was || was.bends !== path.length - 2 || path.length < 3 || !taut || dt <= 0) return;
    const speed = Math.abs(first - was.first) / dt;
    if (speed < SPARKS_FROM || speed > 20 || Math.random() > dt * 25) return;
    this.particles.sparks(path[1 + Math.floor(Math.random() * (path.length - 2))], 2);
  }

  /** Names stand above the heroes' heads. Where words would cover each other, the higher ones make way. */
  private placeNames(v: WorldView, onScreen: (p: Vec) => Vec): void {
    const names = this.heroes.map((h) => h.name);
    names.forEach((name, i) => {
      const { pos } = v.heroes[i];
      name.position.copyFrom(onScreen({ x: pos.x, y: pos.y + 0.86 }));
    });
    const [upper, lower] = v.heroes[0].pos.y >= v.heroes[1].pos.y ? names : [names[1], names[0]];
    raise(upper, lower);
  }
}

/** One link, seen from the front as a ring or from the side as a bar, as they alternate in a chain. */
class LinkArt {
  /** Takes the colour of the chain. */
  readonly shape: Sprite;
  /** Its scale along the chain when the link is as long as it should be. */
  readonly length: number;

  constructor(front: boolean) {
    const long = LINK_LENGTH + LINK_OVERLAP;
    const [w, h] = [long + 8, 18];
    this.shape = part(front ? 'ring' : 'bar', w, h, w / 2, h / 2, (c) => {
      const bar = (width: number, height: number): void => {
        c.beginPath();
        c.roundRect(-width / 2, -height / 2, width, height, height / 2);
      };
      // Light from above. The chain's colour is multiplied with these greys.
      const metal = c.createLinearGradient(0, -5, 0, 5);
      metal.addColorStop(0, '#ffffff');
      metal.addColorStop(0.55, '#f1ece6');
      metal.addColorStop(1, '#b9a898');
      c.strokeStyle = c.fillStyle = '#0b1019';
      if (front) {
        bar(long - 3, 7.6);
        c.lineWidth = 6.6;
        c.stroke();
        c.strokeStyle = metal;
        c.lineWidth = 3.3;
        c.stroke();
      } else {
        bar(long + 3, 7.4);
        c.fill();
        c.fillStyle = metal;
        bar(long, 4);
        c.fill();
      }
    }, 5);
    this.length = this.shape.scale.x;
  }
}

/** The wall that a hero at `at` could hold on to: its side, how far off it is, and how high and how low it goes on. */
function holdFor(boxes: Box[], at: Vec): Around['wall'] {
  const wall = wallBeside(boxes, at);
  if (!wall) return null;
  const x = at.x + wall.side * (0.25 + wall.gap + 0.03);
  const over = boxes.filter((b) => Math.abs(b.x - x) < b.hw && b.y - b.hh < at.y + 0.6 && b.y + b.hh > at.y - 0.12);
  // One box may stand on another.
  return {
    side: wall.side,
    gap: 0.25 + wall.gap,
    top: clamp(Math.max(-0.1, ...over.map((b) => b.y + b.hh - at.y)), -0.1, 1),
    bottom: Math.min(0.55, ...over.map((b) => b.y - b.hh - at.y)),
  };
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

/** Moves `words` up to just above `other` if they would cover each other. */
function raise(words: Text, other: Text): void {
  const beside = Math.abs(words.x - other.x) >= (words.width + other.width) / 2 + 6;
  const above = words.y <= other.y - other.height;
  const below = words.y - words.height >= other.y;
  if (!beside && !above && !below) words.y = other.y - other.height;
}
