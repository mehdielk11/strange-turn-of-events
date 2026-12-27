import { Container, Graphics } from 'pixi.js';
import type { Vec } from '../sim/math';
import { BROKEN, isLit } from '../sim/props';
import { distanceTo, type Bell, type Box, type Room } from '../sim/room';
import { BELL_STRIKE, DT, GLOW_RADIUS, GRAVITY } from '../sim/tuning';
import type { WorldView } from '../sim/world';
import { approach, COLOR, dashes, PX } from './look';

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

/** Ghost platforms, cracked floors and the bell of one room: what changes while the heroes are in it. */
export class PropsArt {
  readonly shape = new Container();
  private readonly ghosts: GhostArt[];
  private readonly floors: FloorArt[];
  private readonly bell: BellArt | null;

  constructor(room: Room) {
    this.ghosts = room.ghosts.map((b) => new GhostArt(b));
    this.floors = room.cracked.map((b) => new FloorArt(b));
    this.bell = room.bell ? new BellArt(room.bell, landingOf(room, room.bell)) : null;
    for (const art of [...this.ghosts, ...this.floors, this.bell]) if (art) this.shape.addChild(art.shape);
  }

  /** `isNew`: the heroes have just come here, so what is broken or rung already did not become so before anyone's eyes. */
  draw({ ghosts, cracked, bell, turned, heroes: [wren] }: WorldView, isNew: boolean, dt: number): void {
    this.ghosts.forEach((art, i) => art.draw(ghosts[i], wren.pos, wren.glowing));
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

/** A dotted outline while soft, filled while solid, and in between towards the edge of the light. */
class GhostArt {
  readonly shape = new Container();
  private readonly outline: Graphics;
  private readonly inside: Graphics;
  private readonly edge: Graphics;

  constructor(private readonly box: Box) {
    const inner = { ...box, hw: box.hw - 0.03, hh: box.hh - 0.03 };
    this.inside = fill(new Graphics(), box, COLOR.ghost);
    this.edge = new Graphics().poly(cornersOf(inner)).stroke({ width: 6, color: 0xffffff, join: 'round' });
    this.outline = dashes(new Graphics(), cornersOf(inner), 12, 11).stroke({ width: 5, color: 0xffffff, cap: 'round' });
    this.shape.addChild(this.inside, this.edge, this.outline);
  }

  draw(solid: boolean, wren: Vec, glowing: boolean): void {
    // In the light and still soft: somebody, or the chain, is in the way.
    const isBlocked = !solid && glowing && isLit(this.box, wren);
    const nearness = solid ? Math.max(0, Math.min(1, (GLOW_RADIUS - distanceTo(this.box, wren)) / FADE)) : 0;
    this.inside.alpha = solid ? 0.3 + 0.7 * nearness : isBlocked ? 0.25 : 0.05;
    this.edge.visible = solid && nearness === 1;
    this.outline.visible = !this.edge.visible;
    this.outline.tint = isBlocked ? COLOR.danger : solid ? COLOR.light : COLOR.ghost;
    this.inside.tint = isBlocked ? COLOR.danger : 0xffffff;
  }
}

/** A floor of another stone, with a few fine lines, that cracks more and more and falls to pieces. */
class FloorArt {
  readonly shape = new Container();
  private readonly floor = new Container();
  private readonly cracks: Graphics[];
  private readonly pieces: { shape: Graphics; from: Vec; v: Vec; spin: number }[];
  private was = 0;
  /** Seconds since it broke. */
  private falling = FALL_TIME;

  constructor(box: Box) {
    const { x, y, hw, hh } = box;
    const noise = noiseFrom(Math.round(x * 100 + y * 10));
    this.floor.addChild(
      new Graphics().poly(cornersOf({ ...box, hw: hw - 0.02, hh: hh - 0.02 })).stroke({ width: 5, color: COLOR.crackedEdge, join: 'round' }),
      fill(new Graphics(), box, COLOR.cracked),
      new Graphics().rect((x - hw) * PX, -(y + hh) * PX, hw * 2 * PX, 5).fill(COLOR.crackedEdge),
    );
    // From the top to the bottom, with a bend or two. The first are there from the start.
    const line = (i: number, of: number, width: number): Graphics => {
      const g = new Graphics();
      let px = x - hw + (2 * hw * (i + 0.25 + 0.5 * noise())) / of;
      g.moveTo(px * PX, -(y + hh) * PX);
      for (let n = 1; n <= 3; n++) {
        px = Math.max(x - hw + 0.03, Math.min(x + hw - 0.03, px + (noise() - 0.5) * 0.35));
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
      const cut = (): number => 0.42 + 0.1 * noise();
      const shape = new Graphics()
        .poly([-w * cut(), -h * cut(), w * cut(), -h * cut(), w * cut(), h * cut(), -w * cut(), h * cut()].map((n) => n * PX))
        .fill(COLOR.cracked)
        .stroke({ width: 3, color: COLOR.crackedEdge });
      return { shape, from, v: { x: (noise() - 0.5) * 3, y: (noise() - 0.6) * 2 }, spin: (noise() - 0.5) * 9 };
    });
    this.shape.addChild(this.floor, ...this.pieces.map((p) => p.shape));
  }

  draw(cracked: number, isNew: boolean, dt: number): void {
    const isBroken = cracked === BROKEN;
    if (isNew || !isBroken) this.falling = FALL_TIME;
    else if (this.was !== BROKEN) this.falling = 0;
    else this.falling = Math.min(FALL_TIME, this.falling + dt);
    this.was = cracked;

    this.floor.visible = !isBroken;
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

/** The bell cut open, so that the clapper is seen in it, and a light for each stroke that it takes. */
class BellArt {
  readonly shape = new Container();
  private readonly clapper = new Container();
  private readonly body: Graphics;
  private readonly wave: Graphics;
  private readonly lights: Graphics[];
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
    const line = (g: Graphics): Graphics =>
      g
        .moveTo(-w - 22, h + 12)
        .quadraticCurveTo(-w, h - 10, -w * 0.82, h * 0.55)
        .bezierCurveTo(-w * 0.72, h * 0.05, -w * 0.4, -26, 0, -26)
        .bezierCurveTo(w * 0.4, -26, w * 0.72, h * 0.05, w * 0.82, h * 0.55)
        .quadraticCurveTo(w, h - 10, w + 22, h + 12);
    this.body = new Graphics();
    line(this.body).fill({ color: 0xffffff, alpha: 0.13 });
    line(this.body).stroke({ width: 14, color: 0xffffff, cap: 'round', join: 'round' });
    this.wave = new Graphics().circle(0, 0, 40).stroke({ width: 6, color: COLOR.bronze });

    const [cw, ch] = [hw * PX, hh * PX];
    this.clapper.addChild(
      new Graphics().moveTo(0, 0).lineTo(0, h).stroke({ width: 12, color: COLOR.ink }).moveTo(0, 0).lineTo(0, h).stroke({ width: 6, color: COLOR.boxEdge }),
      new Graphics().roundRect(-cw, h - ch, cw * 2, ch * 2, 8).fill(COLOR.boxEdge).stroke({ width: 5, color: COLOR.ink }),
      new Graphics().circle(0, 0, 9).fill(COLOR.boxEdge).stroke({ width: 4, color: COLOR.ink }),
    );
    this.lights = Array.from({ length: swings }, (_, i) =>
      new Graphics().circle((i - (swings - 1) / 2) * 32, h * 0.5, 10).fill(0xffffff).stroke({ width: 4, color: 0xffffff }),
    );
    this.shape.addChild(this.body, this.wave, ...this.lights, this.clapper);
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
    const full = rung >= this.lights.length;
    this.body.tint = loud > 0.6 || full ? COLOR.lamp : COLOR.bronze;
    this.body.rotation = this.side * loud * 0.05 * Math.cos(this.since * 40);
    this.wave.visible = loud > 0;
    this.wave.position.set(this.side * this.reach, this.drop);
    this.wave.scale.set(1 + 3 * (1 - loud));
    this.wave.alpha = loud;
    this.lights.forEach((g, i) => {
      const on = Math.max(0, Math.min(1, this.rung - i));
      g.tint = on > 0.5 ? COLOR.lamp : COLOR.bronze;
      g.alpha = 0.3 + 0.7 * on;
    });
  }
}

/** Numbers from 0 to 1, the same in every window. */
function noiseFrom(seed: number): () => number {
  let s = seed;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return (s >>> 16) / 65536;
  };
}
