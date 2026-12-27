import type { Vec } from '../sim/math';
import type { Room } from '../sim/room';

/** Metres that are always in view, screen permitting. */
const VIEW_WIDTH = 11.5;
const VIEW_HEIGHT = 7.8;
/** Metres kept free around the heroes: wished for, and at the very least. */
const ROOM_AROUND = 2;
const LEAST_AROUND = 1.2;
/** How far above the heroes the camera looks: more air, less floor. */
const LOOK_UP = 0.9;
/** Seconds in which the camera covers most of the way to the heroes. */
const LAG = 0.2;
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

  /**
   * `width` and `height` of the screen in pixels, `dt` in seconds, `speed` how fast both go sideways on average. `calm`: no
   * looking ahead, and the zoom stays as it is for as long as both can be seen.
   */
  follow(heroes: Vec[], width: number, height: number, dt: number, speed = 0, calm = false): Shot {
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

    let zoom = from.zoom + (zoomFor(calm ? 0 : ROOM_AROUND, VIEW_WIDTH, VIEW_HEIGHT) - from.zoom) * share;
    zoom = Math.min(zoom, zoomFor(LEAST_AROUND, 0, 0));
    const [hw, hh] = [width / 2 / zoom, height / 2 / zoom];
    const wide = this.right - this.left > 2 * hw;
    const wish = calm ? 0 : clamp(speed * AHEAD, -MOST_AHEAD, MOST_AHEAD);
    this.ahead = jumped ? 0 : wish + (this.ahead - wish) * Math.exp(-dt / AHEAD_LAG);
    const aim = wide ? clamp(middle.x + this.ahead, this.left + hw, this.right - hw) : (this.left + this.right) / 2;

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

const clamp = (n: number, low: number, high: number): number => Math.max(low, Math.min(high, n));
