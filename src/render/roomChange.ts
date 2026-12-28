import { solidBoxes, solidIn } from '../sim/props';
import type { Room } from '../sim/room';
import type { WorldView } from '../sim/world';
import { Motion } from './motion';

/** Seconds in which the picture goes dark, and as many in which it gets light again. */
const FADE_TIME = 0.15;

/**
 * What to show in a frame. `light` goes from 0, which is dark, to 1. `isNew`: the heroes are in another place than in the
 * frame before, so nothing may move there from where it was.
 */
export type Picture = { view: WorldView; light: number; isNew: boolean };

/** Whether the heroes tumbled into the room as the tower fell, and did not walk in. */
const fellInto = ({ turned, since }: WorldView): boolean => turned === since;

/** One stay in a room: which, and the tick at which it began. */
type Stay = { room: number; from: number };
const stayOf = ({ room, tick, since }: WorldView): Stay => ({ room, from: tick - since });

/**
 * Leads the picture from room to room. The world may change rooms on a wrong guess and be back a moment later. So the
 * picture stands still until the change is certain, for 10 ticks at most, while the heroes stand in the exit anyway. Only
 * then it goes dark, and the room changes in the dark. A change that was wrong is never seen.
 *
 * When the tower falls, the picture goes on without a break: that is settled two seconds before, and the camera hides it.
 */
export class RoomChange {
  private readonly rooms: Room[];
  /** What is shown; null as long as it is not certain where the game begins. */
  private shown: Stay | null = null;
  private motion = new Motion(() => []);
  private light = 0;
  /** The picture of the last frame, and the world as it was then. While the picture stands still they stay as they are. */
  private last: { view: WorldView; world: WorldView } | null = null;
  /** Whether the world has been elsewhere since. */
  private wasAway = false;

  constructor(rooms: Room[]) {
    this.rooms = rooms;
  }

  /** The world turned out to be not `was` but `is`, at the same tick. Call before the next `draw`. */
  correct(was: WorldView, is: WorldView): void {
    // If only one of them is shown here, `draw` sees that the world has left or is back.
    if (this.isShown(was) && this.isShown(is)) this.motion.correct(was, is);
  }

  /** `ahead` is the time since the world's tick, in ticks. No guess can change the world of tick `certain` any more. */
  draw(world: WorldView, ahead: number, certain: number, dt: number): Picture {
    const isHere = this.isShown(world);
    const falls = !isHere && this.shown?.room === world.room - 1 && fellInto(world);
    const isLeaving = !isHere && !falls && stayOf(world).from <= certain;
    const step = dt / FADE_TIME;
    this.light = this.shown && !isLeaving ? Math.min(1, this.light + step) : Math.max(0, this.light - step);

    const isNew = !this.last || falls || (isLeaving && this.light === 0);
    if (falls || (isLeaving && this.light === 0)) {
      this.shown = stayOf(world);
      const room = this.rooms[world.room];
      this.motion = new Motion((view) => solidBoxes(room, solidIn(room, view)));
    } else if (isHere) {
      if (this.wasAway) this.motion.goOn(this.last!.world, world);
    } else {
      this.wasAway = true;
      this.last ??= { view: world, world };
      return { view: this.last.view, light: this.light, isNew };
    }
    this.wasAway = false;
    this.last = { view: this.motion.draw(world, ahead, dt), world };
    return { view: this.last.view, light: this.light, isNew };
  }

  private isShown(world: WorldView): boolean {
    const { room, from } = stayOf(world);
    return this.shown?.room === room && this.shown.from === from;
  }
}
