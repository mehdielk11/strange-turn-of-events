import { MAX_GUESSED } from '../net/tuning';
import { pathLength } from '../sim/chainPath';
import type { Vec } from '../sim/math';
import { BROKEN } from '../sim/props';
import type { Room } from '../sim/room';
import { BELL_STRIKE, CHAIN_LENGTH, DT, GRAVITY, JUMP_SEEN_TICKS, JUMP_SPEED, TUG_SPEED, TUG_WAIT_TICKS } from '../sim/tuning';
import type { HeroView, WorldView } from '../sim/world';

/**
 * Something that happened, told once. `at` is the middle of the hero, or of the thing. `strength` goes from 0 to 1:
 *
 * - `jump`: by the speed upwards: 1 from the ground, 0.6 for a hop off a wall, less if the chain holds the hero back.
 * - `land`: by the speed on the ground: 1 at LAND_FULL, about 0.5 after a jump on the flat. Slower than LAND_LEAST is none.
 * - `tug`: by the pull that came through to the partner: 1 for all of TUG_SPEED, 0 if the partner stands firm.
 * - `chainTight`: by how suddenly it caught: the speed at which it was running out, 1 at CHAIN_FULL.
 * - `chainSlack`: by the speed at which its ends come together, on the same scale.
 * - `push`: 1 if it is the way that the clapper goes, or if that hangs still, and 0 if it is against it.
 * - `plunge`: by how far that was, 1 at PLUNGE_FULL.
 * - all others: always 1.
 *
 * `slip`: the grip is gone, and the hero slides down the wall. `heavy` and `glow`: the skill was taken up. `fall`: a hero
 * is below the room; `return`: a hero was put back, after a fall or by Reset. `crack`: a floor gives way. `ring`: the
 * clapper strikes the bell. `push`: both hang from the clapper and begin to push it the same way, which counts. `snap`:
 * the chain is there from now on, and `at` is midway between the heroes. `plunge`: in a tall room somebody has come down on a floor
 * at least LONG_FALL below the last one, `metres` of them. `lantern`: the two have lit one, there. `chime`: a hidden bell was touched,
 * the one with this number in this room. `room`: the game went on to another room, or to the first one again after the end.
 */
export type GameEvent =
  | { t: 'jump' | 'land' | 'brace' | 'tug' | 'grab' | 'slip' | 'heavy' | 'glow' | 'fall' | 'return'; who: 0 | 1; at: Vec; strength: number }
  | { t: 'chainTight' | 'chainSlack'; strength: number }
  | { t: 'crack' | 'ghostSolid' | 'ring' | 'snap'; at: Vec }
  | { t: 'push'; at: Vec; strength: number }
  | { t: 'plunge'; who: 0 | 1; at: Vec; metres: number; strength: number }
  | { t: 'lantern'; at: Vec }
  | { t: 'chime'; at: Vec; room: number; n: number }
  | { t: 'room'; room: number }
  | { t: 'topple' }
  | { t: 'finished' };

type HeroEvent = Exclude<Extract<GameEvent, { who: 0 | 1 }>, { t: 'plunge' }>;

/** Metres per second. Falls of 2 cm, as when a hero is put down, are no landings. */
const LAND_LEAST = 1;
const LAND_FULL = 15;
const CHAIN_FULL = 10;
/** The chain is slack again once it is this many metres short of its length: at rest it is now just tight, now not quite. */
const SLACK_LEAST = 0.1;
/** What the own hero really did may come this many ticks before or after what was guessed, and still be the same. */
const SAME_WITHIN = MAX_GUESSED + 2;
/** Metres. Nobody climbs down so far by hanging from the chain. */
export const LONG_FALL = 6;
const PLUNGE_FULL = 30;
/** Both fall at the same time: that is one fall, if they land within so many ticks. */
const SAME_FALL = 150;
/** Steps in a new room until the ground is found, and with it whether a hero is still braced. */
const FIRST_STEPS = 2;

const BOTH = [0, 1] as const;
/** What a hero does for as long as it goes on, and what it is called when it begins. */
const STANCES = [['bracing', 'brace'], ['grabbing', 'grab'], ['heavy', 'heavy'], ['glowing', 'glow']] as const;

/** Something the own hero did that was told, but is not certain yet. `undone`: by what is known now, it never was. */
type Report = { t: HeroEvent['t']; tick: number; undone: boolean };

