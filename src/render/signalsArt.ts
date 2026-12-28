import { Container, Graphics, Text, type TextStyleOptions } from 'pixi.js';
import type { Emote } from '../net/link';
import type { Vec } from '../sim/math';
import { COLOR } from './look';

/** What is to be seen of signals, speech and help in a frame. */
export type Signs = {
  /** Places in the room that a player points at. */
  marks: ({ who: 0 | 1 } & Vec)[];
  /** "3", "2", "1" or "GO!". */
  count: string | null;
  /** Over Wren and over Bodkin. */
  emotes: [Emote | null, Emote | null];
  bubble: { who: 0 | 1; words: string } | null;
  /** Whether somebody shows where to look next. */
  crow: boolean;
};

/** In pixels of the screen, with the upper left corner. */
export type Rect = { x: number; y: number; width: number; height: number };
type Size = { width: number; height: number };

const INK = { color: COLOR.ink, width: 4, join: 'round', cap: 'round' } as const;
/** Kept free between two things, and at the edge of the screen. */
const GAP = 8;
/** What points at a place off the screen stays this far inside. */
const INSIDE = 34;
/** The middle of the count, from the top of the screen, and the room it takes: out of the way of the heroes. */
const COUNT = { y: 84, width: 260, height: 170 };
/** Half of a hero, in metres. */
const BODY = { x: 0.34, y: 0.6 };
const PIN = { width: 40, height: 52 };
/** From the crow to what it points at. */
const CROW_WAY = { x: 92, y: 74 };

/**
 * Drawn over the picture of the room, at the same size whatever the zoom: markers, emotes, speech, the count, and the
 * crow that shows where to look.
 */
export class SignalsArt {
  readonly shape = new Container();
  private readonly marks = [drawMark(COLOR.wren), drawMark(COLOR.bodkin)];
  private readonly emotes = [new EmoteArt(), new EmoteArt()];
  private readonly bubble = new BubbleArt();
  private readonly crow = new CrowArt();
  private readonly count = words({ fontSize: 120, fontWeight: '800', stroke: { ...INK, width: 14 } });
  private time = 0;

  constructor() {
    this.shape.addChild(this.crow.shape, ...this.marks, ...this.emotes.map((e) => e.shape), this.bubble.shape, this.count);
  }

  /** `heads` are the middles of the heroes on the screen, `names` the words that stand there already. */
  draw(signs: Signs, hint: Vec, heads: Vec[], names: Text[], onScreen: (p: Vec) => Vec, screen: Size, dt: number): void {
    this.time += dt;
    const metre = Math.hypot(onScreen({ x: 1, y: 0 }).x - onScreen({ x: 0, y: 0 }).x, onScreen({ x: 1, y: 0 }).y - onScreen({ x: 0, y: 0 }).y);
    const bodies = heads.map((h) => rectAround(h, 2 * BODY.x * metre, 2 * BODY.y * metre));
    const taken = names.filter((t) => t.visible).map(rectOf);
    this.marks.forEach((art, who) => {
      const mark = signs.marks.find((m) => m.who === who);
      art.visible = mark !== undefined;
      if (!mark) return;
      const at = onScreen(mark);
      // Who is pointed at stays in sight: the pin stands over the name then.
      const on = bodies.findIndex((body) => meet(body, rectAround(at, 2, 2)));
      const over = on < 0 ? null : placeOver(heads[on], PIN, [...taken, bodies[on]], screen);
      if (over) taken.push(over);
      art.children[1].visible = !over;
      art.position.copyFrom(over ? { x: over.x + over.width / 2, y: over.y + over.height } : inside(at, screen, INSIDE));
      art.children[0].y = -6 * Math.abs(Math.sin(this.time * 5));
    });

    this.bubble.shape.visible = signs.bubble !== null;
    if (signs.bubble) taken.push(this.bubble.draw(signs.bubble.words, heads[signs.bubble.who], [...taken, bodies[signs.bubble.who]], screen, bodies[1 - signs.bubble.who]));
    this.emotes.forEach((art, who) => {
      const kind = signs.emotes[who];
      art.shape.visible = kind !== null;
      if (kind) taken.push(art.draw(kind, heads[who], [...taken, bodies[who]], screen, this.time));
    });

    this.crow.shape.visible = signs.crow;
    if (signs.crow) this.crow.draw(onScreen(hint), screen, this.time);

    this.count.visible = signs.count !== null;
    if (signs.count !== null) {
      this.count.text = signs.count;
      this.count.style.fill = signs.count === 'GO!' ? COLOR.lamp : COLOR.light;
      const middle = rectAround({ x: screen.width / 2, y: COUNT.y }, COUNT.width, COUNT.height);
      const free = bodies.reduce((at, body) => besideOf(at, body, screen), middle);
      this.count.position.set(free.x + free.width / 2, COUNT.y);
    }
  }
}

