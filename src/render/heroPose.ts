import type { Vec } from '../sim/math';
import { CLIMB_SPEED, DT, PULL_TICKS } from '../sim/tuning';
import type { HeroView } from '../sim/world';
import { approach, clamp, ease } from './look';

/**
 * How a hero holds the body. Lengths are in the units of the drawing, 100 to the metre, with the hero's middle at 0, 0, y
 * down and the soles of a standing hero at 50. Everything is as if the hero faced right.
 */

/** Soles of the feet, below the middle. */
const FLOOR = 50;
/** Seconds in which one pose gives way to another. */
const BLEND = 0.13;
/** Seconds a hero stands about before looking round for the partner. */
const BORED = 0.5;


/** The lengths of a body. `hip` is where the hips are when it stands, `ankle` how high the ankles are above the soles. */
export type Build = {
  hip: number;
  spine: number;
  /** Where the near and the far shoulder are beside the neck. */
  near: number;
  far: number;
  thigh: number;
  shin: number;
  ankle: number;
  upper: number;
  fore: number;
  /** Metres that a foot stays on the ground for in a run. */
  stride: number;
  /** How much longer arms get when they are up: cartoon arms, so that the hands are seen above the head and its hat. */
  stretch: number;
};

export const WREN: Build = { hip: 14, spine: 25, near: -5.5, far: 5.5, thigh: 15.5, shin: 15.5, ankle: 6.6, upper: 12.5, fore: 13, stride: 0.36, stretch: 1.6 };
export const BODKIN: Build = { hip: -1, spine: 30, near: -7, far: 5.5, thigh: 21, shin: 26, ankle: 5.4, upper: 16, fore: 20, stride: 0.5, stretch: 1.24 };

/** `ledge` is pulling up over an edge, `leap` is up along a wall from a hold on it. */
export type Doing = 'ground' | 'jump' | 'fall' | 'brace' | 'hang' | 'climb' | 'ledge' | 'grab' | 'slip' | 'leap' | 'cheer';

/** What there is to know beside the hero's own state. */
export type Around = {
  /** The way in which the chain leads off, as a unit vector with y up; null without a chain. */
  chain: Vec | null;
  /** Metres from here to the first thing that the chain touches, or to the partner. */
  toHold: number;
  taut: boolean;
  /** The side of the wall in reach, its distance from the hero's middle, and its top and bottom above that; in metres. */
  wall: { side: -1 | 1; gap: number; top: number; bottom: number } | null;
  partner: Vec;
  cheer: boolean;
};

/** Everything that is blended: hips, ankles and hands as places, the rest in radians. */
type Pose = {
  hipX: number;
  hipY: number;
  /** Of the back, forwards. */
  lean: number;
  /** Of the whole body round its middle. */
  turn: number;
  head: number;
  nearFootX: number;
  nearFootY: number;
  nearToe: number;
  farFootX: number;
  farFootY: number;
  farToe: number;
  nearHandX: number;
  nearHandY: number;
  farHandX: number;
  farHandY: number;
  /** The side to which the elbows go: -1 is down for arms held forwards, 1 for arms held up. */
  elbow: number;
  /** Arms that hold a body's weight are longer than others. */
  stretch: number;
};

export type Limb = { root: Vec; joint: Vec; end: Vec };
export type Body = {
  hip: Vec;
  /** Between the shoulders, where the neck begins. */
  shoulder: Vec;
  /** Of the back and of the head, in radians. */
  lean: number;
  tilt: number;
  turn: number;
  /** The near ones are those that are seen in front. */
  nearLeg: Limb;
  farLeg: Limb;
  nearArm: Limb;
  farArm: Limb;
  nearToe: number;
  farToe: number;
};

const at = (x: number, y: number): Vec => ({ x, y });

