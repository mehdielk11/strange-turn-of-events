import { stopAtContacts } from '../sim/chainSolver';
import type { Vec } from '../sim/math';
import { contactsAt, type Box } from '../sim/room';
import { DT, GRAVITY } from '../sim/tuning';
import type { HeroView, WorldView } from '../sim/world';

/** Seconds over which a corrected partner slides to the right place. */
const SMOOTH_TIME = 0.1;
/** A hero this many metres from where its speed would have taken it was put there. */
const JUMP = 2;

/**
 * Turns the world, which moves 60 times a second and may be corrected afterwards, into what to show in each frame.
 * Heroes are drawn ahead of the last tick by their own speed, so nothing is shown later than it could be.
 */
export class Motion {
  private readonly boxes: Box[];
  private readonly partner: 0 | 1;
  private last: WorldView | null = null;
  /** From where the partner is to where it is drawn, and the seconds until they are the same. */
  private offset: Vec = { x: 0, y: 0 };
  private offsetLeft = 0;

  constructor(boxes: Box[], partner: 0 | 1) {
    this.boxes = boxes;
    this.partner = partner;
  }

  /** `ahead` is the time since the world's tick, in ticks. `corrected`: ticks were run again since the last call. */
  draw(world: WorldView, ahead: number, corrected: boolean, dt: number): WorldView {
    this.slide(dt);
    const { last, partner } = this;
    this.last = world;
    if (last) {
      const ticks = world.tick - last.tick;
      const misses = world.heroes.map(({ pos }, i): Vec => {
        const expected = this.carryOn(last.heroes[i], last.taut, Math.max(0, ticks));
        return { x: expected.x - pos.x, y: expected.y - pos.y };
      });
      if (ticks < 0 || misses.some((m) => Math.hypot(m.x, m.y) > JUMP)) {
        this.offsetLeft = 0;
        this.offset = { x: 0, y: 0 };
      } else if (corrected) {
        this.offsetLeft = SMOOTH_TIME;
        this.offset = { x: this.offset.x + misses[partner].x, y: this.offset.y + misses[partner].y };
      }
    }

    const shown = (i: 0 | 1): HeroView => {
      const hero = world.heroes[i];
      const { x, y } = this.carryOn(hero, world.taut, ahead);
      return { ...hero, pos: i === partner ? { x: x + this.offset.x, y: y + this.offset.y } : { x, y } };
    };
    return { ...world, heroes: [shown(0), shown(1)] };
  }

  /** Takes the partner evenly on towards where it is. */
  private slide(dt: number): void {
    const share = this.offsetLeft > dt ? 1 - dt / this.offsetLeft : 0;
    this.offset = { x: this.offset.x * share, y: this.offset.y * share };
    this.offsetLeft = Math.max(0, this.offsetLeft - dt);
  }

  /** Where a hero gets in that many ticks if nothing changes, without entering a box. */
  private carryOn({ pos, vel, grounded }: HeroView, taut: boolean, ticks: number): Vec {
    const at = { ...pos };
    const v = { ...vel };
    for (let left = ticks; left > 0; left--) {
      // On a taut chain the pull makes up for most of the weight.
      if (!grounded && !taut) v.y -= GRAVITY * DT;
      stopAtContacts(v, contactsAt(this.boxes, at));
      const time = Math.min(left, 1) * DT;
      at.x += v.x * time;
      at.y += v.y * time;
    }
    return at;
  }
}