const inside = ({ x, y }: Vec, { width, height }: Size, margin: number): Vec => ({
  x: Math.max(margin, Math.min(width - margin, x)),
  y: Math.max(margin, Math.min(height - margin, y)),
});

const rectOf = ({ x, y, width, height }: Text): Rect => ({ x: x - width / 2, y: y - height, width, height });

const rectAround = ({ x, y }: Vec, width: number, height: number): Rect => ({ x: x - width / 2, y: y - height / 2, width, height });

const meet = (a: Rect, b: Rect): boolean => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** Moves something sideways if it would cover `body`: to the side that is nearer and has room for it. */
export function besideOf(at: Rect, body: Rect, screen: Size): Rect {
  if (!meet(at, body)) return at;
  const ways = [body.x - GAP - at.width, body.x + body.width + GAP].filter((x) => x >= 0 && x + at.width <= screen.width);
  const x = ways.sort((a, b) => Math.abs(a - at.x) - Math.abs(b - at.x))[0] ?? at.x;
  return { ...at, x };
}

/** Where something of this size goes over a hero whose middle is at `head`: above all that is there already. */
export function placeOver(head: Vec, { width, height }: Size, taken: Rect[], screen: Size): Rect {
  const most = Math.max(GAP, screen.width - width - GAP);
  const x = Math.max(GAP, Math.min(most, head.x - width / 2));
  const at = { x, y: head.y - 34 - height, width, height };
  const inWay = (): Rect | undefined =>
    taken.find((o) => at.x < o.x + o.width && o.x < at.x + width && at.y < o.y + o.height && o.y < at.y + height);
  // Each time it gets above one of them for good.
  for (let o = inWay(); o; o = inWay()) at.y = o.y - GAP - height;
  if (at.y >= GAP) return at;
  // Not enough room up there: beside what is in the way, on the side that has more.
  at.y = GAP;
  const across = taken.filter((o) => o.y < at.y + height + GAP);
  if (across.length === 0) return at;
  const left = Math.min(...across.map((o) => o.x));
  const right = Math.max(...across.map((o) => o.x + o.width));
  at.x = left > screen.width - right ? Math.max(0, left - GAP - width) : Math.min(screen.width - width, right + GAP);
  return at;
}

const words = (style: TextStyleOptions): Text =>
  new Text({ text: '', anchor: 0.5, resolution: 2 * window.devicePixelRatio, style: { fontFamily: 'system-ui, Segoe UI, sans-serif', ...style } });

/** A pin over a ring. */
function drawMark(color: number): Container {
  const pin = new Graphics().poly([0, -10, -13, -34, 13, -34]).stroke({ ...INK, width: 9 }).poly([0, -10, -13, -34, 13, -34]).fill(color);
  const ring = new Graphics().ellipse(0, 0, 18, 9).stroke({ ...INK, width: 9 }).ellipse(0, 0, 18, 9).stroke({ width: 4, color });
  const mark = new Container();
  mark.addChild(pin, ring);
  return mark;
}