/** Two bones from `root` towards `target`. `bend` says to which side the joint goes. */
export function reach(root: Vec, target: Vec, first: number, second: number, bend: number): Limb {
  const [dx, dy] = [target.x - root.x, target.y - root.y];
  const far = Math.hypot(dx, dy) || 1e-6;
  const d = clamp(far, Math.abs(first - second) + 0.5, first + second - 0.01);
  const [ux, uy] = [dx / far, dy / far];
  const along = (first * first - second * second + d * d) / (2 * d);
  const off = Math.sqrt(Math.max(0, first * first - along * along)) * bend;
  return {
    root,
    joint: at(root.x + ux * along + uy * off, root.y + uy * along - ux * off),
    end: at(root.x + ux * d, root.y + uy * d),
  };
}

/** Where a foot is in a step, `t` from 0 to 1: on the ground it goes back as fast as the ground does. */
export function footAt(t: number, onGround: number, stride: number, lift: number): Vec & { toe: number } {
  if (t < onGround) return { x: stride * (0.5 - t / onGround), y: 0, toe: 0 };
  const u = (t - onGround) / (1 - onGround);
  const x = stride * (-0.5 + u * u * (3 - 2 * u));
  return { x, y: -lift * Math.sin(Math.PI * u) ** 0.8, toe: 0.9 * Math.sin(Math.PI * u) * (1 - 1.4 * u) };
}

const fraction = (n: number): number => n - Math.floor(n);
const smooth = (t: number): number => t * t * (3 - 2 * t);

/** How far the body rises in one pull at the chain, in units. */
const PULL = CLIMB_SPEED * PULL_TICKS * DT * 100;

/** How high the hands get when the arms are up. */
const highOf = ({ hip, spine, upper, fore, stretch }: Build): number => hip - spine + 3 - (upper + fore) * stretch * 0.96;

/**
 * How far up the chain a hand is, in units from the hero's middle, `t` from 0 to 2 after it took hold. In the first half it
 * holds: it stays where it is on the chain while the body comes up. In the second it lets go and reaches up again.
 */
function handAt(build: Build, t: number): number {
  const top = -highOf(build);
  return t < 1 ? top - PULL * smooth(t) : top - PULL * (1 - smooth(Math.min(1, (t - 1) * 1.15)));
}

/** How far up the chain the hand is that holds, in metres from the hero's middle. `climb` is that of the hero's view. */
export const gripOf = (build: Build, climb: number): number => handAt(build, climb % 1) / 100;

export class HeroPose {
  doing: Doing = 'ground';
  private did: Doing = 'ground';
  /** The way the hero is turned: -1 is left. */
  side: -1 | 1 = 1;
  /** From 0 to 1: how fast the hero falls, for the face. */
  fright = 0;
  /** Whether the head is turned round to the partner. */
  looksBack = false;
  /** The way to the partner while standing about, for the eyes. */
  gaze: Vec = at(0, 0);
  /** The hands are needed for something else than a lantern. */
  busy = false;
  private readonly build: Build;
  private time: number;
  private dt = 0;
  private step = 0;
  private from: Pose | null = null;
  private last: Pose | null = null;
  private blend = 1;
  private air = 0;
  private fell = 0;
  private wasAt: Vec | null = null;
  /** The edge over which the hero hops from a hold on a wall, in the room. */
  private over: Vec | null = null;
  /** Seconds since the hands caught a wall, or since they last did. */
  private held = 0;
  private leaps = 9;
  /** How deep the knees are bent after landing, and how fast that changes. */
  private give = 0;
  private giving = 0;
  private still = 0;
  private lifted = 0;
  private crouch = 0;
  /** Seconds left of a tug. */
  private pulls = 0;

  constructor(build: Build) {
    this.build = build;
    // So that the two do not breathe as one.
    this.time = build.spine;
  }

  tug(): void {
    this.pulls = 0.32;
  }

  /** The hero was put here: nothing goes on from before. */
  forget(): void {
    this.from = this.last = this.wasAt = this.over = null;
    this.blend = 1;
    this.air = this.fell = this.give = this.giving = this.still = 0;
  }