/**
 * Turns the changes of the world into events that come once, though ticks are guessed and run again. What the own hero
 * does shows at once, in the guessed world: jump, brace, tug, grab and the skill. All else is told when it is certain.
 *
 * What was told of the own hero is never taken back. If it did the same thing a little earlier or later than guessed, that
 * is not told again; what was not guessed at all is told when it is certain.
 */
export class Events {
  private readonly player: 0 | 1;
  private readonly rooms: readonly Room[];
  private guessed: WorldView | null = null;
  private certain: WorldView | null = null;
  /** What the next certain view is compared with: `certain`, but see `goOn`. */
  private base: WorldView | null = null;
  private reports: Report[] = [];
  private isTight = false;
  /** The height at which each last stood on something in this room. */
  private stood: [number | null, number | null] = [null, null];
  private plungedAt = -Infinity;

  constructor(player: 0 | 1, rooms: readonly Room[]) {
    this.player = player;
    this.rooms = rooms;
  }

  /** The guessed world turned out to be not `was` but `is`, at the same tick. Call before the next `update`. */
  correct(was: WorldView, is: WorldView): void {
    this.guessed = is;
    const [before, after] = [was.heroes[this.player], is.heroes[this.player]];
    for (const [key, t] of STANCES) {
      const report = before[key] && !after[key] && this.reports.findLast((r) => r.t === t);
      if (report) report.undone = true;
    }
    for (const [t, when] of [['jump', jumpedAt], ['tug', tuggedAt]] as const) {
      const [from, to] = [when(was, before), when(is, after)];
      const report = from !== to && this.reports.find((r) => r.t === t && r.tick === from);
      if (!report) continue;
      const isOther = this.reports.some((r) => r.t === t && r.tick === to);
      if (to !== null && !isOther && Math.abs(to - report.tick) <= SAME_WITHIN) report.tick = to;
      else report.undone = true;
    }
  }

  /**
   * Call every frame, once for each view of `session.takeConfirmed()`, with the world as it is guessed now and with
   * `session.confirmedTick`. Views that do not follow on the last one begin anew, and tell nothing.
   */
  update(predicted: WorldView, confirmed: WorldView, tick: number): GameEvent[] {
    // First of all, as the same step may be new in both.
    const own = this.seeGuessed(predicted);
    return confirmed.tick <= tick ? [...own, ...this.seeCertain(confirmed)] : own;
  }

  private seeGuessed(now: WorldView): GameEvent[] {
    const { guessed: last, player } = this;
    this.guessed = now;
    if (!last || now.tick < last.tick) {
      this.reports = [];
      return [];
    }
    const isElsewhere = this.isElsewhere(last, now);
    if (isElsewhere || now.since <= FIRST_STEPS) this.guessed = goOn(last, now);
    if (isElsewhere) return [];
    return actions(last, now, player).flatMap(({ event, tick }) => {
      const { t } = event;
      const undone = this.reports.find((r) => r.t === t && r.undone && tick - r.tick <= SAME_WITHIN);
      if (undone) {
        undone.tick = tick;
        undone.undone = false;
        return [];
      }
      this.reports.push({ t, tick, undone: false });
      return [event];
    });
  }