/** Speech: dark words on a light ground, with a tip towards whoever speaks. */
class BubbleArt {
  readonly shape = new Container();
  private readonly ground = new Graphics();
  private readonly text = words({ fontSize: 17, fontWeight: '600', fill: COLOR.ink, align: 'center', wordWrap: true, wordWrapWidth: 240 });

  constructor() {
    this.shape.addChild(this.ground, this.text);
  }

  /** `other` is the hero who does not speak, and who is not to be covered. */
  draw(said: string, head: Vec, taken: Rect[], screen: Size, other: Rect): Rect {
    this.text.text = said;
    const size = { width: this.text.width + 28, height: this.text.height + 18 };
    const at = besideOf(placeOver(head, { ...size, height: size.height + 8 }, taken, screen), other, screen);
    const [middle, bottom] = [at.x + size.width / 2, at.y + size.height];
    const tip = Math.max(at.x + 18, Math.min(at.x + size.width - 18, head.x));
    this.ground
      .clear()
      .roundRect(at.x, at.y, size.width, size.height, 14)
      .stroke({ ...INK, width: 6 })
      .poly([tip - 9, bottom - 2, tip + 9, bottom - 2, tip, bottom + 9])
      .stroke({ ...INK, width: 6 })
      .roundRect(at.x, at.y, size.width, size.height, 14)
      .poly([tip - 9, bottom - 2, tip + 9, bottom - 2, tip, bottom + 9])
      .fill(COLOR.light);
    this.text.position.set(middle, at.y + size.height / 2);
    return at;
  }
}

const EMOTE_SIZE = { width: 60, height: 58 };

/** A round face over a hero. */
class EmoteArt {
  readonly shape = new Container();
  private readonly faces = { cheer: drawCheer(), sorry: drawSorry(), laugh: drawLaugh(), panic: drawPanic() };

  constructor() {
    this.shape.addChild(...Object.values(this.faces));
  }

  draw(kind: Emote, head: Vec, taken: Rect[], screen: Size, time: number): Rect {
    const at = placeOver(head, EMOTE_SIZE, taken, screen);
    for (const [name, face] of Object.entries(this.faces)) face.visible = name === kind;
    this.shape.position.set(at.x + at.width / 2, at.y + at.height / 2);
    const sway = Math.sin(time * 14);
    this.shape.pivot.set(kind === 'panic' ? 2.5 * Math.sin(time * 60) : 0, kind === 'cheer' || kind === 'laugh' ? 3 * Math.abs(sway) : 0);
    this.shape.rotation = kind === 'laugh' ? 0.1 * sway : 0;
    return at;
  }
}

const FACE = 0xffd257;
const TEAR = 0x5db7ff;
const face = (color = FACE): Graphics => new Graphics().circle(0, 0, 21).fill(color).stroke(INK);

function drawCheer(): Graphics {
  const g = face();
  // Rays all round, as nothing else is that happy.
  for (let i = 0; i < 9; i++) {
    const angle = Math.PI * (1 + i / 8);
    const [x, y] = [Math.cos(angle), Math.sin(angle)];
    g.moveTo(25 * x, 25 * y).lineTo(30 * x, 30 * y);
  }
  g.stroke({ width: 3.5, color: FACE, cap: 'round' });
  return g.circle(-7, -5, 3).circle(7, -5, 3).fill(COLOR.ink).moveTo(-10, 3).arc(0, 3, 10, Math.PI, 0, true).closePath().fill(COLOR.ink);
}

function drawSorry(): Graphics {
  return face()
    .circle(-7, -2, 3).circle(7, -2, 3).fill(COLOR.ink)
    .moveTo(-13, -8).lineTo(-5, -12).moveTo(13, -8).lineTo(5, -12)
    .moveTo(-7, 12).quadraticCurveTo(0, 4, 7, 12)
    .stroke({ width: 3, color: COLOR.ink, cap: 'round' })
    .moveTo(12, 2).quadraticCurveTo(18, 11, 12, 13).quadraticCurveTo(6, 11, 12, 2)
    .fill(TEAR).stroke({ width: 1.5, color: COLOR.ink });
}