  /** Takes on the pose for this moment. */
  take(hero: HeroView, around: Around, dt: number): Body {
    this.dt = dt;
    this.time += dt;
    this.pulls = Math.max(0, this.pulls - dt);
    const moved = this.wasAt ? hero.pos.x - this.wasAt.x : 0;
    this.wasAt = { ...hero.pos };
    const doing = this.whatNow(hero, around, dt);
    this.did = this.doing;
    if (doing !== this.doing) {
      this.from = this.last;
      this.blend = 0;
      this.doing = doing;
    }
    this.face(hero, around, dt);
    this.land(hero, dt);
    this.lifted = approach(this.lifted, hero.glowing ? 1 : 0, dt * 7);
    this.crouch = approach(this.crouch, hero.heavy ? 1 : 0, dt * 8);

    const aim = this.aim(hero, around, moved);
    this.blend = Math.min(1, this.blend + dt / BLEND);
    const pose = this.from && this.blend < 1 ? between(this.from, aim, this.blend * this.blend * (3 - 2 * this.blend)) : aim;
    this.last = pose;
    return this.bodyOf(pose);
  }

  private whatNow(hero: HeroView, { taut, chain, wall, cheer }: Around, dt: number): Doing {
    this.air = hero.grounded ? 0 : this.air + dt;
    const hangs = !hero.grounded && !hero.grabbing && taut && chain !== null && chain.y > 0.25;
    this.held = hero.grabbing ? this.held + dt : 0;
    if (hero.grabbing) return hero.grip > 0 ? 'grab' : 'slip';
    if (hero.bracing) return 'brace';
    if (hero.edge) return 'ledge';
    if (hero.climb !== null) return 'climb';
    // A hop up along the wall that the hands have just let go of: over its edge, if that is in reach.
    if ((this.doing === 'grab' || this.doing === 'slip') && wall && hero.vel.y > 1 && Math.abs(hero.vel.x) < 1) {
      this.leaps = 0;
      this.over = wall.top < 0.5 ? at(hero.pos.x + wall.side * wall.gap, hero.pos.y + wall.top) : null;
    }
    this.leaps += dt;
    if (hero.grounded || this.leaps > 0.6 || hero.vel.y < -2.5) this.over = null;
    if (this.over) return 'ledge';
    if (this.leaps < 0.6 && hero.vel.y > 0 && wall && !hero.grounded) return 'leap';
    if (hangs) return 'hang';
    // Over the edge of a step, feet are off the ground for a moment.
    if (hero.grounded || (this.air < 0.07 && hero.vel.y < 3)) return cheer && Math.abs(hero.vel.x) < 1 ? 'cheer' : 'ground';
    return hero.vel.y > (this.doing === 'jump' ? -1 : 1) ? 'jump' : 'fall';
  }

  private face(hero: HeroView, { chain, wall, partner }: Around, dt: number): void {
    const { doing } = this;
    const way = Math.sign(hero.vel.x) as -1 | 0 | 1;
    const edge = hero.edge ?? this.over;
    if (doing === 'ledge' && edge) {
      // Over the edge it goes on the same way.
      if (this.doing !== this.did) this.side = edge.x > hero.pos.x ? 1 : -1;
    } else if (wall && (doing === 'grab' || doing === 'slip' || doing === 'leap' || doing === 'climb')) this.side = wall.side;
    else if (doing === 'brace' && chain) this.side = Math.abs(chain.x) > 0.15 ? (chain.x > 0 ? 1 : -1) : this.side;
    else if (Math.abs(hero.vel.x) > 0.4 && way !== 0) this.side = way;

    const stands = doing === 'ground' && Math.abs(hero.vel.x) < 0.3;
    this.still = stands ? this.still + dt : 0;
    const [dx, dy] = [(partner.x - hero.pos.x) * this.side, partner.y - hero.pos.y];
    const far = Math.hypot(dx, dy) || 1;
    this.looksBack = this.still > BORED && dx < -0.3;
    this.gaze = this.still > BORED ? at(dx / far, -dy / far) : at(0, 0);
    this.fright = ease(this.fright, doing === 'fall' ? clamp((-hero.vel.y - 3) / 6, 0, 1) : 0, dt, 0.06);
    this.busy = !['ground', 'cheer', 'jump', 'fall'].includes(doing);
  }