  private seeCertain(now: WorldView): GameEvent[] {
    if (now === this.certain) return [];
    const { base: last, rooms } = this;
    this.certain = this.base = now;
    this.reports = this.reports.filter((r) => r.tick >= now.tick - SAME_WITHIN);
    if (last?.tick !== now.tick - 1) {
      // Another run, or a world that was repaired.
      this.isTight = now.taut;
      this.stood = [null, null];
      this.plungedAt = -Infinity;
      return [];
    }
    const isElsewhere = this.isElsewhere(last, now);
    if (isElsewhere || now.since <= FIRST_STEPS) this.base = goOn(last, now);
    if (isElsewhere) {
      this.isTight = now.taut;
      this.stood = [null, null];
      if (!isSameStay(last, now)) return [{ t: 'room', room: now.room }, ...(hasToppled(last, now, rooms) ? [{ t: 'topple' } as const] : [])];
      return BOTH.map((who) => ({ t: 'return', who, at: now.heroes[who].pos, strength: 1 }));
    }

    const events: GameEvent[] = [];
    const room = rooms[now.room];
    for (const who of BOTH) {
      for (const { event, tick } of actions(last, now, who)) if (who !== this.player || !this.wasTold(event.t, tick)) events.push(event);
      events.push(...accidents(last.heroes[who], now.heroes[who], who, room));
    }
    if (now.chained && !last.chained) {
      const [wren, bodkin] = now.heroes;
      events.push({ t: 'snap', at: { x: (wren.pos.x + bodkin.pos.x) / 2, y: (wren.pos.y + bodkin.pos.y) / 2 } });
    }
    events.push(...this.chain(last, now));
    now.ghosts.forEach((isSolid, g) => {
      if (isSolid && !last.ghosts[g]) events.push({ t: 'ghostSolid', at: middle(room.ghosts[g]) });
    });
    now.cracked.forEach((crack, f) => {
      if (crack === BROKEN && last.cracked[f] !== BROKEN) events.push({ t: 'crack', at: middle(room.cracked[f]) });
    });
    if (strikes(now) && !strikes(last)) events.push({ t: 'ring', at: room.bell!.at });
    if (now.bell && last.bell && now.bell.push !== 0 && now.bell.push !== last.bell.push) {
      const isWith = now.bell.push * (now.bell.angle - last.bell.angle) >= 0;
      events.push({ t: 'push', at: middle(room.bell!.clapper), strength: isWith ? 1 : 0 });
    }
    if (room.tall) events.push(...this.plunges(now));
    const [lit, was] = [now.lantern?.at, last.lantern?.at];
    if (lit && (lit.x !== was?.x || lit.y !== was.y)) events.push({ t: 'lantern', at: middle(lit) });
    now.chimes.forEach((isFound, n) => {
      if (isFound && !last.chimes[n]) events.push({ t: 'chime', at: middle(room.chimes![n]), room: now.room, n });
    });
    if (now.finished && !last.finished) events.push({ t: 'finished' });
    return events;
  }

  /** Who has come down a long way. */
  private plunges({ heroes, tick }: WorldView): GameEvent[] {
    return BOTH.flatMap((who): GameEvent[] => {
      const { grounded, pos } = heroes[who];
      if (!grounded) return [];
      const metres = (this.stood[who] ?? pos.y) - pos.y;
      this.stood[who] = pos.y;
      if (metres < LONG_FALL || tick - this.plungedAt < SAME_FALL) return [];
      this.plungedAt = tick;
      return [{ t: 'plunge', who, at: pos, metres, strength: share(metres, PLUNGE_FULL) }];
    });
  }

  /** Whether that was told as it was guessed. Then it is settled, and will not do for another. */
  private wasTold(t: HeroEvent['t'], tick: number): boolean {
    const [nearest] = this.reports.filter((r) => r.t === t).sort((a, b) => Math.abs(a.tick - tick) - Math.abs(b.tick - tick));
    if (!nearest || Math.abs(nearest.tick - tick) > SAME_WITHIN) return false;
    this.reports.splice(this.reports.indexOf(nearest), 1);
    return true;
  }

  private chain(last: WorldView, now: WorldView): GameEvent[] {
    if (!this.isTight && now.taut) {
      this.isTight = true;
      return [{ t: 'chainTight', strength: share(stretching(last), CHAIN_FULL) }];
    }
    if (this.isTight && now.chained && lengthOf(now) < CHAIN_LENGTH - SLACK_LEAST) {
      this.isTight = false;
      return [{ t: 'chainSlack', strength: share(-stretching(now), CHAIN_FULL) }];
    }
    return [];
  }

  /** Whether the heroes were put somewhere: into another room, or back in this one. */
  private isElsewhere(last: WorldView, now: WorldView): boolean {
    return !isSameStay(last, now) || now.restarted || last.heroes.some((h) => h.pos.y < this.rooms[last.room].fallY);
  }
}

const isSameStay = (a: WorldView, b: WorldView): boolean => a.room === b.room && a.tick - a.since === b.tick - b.since;

/** What to compare the next view with once the heroes were put somewhere: a stance that they were in is not taken up anew. */
function goOn(last: WorldView, now: WorldView): WorldView {
  const hero = (i: 0 | 1): HeroView => {
    const is = { ...now.heroes[i] };
    for (const [key] of STANCES) is[key] ||= last.heroes[i][key];
    return is;
  };
  return { ...now, heroes: [hero(0), hero(1)] };
}