function drawLaugh(): Graphics {
  return face()
    .moveTo(-13, -3).lineTo(-8, -9).lineTo(-3, -3).moveTo(3, -3).lineTo(8, -9).lineTo(13, -3)
    .stroke({ width: 3, color: COLOR.ink, cap: 'round', join: 'round' })
    .moveTo(-12, 2).arc(0, 2, 12, Math.PI, 0, true).closePath().fill(COLOR.ink)
    .ellipse(0, 10, 6, 3).fill(COLOR.danger)
    .circle(-20, 3, 4.5).circle(20, 3, 4.5).fill(TEAR).stroke({ width: 1.5, color: COLOR.ink });
}

function drawPanic(): Graphics {
  return face(0xc9e6ff)
    .circle(-8, -5, 6.5).circle(8, -5, 6.5).fill(0xffffff).stroke({ width: 2.5, color: COLOR.ink })
    .circle(-8, -5, 2).circle(8, -5, 2).fill(COLOR.ink)
    .ellipse(0, 11, 5, 6.5).fill(COLOR.ink)
    .roundRect(-28, -28, 5, 13, 2).roundRect(-28, -12, 5, 5, 2).roundRect(23, -28, 5, 13, 2).roundRect(23, -12, 5, 5, 2)
    .fill(COLOR.danger).stroke({ width: 1.5, color: COLOR.ink });
}

/** A pale crow that one can see through. It flies on the spot beside what it means, with an arrow. */
class CrowArt {
  readonly shape = new Container();
  private readonly bird = new Container();
  private readonly wing: Graphics;
  private readonly arrow: Graphics;
  private readonly ring = new Graphics().circle(0, 0, 24).stroke({ ...INK, width: 9 }).circle(0, 0, 24).stroke({ width: 4, color: COLOR.ghost });

  constructor() {
    // Looks to the right.
    const line = { ...INK, width: 3.5 };
    const body = new Graphics()
      .poly([-18, 2, -42, 2, -38, 10, -44, 16, -16, 13]).fill(COLOR.ghost).stroke(line)
      .poly([26, -13, 45, -6, 25, -2]).fill(COLOR.light).stroke(line)
      .ellipse(0, 5, 24, 15).fill(COLOR.ghost).stroke(line)
      .circle(17, -9, 13).fill(COLOR.ghost).stroke(line)
      .circle(20, -11, 3.5).fill(COLOR.ink);
    this.wing = new Graphics().poly([10, 0, -14, 0, -30, -34, -10, -27, 0, -31]).fill(0xd6caff).stroke(line);
    this.wing.y = 2;
    this.bird.addChild(body, this.wing);
    this.arrow = new Graphics().poly([0, -5, 20, -5, 20, -13, 36, 0, 20, 13, 20, 5, 0, 5]).fill(COLOR.light).stroke(line);
    this.shape.addChild(this.ring, this.bird, this.arrow);
    this.shape.alpha = 0.9;
  }

  /** `target` is what it points at, on the screen or off it. */
  draw(target: Vec, screen: Size, time: number): void {
    // On the side of it that is nearer to the middle.
    const side = target.x > screen.width / 2 ? -1 : 1;
    const at = inside({ x: target.x + side * CROW_WAY.x, y: target.y - CROW_WAY.y }, screen, 70);
    const angle = Math.atan2(target.y - at.y, target.x - at.x);
    this.bird.position.set(at.x, at.y + 5 * Math.sin(time * 3));
    this.bird.scale.x = target.x < at.x ? -1 : 1;
    this.wing.scale.y = Math.cos(time * 9);
    const reach = 46 + 4 * Math.sin(time * 6);
    this.arrow.position.set(at.x + reach * Math.cos(angle), at.y + reach * Math.sin(angle));
    this.arrow.rotation = angle;
    this.ring.position.copyFrom(target);
    this.ring.scale.set(1 + 0.12 * Math.sin(time * 6));
  }
}