  /** The knees give when the feet come down, and spring back. */
  private land(hero: HeroView, dt: number): void {
    if (!hero.grounded) this.fell = Math.max(0, -hero.vel.y);
    else if (this.fell > 0) {
      if (this.fell > 2) this.giving = Math.min(1, this.fell / 11) * 330;
      this.fell = 0;
    }
    for (let left = Math.min(dt, 0.1); left > 0; left -= 1 / 120) {
      const h = Math.min(left, 1 / 120);
      this.giving += (-520 * this.give - 32 * this.giving) * h;
      this.give += this.giving * h;
    }
  }

  private aim(hero: HeroView, around: Around, moved: number): Pose {
    const { build, side, time } = this;
    const { spine, ankle } = build;
    const ground = FLOOR - ankle;
    const breath = Math.sin(time * 2.3);
    const arm = build.upper + build.fore;
    /** Hands are given from the shoulders, wherever those are. */
    const make = (p: Partial<Pose> & Pick<Pose, 'hipY' | 'lean'>, near: Vec, far: Vec): Pose => {
      const hipX = p.hipX ?? 0;
      const [sx, sy] = [hipX + spine * Math.sin(p.lean), p.hipY - spine * Math.cos(p.lean)];
      return {
        hipX, turn: 0, head: 0, elbow: -1, stretch: 1,
        nearFootX: 6, nearFootY: ground, nearToe: 0, farFootX: -7, farFootY: ground, farToe: 0,
        ...p,
        nearHandX: sx + near.x, nearHandY: sy + near.y, farHandX: sx + far.x, farHandY: sy + far.y,
      };
    };
    /** Hands that are at a place, whatever the shoulders do. */
    const hold = (pose: Pose, near: Vec, far: Vec): Pose => ({ ...pose, nearHandX: near.x, nearHandY: near.y, farHandX: far.x, farHandY: far.y });
    const high = highOf(build);
    const lantern = (pose: Pose): Pose => {
      if (this.lifted === 0) return pose;
      // Out in front, clear of the hat.
      const [x, y] = [arm * 0.95, build.hip - spine - arm * 0.72];
      return { ...pose, stretch: 1 + 0.3 * this.lifted, nearHandX: pose.nearHandX + (x - pose.nearHandX) * this.lifted, nearHandY: pose.nearHandY + (y - pose.nearHandY) * this.lifted };
    };
    const vx = hero.vel.x * side;
    const chain = around.chain && at(around.chain.x * side, -around.chain.y);

    switch (this.doing) {
      case 'ground': {
        const speed = Math.abs(hero.vel.x);
        const fast = clamp(speed / 5, 0, 1);
        const runs = clamp((speed - 0.15) / 0.9, 0, 1);
        const onGround = 0.64 - 0.29 * fast;
        const stride = build.stride * Math.min(1, 0.45 + speed * 0.2);
        // One step more of each foot for as far as the body goes while a foot is down, so that this foot stays where it is.
        this.step += (moved * side * onGround) / stride;
        const lift = 5 + 14 * fast;
        const [near, far] = [this.step, this.step + 0.5].map((t) => footAt(fraction(t), onGround, stride * 100, lift));
        const heavy = this.crouch;
        const swing = Math.sin((this.step - onGround / 2 + 0.25) * 2 * Math.PI);
        const bob = Math.cos(this.step * 4 * Math.PI) * 1.6 * fast;
        const pull = this.pulls > 0 && chain ? Math.sin((Math.PI * this.pulls) / 0.32) : 0;
        const wide = 1 + heavy * 1.1;
        const pose = make(
          {
            hipY: build.hip + this.give + runs * (1 + 4.5 * fast) - bob + breath * 0.5 * (1 - runs) + heavy * 11 + pull * 3,
            lean: 0.03 + 0.24 * fast + heavy * 0.42 + this.give * 0.012 - pull * 0.35 * Math.sign(chain?.x ?? 1),
            head: -0.1 * fast - heavy * 0.35,
            nearFootX: mixed(6 * wide, near.x, runs),
            nearFootY: ground + near.y * runs,
            nearToe: near.toe * runs,
            farFootX: mixed(-7 * wide, far.x, runs),
            farFootY: ground + far.y * runs,
            farToe: far.toe * runs,
          },
          at(mixed(4 + heavy * 6, 3 - swing * arm * 0.52, runs), mixed(arm * 0.95 + breath * 0.5, arm * 0.66 - Math.abs(swing) * 5, runs)),
          at(mixed(-4 + heavy * 9, 3 + swing * arm * 0.52, runs), mixed(arm * 0.95 + breath * 0.5, arm * 0.66 - Math.abs(swing) * 5, runs)),
        );
        if (pull > 0 && chain) return hold(pose, at(chain.x * (17 - 9 * pull), chain.y * 14 - 2), at(chain.x * (24 - 12 * pull), chain.y * 20 - 4));
        return lantern(pose);
      }
      case 'cheer': {
        const hop = Math.abs(Math.sin(time * 6.5));
        const wave = Math.sin(time * 13) * 4;
        return make(
          { elbow: 0.6, stretch: build.stretch, hipY: build.hip + 4 - hop * 7, lean: -0.08, head: -0.12, nearFootX: 7, nearFootY: ground - hop * 5, farFootX: -8, farFootY: ground - hop * 5 },
          at(16 + wave, -arm * build.stretch * 0.88),
          at(-16 + wave, -arm * build.stretch * 0.88),
        );
      }
      case 'jump': {
        const up = clamp(hero.vel.y / 8, 0, 1);
        return lantern(make(
          {
            hipY: build.hip - 1 + this.give, lean: 0.1 + 0.03 * vx, head: -0.16 * up,
            nearFootX: 12, nearFootY: ground - 15 + 5 * (1 - up), nearToe: 0.25,
            farFootX: -9 - 4 * up, farFootY: ground - 2, farToe: 0.75 * up,
          },
          at(arm * 0.62, -arm * (0.25 + 0.45 * up)),
          at(-arm * 0.66, arm * (0.1 - 0.3 * up)),
        ));
      }
      case 'fall': {
        const wild = 0.25 + 0.75 * this.fright;
        const [a, b] = [time * 19, time * 19 + 2.4];
        const tucked = this.crouch;
        return lantern(make(
          {
            hipY: build.hip + 1 - tucked * 2, lean: 0.03 * vx - 0.08 + tucked * 0.3, head: 0.18,
            nearFootX: 9 + 5 * wild * Math.sin(a * 0.7) - tucked * 3, nearFootY: ground - 9 - 4 * wild * Math.cos(a * 0.7) - tucked * 4, nearToe: 0.3,
            farFootX: -8 + 5 * wild * Math.sin(b * 0.7) + tucked * 6, farFootY: ground - 5 - 4 * wild * Math.cos(b * 0.7) - tucked * 6, farToe: 0.4,
          },
          at(arm * (0.7 + 0.2 * wild * Math.cos(a)), arm * (-0.45 + 0.35 * wild * Math.sin(a))),
          at(-arm * (0.7 + 0.2 * wild * Math.cos(b)), arm * (-0.45 + 0.35 * wild * Math.sin(b))),
        ));
      }
      case 'brace': {
        const pull = chain ?? at(1, 0);
        const strain = around.taut ? 1 : 0.35;
        const shiver = around.taut ? Math.sin(time * 43) * 0.35 : 0;
        const pose = make(
          {
            hipX: -pull.x * 4 * strain, hipY: build.hip + 9 + this.give * 0.4, lean: 0.1 - 0.42 * strain * Math.max(0.35, pull.x), head: 0.1,
            nearFootX: 20, nearFootY: ground, nearToe: -0.12, farFootX: -18, farFootY: ground, farToe: 0.1,
          },
          at(0, 0),
          at(0, 0),
        );
        // On the chain itself, one hand before the other, where the arms can reach it.
        const [one, two] = [13 + shiver, 21 + shiver];
        return hold(pose, at(pull.x * one, pull.y * one), at(pull.x * two, pull.y * two));
      }
      case 'climb': {
        const up = chain ?? at(0, -1);
        const { wall } = around;
        const pulls = hero.climb ?? 0;
        // With a wall beside it the body stays upright and walks up that. Otherwise it hangs along the chain.
        const turn = wall ? 0 : clamp(Math.atan2(up.x, -up.y), -1.25, 1.25);
        const [ux, uy] = wall ? [up.x, up.y] : [0, -1];
        const most = Math.max(20, around.toHold * 100 - 2);
        const hand = (t: number): Vec => {
          const y = Math.min(most, handAt(build, t % 2));
          // The one that reaches up lets go of the chain and swings out in front of it.
          const off = t % 2 > 1 ? 7 * Math.sin(Math.PI * Math.min(1, ((t % 2) - 1) * 1.15)) : 0;
          return at(ux * y + off, uy * y);
        };
        const u = fraction(pulls);
        const isNear = pulls < 1 ? 1 : -1;
        // It rises towards the hand that pulls, and gives a little as that comes to rest.
        const heave = Math.sin(Math.PI * u);
        const pose = make(
          { turn, elbow: 0.9, stretch: build.stretch, hipY: build.hip - 2 * heave, hipX: wall ? -5 : -1.5 * isNear * heave, lean: (wall ? 0.02 : 0.06 * isNear * heave) + 0.05, head: -0.3 + 0.12 * heave },
          at(0, 0),
          at(0, 0),
        );
        /** The foot across from the hand that holds pushes with it, and the other one steps up. */
        const foot = (t: number): { x: number; y: number; toe: number } => {
          const isPushing = t % 2 < 1;
          const v = smooth(t % 1);
          if (wall && wall.bottom * 100 < -30) {
            const [high, low] = [build.hip - 8, build.hip + (build.thigh + build.shin) * 0.72];
            const x = wall.gap * 100 - 13;
            return isPushing ? at3(x, high + (low - high) * v, -0.95 + 0.35 * v) : at3(x - 9 * Math.sin(Math.PI * v), low + (high - low) * v, -0.6 - 0.35 * v);
          }
          // On nothing but the chain: knees up, feet round it, and push.
          const [high, low] = [ground - (build.thigh + build.shin) * 0.55, ground - 3];
          return isPushing ? at3(3 + 7 * (1 - v), high + (low - high) * v, 0.2 + 0.5 * v) : at3(3 + 9 * v, low + (high - low) * v, 0.7 - 0.5 * v);
        };
        const [near, far] = [foot(pulls + 1), foot(pulls)];
        return hold(
          { ...pose, nearFootX: near.x, nearFootY: near.y, nearToe: near.toe, farFootX: far.x - (wall ? 0 : 4), farFootY: far.y, farToe: far.toe },
          hand(pulls),
          hand(pulls + 1),
        );
      }
      case 'ledge': {
        const place = hero.edge ?? this.over!;
        const edge = at((place.x - hero.pos.x) * side * 100, (hero.pos.y - place.y) * 100);
        // How far it has got: pulled up until the chest is at the edge, pressed up until the arms are straight, and over.
        const pressed = smooth(clamp((edge.y + 12) / 40, 0, 1));
        const over = smooth(clamp((26 - edge.x) / 42, 0, 1));
        const kneels = smooth(clamp((edge.y - 14) / 26, 0, 1));
        const walks = Math.sin(edge.y * 0.16);
        const onWall = edge.x - 13;
        /** A foot goes from the wall up onto the ledge, and stays there. */
        const foot = (wallY: number, x: number, up: number): Vec =>
          at(mixed(onWall, edge.x + x, up) - 9 * Math.sin(Math.PI * up) * (1 - over), mixed(wallY, edge.y - ankle, up) - 5 * Math.sin(Math.PI * up));
        const near = foot(build.hip + 12 + 9 * walks, 21, kneels);
        const far = foot(build.hip + 19 - 9 * walks * (1 - pressed), 11, over);
        const pose = make(
          {
            elbow: mixed(-0.7, 0.8, pressed), stretch: mixed(build.stretch, 1.08, Math.max(pressed, over)),
            hipX: mixed(1, 5, pressed) * (1 - over), hipY: build.hip + 4 * (1 - pressed) + 13 * kneels * (1 - over * 0.75),
            lean: 0.12 + 0.62 * pressed * (1 - over), head: mixed(-0.32, 0.05, pressed) - 0.25 * pressed * (1 - over),
            nearFootX: near.x, nearFootY: near.y, nearToe: -0.85 * (1 - kneels), farFootX: far.x, farFootY: far.y, farToe: mixed(-0.6, 0, over),
          },
          at(5 + 4 * over, arm * 0.8),
          at(-3, arm * 0.8),
        );
        // Both hands stay on the edge until the feet are over it.
        const lets = smooth(clamp((over - 0.35) / 0.65, 0, 1));
        return hold(
          pose,
          at(mixed(edge.x + 1, pose.nearHandX, lets), mixed(edge.y - 1, pose.nearHandY, lets)),
          at(mixed(edge.x + 5, pose.farHandX, lets), mixed(edge.y - 2, pose.farHandY, lets)),
        );
      }
      case 'leap': {
        // Off one foot, with the other knee high and both arms up along the wall.
        const up = clamp(hero.vel.y / 5.5, 0, 1);
        const wall = (around.wall?.gap ?? 0.27) * 100;
        const pose = make(
          {
            elbow: -0.5, stretch: 1 + (build.stretch - 1) * (1 - 0.3 * up), hipX: wall - 25, hipY: build.hip - 4 + 5 * up, lean: 0.12, head: -0.35,
            nearFootX: wall - 8, nearFootY: build.hip + 8, nearToe: -0.7, farFootX: wall - 10 - 6 * (1 - up), farFootY: ground + 2, farToe: 0.7,
          },
          at(0, 0),
          at(0, 0),
        );
        return hold(pose, at(wall - 1, high + 4 + 22 * up), at(wall + 1, high + 10 * up));
      }
      case 'hang': {
        const up = chain ?? at(0, -1);
        const turn = clamp(Math.atan2(up.x, -up.y), -1.25, 1.25);
        // Sideways to the chain: the legs are late.
        const swings = vx * Math.cos(turn) - hero.vel.y * Math.sin(turn);
        const trail = clamp(-swings * 3.4, -16, 16);
        const kick = Math.sin(time * 3.1) * 2;
        const pose = make(
          {
            turn, elbow: 1, stretch: build.stretch, hipY: build.hip, hipX: trail * 0.12, lean: 0.02 - trail * 0.004, head: -0.2,
            nearFootX: 4 + trail + kick, nearFootY: ground - 5 - Math.abs(trail) * 0.35, nearToe: 0.55,
            farFootX: -3 + trail * 1.25 - kick, farFootY: ground - 2 - Math.abs(trail) * 0.4, farToe: 0.7,
          },
          at(0, 0),
          at(0, 0),
        );
        const held = hold(pose, at(1.5, high + 7), at(0, high));
        return this.lifted > 0 ? { ...held, nearHandX: held.nearHandX + 15 * this.lifted, nearHandY: held.nearHandY + 4 * this.lifted } : held;
      }
      case 'grab':
      case 'slip': {
        const { gap, top, bottom } = around.wall ?? { gap: 0.3, top: 1, bottom: -9 };
        const wall = gap * 100;
        const slips = this.doing === 'slip';
        // Over the edge if there is one in reach, otherwise flat on the wall.
        const edge = clamp(-top * 100, high + 3, 0);
        const paddle = slips ? Math.sin(time * 26) * 5 : 0;
        const tired = !slips && hero.grip < 1 / 3 ? Math.sin(time * 60) * 0.9 : 0;
        // The catch: the body swings in, sags into the arms, and the feet look for a hold. Then now one, now the other
        // finds a better one, and the hero hangs lower as the arms get longer.
        const { held } = this;
        const lands = Math.exp(-held * 7);
        const seeks = slips ? 0 : Math.max(0, 1 - held / 0.45);
        const scrabble = Math.sin(held * 34) * 11 * seeks;
        const shifts = (offset: number): number => (slips ? 0 : 6 * Math.max(0, Math.sin(held * 2.6 + offset)) ** 6);
        const sag = slips ? 0 : 3 * (1 - lands) + 3 * (1 - hero.grip) + 0.8 * breath - 5 * lands * Math.cos(held * 16);
        const feet = (y: number, dx: number): Vec => {
          // Under the end of a wall that hangs down there is nothing to stand against.
          if (-bottom * 100 > y - 4) return at(wall - 6 - dx, y);
          return at(wall - 22 + 5 * Math.sin(time * 2.7 + dx), Math.max(y, ground - 6));
        };
        const [nearFoot, farFoot] = [feet(ground - 21 + paddle + scrabble - shifts(0), shifts(0) * 0.8), feet(ground - 7 - paddle - scrabble - shifts(3), shifts(3) * 0.8)];
        const pose = make(
          {
            elbow: -0.6, stretch: build.stretch, hipX: wall - 21 - 5 * lands, hipY: build.hip + sag, lean: 0.16 - 0.1 * lands, head: (slips ? 0.1 : -0.18) + 0.05 * breath,
            nearFootX: nearFoot.x, nearFootY: nearFoot.y, nearToe: -0.75, farFootX: farFoot.x, farFootY: farFoot.y, farToe: -0.6,
          },
          at(0, 0),
          at(0, 0),
        );
        return hold(pose, at(wall - 1, edge + 5 + tired + paddle), at(wall + 1, edge - tired - paddle));
      }
    }
  }