/** The tick of a hero's last jump; null if that is long ago. */
const jumpedAt = ({ tick }: WorldView, { sinceJump }: HeroView): number | null => (sinceJump < JUMP_SEEN_TICKS ? tick - sinceJump : null);
/** The same for the last tug on the ground. */
const tuggedAt = ({ tick }: WorldView, { tugWait }: HeroView): number | null => (tugWait > 0 ? tick - (TUG_WAIT_TICKS - tugWait) : null);

/** What a hero has done since `last`, each with its tick, or the latest that it can have been. There may be some ticks between. */
function actions(last: WorldView, now: WorldView, who: 0 | 1): { event: HeroEvent; tick: number }[] {
  const [before, hero] = [last.heroes[who], now.heroes[who]];
  const done: { event: HeroEvent; tick: number }[] = [];
  const add = (t: HeroEvent['t'], tick: number, strength: number): void =>
    void done.push({ event: { t, who, at: hero.pos, strength }, tick });

  const jumped = jumpedAt(now, hero);
  if (jumped !== null && jumped > last.tick) add('jump', jumped, share(hero.vel.y + (hero.sinceJump + 1) * GRAVITY * DT, JUMP_SPEED));
  const tugged = tuggedAt(now, hero);
  if (tugged !== null && tugged > last.tick) add('tug', tugged, share(pulled(last, now, who === 0 ? 1 : 0), TUG_SPEED));
  for (const [key, t] of STANCES) if (hero[key] && !before[key]) add(t, now.tick, 1);
  return done;
}

/** What happened to a hero in this step. */
function accidents(before: HeroView, hero: HeroView, who: 0 | 1, { fallY }: Room): HeroEvent[] {
  const add = (t: HeroEvent['t'], strength: number): HeroEvent => ({ t, who, at: hero.pos, strength });
  const speed = -Math.min(before.vel.y, hero.vel.y);
  const events: HeroEvent[] = [];
  if (hero.grounded && !before.grounded && speed >= LAND_LEAST) events.push(add('land', share(speed, LAND_FULL)));
  if (hero.grabbing && !hero.grounded && hero.grip === 0 && before.grip > 0) events.push(add('slip', 1));
  if (hero.pos.y < fallY) events.push(add('fall', 1));
  return events;
}

/** The speed that a hero has gained towards the partner, along the chain. */
function pulled(last: WorldView, now: WorldView, who: 0 | 1): number {
  if (!now.chained) return 0;
  const along = towards(last, who);
  const [from, to] = [last.heroes[who].vel, now.heroes[who].vel];
  return (to.x - from.x) * along.x + (to.y - from.y) * along.y;
}

/** The unit vector from a hero to where the chain leads. */
function towards(view: WorldView, who: 0 | 1): Vec {
  const path = pathOf(view);
  const [a, b] = who === 0 ? [path[0], path[1]] : [path[path.length - 1], path[path.length - 2]];
  const [x, y] = [b.x - a.x, b.y - a.y];
  const length = Math.hypot(x, y) || 1;
  return { x: x / length, y: y / length };
}

/** The speed at which the way from hero to hero, along the chain, is growing. */
const stretching = (view: WorldView): number =>
  -BOTH.reduce<number>((sum, who) => {
    const along = towards(view, who);
    const { vel } = view.heroes[who];
    return sum + vel.x * along.x + vel.y * along.y;
  }, 0);

const pathOf = ({ heroes, bends }: WorldView): Vec[] => [heroes[0].pos, ...bends, heroes[1].pos];
const lengthOf = (view: WorldView): number => pathLength(pathOf(view));
const strikes = ({ bell }: WorldView): boolean => bell !== null && Math.abs(bell.angle) >= BELL_STRIKE;
const middle = ({ x, y }: Vec): Vec => ({ x, y });
/** `value` as a share of `full`, from 0 to 1. */
const share = (value: number, full: number): number => Math.min(1, Math.max(0, value / full));

/** Whether the tower has fallen over between the two. */
const hasToppled = (last: WorldView, now: WorldView, rooms: readonly Room[]): boolean =>
  rooms[last.room].topples !== undefined && now.turned === now.since;
