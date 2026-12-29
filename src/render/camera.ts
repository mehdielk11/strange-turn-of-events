import type { Vec } from '../sim/math';
import { turned, type Room } from '../sim/room';
import { DT, SHAKE_TICKS } from '../sim/tuning';
import type { WorldView } from '../sim/world';

/** Metres that are always in view, screen permitting: close by, while somebody hangs or swings, and for who wants no zooming. */
const NEAR = { w: 8.2, h: 5.6 };
const WIDE = { w: 12, h: 8.2 };
const CALM = { w: 10, h: 6.8 };
/** Metres kept free around the heroes: wished for, and at the very least. */
const ROOM_AROUND = 2;
const LEAST_AROUND = 1.2;
/** How far above the heroes the camera looks: more air, less floor. */
const LOOK_UP = 0.9;
/** Seconds in which the camera covers most of the way to the heroes. */
const LAG = 0.2;
/** The same for how close it is: a jump changes little. */
const ZOOM_LAG = 0.7;
/** Heroes moving further than this many metres in one frame were put there: so is the camera. */
const JUMP = 3;
/** Metres shown beyond the room's sides. */
const SIDE_MARGIN = 1;
/** The camera looks as far ahead as the heroes get in this many seconds, and gets there slowly. */
const AHEAD = 0.26;
const AHEAD_LAG = 0.55;
const MOST_AHEAD = 1.1;

/** `x` and `y`: the point of the room in the middle of the screen. `zoom`: pixels per metre. */
export type Shot = { x: number; y: number; zoom: number };

/** Follows both heroes smoothly, and never lets either out of view. */
export class Camera {
  private readonly left: number;
  private readonly right: number;
  private shot: Shot | null = null;
  private middle: Vec = { x: 0, y: 0 };
  private ahead = 0;

  constructor(room: Room) {
    this.left = Math.min(...room.boxes.map((b) => b.x - b.hw)) - SIDE_MARGIN;
    this.right = Math.max(...room.boxes.map((b) => b.x + b.hw)) + SIDE_MARGIN;
  }

  /** Goes on from where `before` looked, after a quarter turn of the room: what was in the middle of the screen stays there. */
  turnFrom({ shot, middle }: Camera): void {
    if (!shot) return;
    this.shot = { ...turned(shot), zoom: shot.zoom };
    this.middle = turned(middle);
  }

  /**
   * `width` and `height` of the screen in pixels, `dt` in seconds, `speed` how fast both go sideways on average. `calm`: no
   * looking ahead, and the zoom stays as it is for as long as both can be seen. `wide`: somebody hangs or swings, and has to see
   * where to.
   */
  follow(heroes: Vec[], width: number, height: number, dt: number, speed = 0, calm = false, wide = false): Shot {
    const xs = heroes.map((h) => h.x);
    const ys = heroes.map((h) => h.y);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const middle = { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
    const zoomFor = (around: number, w: number, h: number): number =>
      Math.min(width / Math.max(w, x1 - x0 + 2 * around), height / Math.max(h, y1 - y0 + 2 * around));

    const jumped = !this.shot || Math.hypot(middle.x - this.middle.x, middle.y - this.middle.y) > JUMP;
    const share = jumped ? 1 : 1 - Math.exp(-dt / LAG);
    this.middle = middle;
    const from = this.shot ?? { ...middle, zoom: 1 };

    const { w, h } = calm ? CALM : wide ? WIDE : NEAR;
    let zoom = from.zoom + (zoomFor(calm ? 0 : ROOM_AROUND, w, h) - from.zoom) * (jumped ? 1 : 1 - Math.exp(-dt / ZOOM_LAG));
    zoom = Math.min(zoom, zoomFor(LEAST_AROUND, 0, 0));
    const [hw, hh] = [width / 2 / zoom, height / 2 / zoom];
    const isWider = this.right - this.left > 2 * hw;
    const wish = calm ? 0 : clamp(speed * AHEAD, -MOST_AHEAD, MOST_AHEAD);
    this.ahead = jumped ? 0 : wish + (this.ahead - wish) * Math.exp(-dt / AHEAD_LAG);
    const aim = isWider ? clamp(middle.x + this.ahead, this.left + hw, this.right - hw) : (this.left + this.right) / 2;

    const x = from.x + (aim - from.x) * share;
    const y = from.y + (middle.y + LOOK_UP - from.y) * share;
    this.shot = {
      x: clamp(x, x1 + LEAST_AROUND - hw, x0 - LEAST_AROUND + hw),
      y: clamp(y, y1 + LEAST_AROUND - hh, y0 - LEAST_AROUND + hh),
      zoom,
    };
    return this.shot;
  }
}

/** Seconds in which the picture turns level after the tower has fallen. */
export const ROLL_TIME = 1.5;
/** How far it shakes before, in metres, and how fast, in radians a second. */
const SHAKE = 0.07;
const SHAKE_SPEED = 47;
/** Seconds in which it goes dark instead, and in which it gets light again, for who wants no camera movement. */
const FADE = 0.2;

/** `angle`: how far the picture is turned, in radians, anticlockwise on the screen. `x` and `y`: by how much it is off, in metres. */
export type Roll = Vec & { angle: number; light: number };

/**
 * How the camera hides that the tower falls in one step. The room is turned a quarter clockwise, so at that moment the
 * picture is turned back by as much, and nothing seems to have moved; then it rolls until it is level. `calm`: no shaking and
 * no rolling, but a short moment in the dark.
 */
export function rollOf({ turned: steps, shaking }: Pick<WorldView, 'turned' | 'shaking'>, calm = wantsCalm()): Roll {
  const since = steps * DT;
  if (calm) {
    const left = shaking > 0 ? (SHAKE_TICKS - shaking) * DT : since;
    return { angle: 0, x: 0, y: 0, light: Math.min(1, left / FADE) };
  }
  const t = Math.min(1, since / ROLL_TIME);
  const angle = (1 - t * t * (3 - 2 * t)) * (Math.PI / 2);
  // More and more, up to the fall.
  const wide = (SHAKE * shaking) / SHAKE_TICKS;
  const at = shaking * DT * SHAKE_SPEED;
  return { angle, x: wide * Math.sin(at), y: wide * Math.sin(at * 1.7 + 1), light: 1 };
}

/** Whether the player has told the computer to show less movement. */
const wantsCalm = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;

const clamp = (n: number, low: number, high: number): number => Math.max(low, Math.min(high, n));