  private bodyOf(p: Pose): Body {
    const { spine, near, far, thigh, shin, upper, fore } = this.build;
    const hip = at(p.hipX, p.hipY);
    const up = at(Math.sin(p.lean), -Math.cos(p.lean));
    const shoulder = at(hip.x + up.x * spine, hip.y + up.y * spine);
    const leg = (dx: number, x: number, y: number): Limb => reach(at(hip.x + dx, hip.y), at(x, y), thigh, shin, 1);
    const arm = (dx: number, x: number, y: number): Limb => reach(at(shoulder.x + dx, shoulder.y + 3), at(x, y), upper * p.stretch, fore * p.stretch, p.elbow);
    return {
      hip, shoulder, tilt: p.lean * 0.4 + p.head, lean: p.lean, turn: p.turn,
      nearLeg: leg(1.5, p.nearFootX, p.nearFootY), farLeg: leg(-1.5, p.farFootX, p.farFootY),
      nearArm: arm(near, p.nearHandX, p.nearHandY), farArm: arm(far, p.farHandX, p.farHandY),
      nearToe: p.nearToe, farToe: p.farToe,
    };
  }
}

const at3 = (x: number, y: number, toe: number): Vec & { toe: number } => ({ x, y, toe });
const mixed = (a: number, b: number, share: number): number => a + (b - a) * share;

function between(a: Pose, b: Pose, share: number): Pose {
  const pose = { ...b };
  for (const key of Object.keys(b) as (keyof Pose)[]) pose[key] = mixed(a[key], b[key], share);
  return pose;
}
