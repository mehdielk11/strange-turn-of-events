import RAPIER from '@dimforge/rapier2d-deterministic-compat';
import { Btn, type Buttons } from './buttons';
import { cornersOf, pathLength, totalTurn, updateBends, type Bend, type Corner } from './chainPath';
import { pullHeroes, stopAtContacts } from './chainSolver';
import {
  invMass,
  liftSpeed,
  move,
  newHeroState,
  pullAlong,
  slowToStopWithin,
  takeStance,
  tugs,
  type Footing,
  type HeroState,
} from './hero';
import { fingerprint, type Vec } from './math';
import { contactsAt, feetTouch, isClear, propsOf, settleSpeed, type Box, type Contact, type Room } from './room';
import * as T from './tuning';

/** Hero 0 = Wren, hero 1 = Bodkin. */
export type HeroView = { pos: Vec; vel: Vec; grounded: boolean; bracing: boolean; heavy: boolean };
export type WorldView = {
  tick: number;
  heroes: [HeroView, HeroView];
  bends: Vec[];
  taut: boolean;
  /** Which of the rooms this is. */
  room: number;
  /** Steps in this room. */
  since: number;
  /** Both have reached the exit of the last room. It stays so until both hold Reset, which begins the first room. */
  finished: boolean;
  /** The tick at which that was; null if it is not so. */
  finishedAt: number | null;
};

// Collision groups: membership in the high 16 bits, what it collides with in the low 16.
// Heroes only meet the room, so they pass through each other.
const ROOM_GROUPS = 0x0001_0002;
const HERO_GROUPS = 0x0002_0001;

export async function initSim(): Promise<void> {
  await RAPIER.init();
}

/** Where both heroes are, and how the chain runs between them. */
type Place = { at: [Vec, Vec]; bends: Bend[] };

/** What a step begins with. Only `v`, the speeds, is changed in the course of it. */
type Moment = {
  buttons: [Buttons, Buttons];
  at: [Vec, Vec];
  grounded: [boolean, boolean];
  taut: boolean;
  /** How much too long the chain is; below 0 while it is slack. */
  over: number;
  /** How much it turns in all, in radians. */
  turn: number;
  /** Where the chain leads from each hero: to the nearest bend, or to the partner. */
  toward: [Vec, Vec];
  /** The unit vectors that point there. */
  along: [Vec, Vec];
  contacts: [Contact[], Contact[]];
  v: [Vec, Vec];
};

/**
 * Everything about the simulation that Rapier's snapshot lacks. Plain data, saved as JSON, which keeps every finite
 * number exactly except -0.
 */
type State = {
  tick: number;
  room: number;
  /** Steps in this room. */
  since: number;
  finishedAt: number | null;
  heroes: [HeroState, HeroState];
  bends: Bend[];
  /** For each corner of the room, whether the chain can bend round it. */
  active: boolean[];
  /** The last place where both heroes stood for a while. */
  safe: Place;
  /** Steps for which both have stood, counted no further than SAFE_TICKS. */
  safeTicks: number;
  /** Steps for which both have held Reset, counted until they let go. */
  resetTicks: number;
  /** Steps for which both have stood in the exit, counted no further than EXIT_TICKS. */
  exitTicks: number;
};

const minus = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y });
const size = (v: Vec): number => Math.sqrt(v.x * v.x + v.y * v.y);

/** Adding 0 turns -0, which JSON would lose, into 0. */
const clean = (v: Vec): Vec => ({ x: v.x + 0, y: v.y + 0 });

/** A hero who is put somewhere forgets all but which keys are held, so that those are not taken for new presses. */
const stillHeld = ({ jumpHeld, tugHeld }: HeroState): HeroState => ({ ...newHeroState(), jumpHeld, tugHeld });

/** Unit vector from a to b; zero when they are in one spot. */
function direction(a: Vec, b: Vec): Vec {
  const d = minus(b, a);
  const length = size(d);
  return length === 0 ? { x: 0, y: 0 } : { x: d.x / length, y: d.y / length };
}

/** No place in any room is this many metres away, and no speed is this many metres a second. */
const FAR = 1e6;

const isVec = (v: unknown): boolean => {
  const { x, y } = Object(v) as Partial<Vec>;
  // Also false for NaN and for what is missing.
  return Math.abs(x!) <= FAR && Math.abs(y!) <= FAR;
};

const areBends = (v: unknown, corners: number): boolean =>
  Array.isArray(v) &&
  v.length <= T.MAX_BENDS &&
  v.every((b: unknown) => {
    const { corner, side } = Object(b) as Partial<Bend>;
    return Number.isInteger(corner) && corner! >= 0 && corner! < corners && (side === 1 || side === -1);
  });

const arePair = (v: unknown, is: (one: unknown) => boolean): boolean => Array.isArray(v) && v.length === 2 && v.every(is);

function isHeroState(v: unknown): boolean {
  const hero = Object(v) as Record<string, unknown>;
  return Object.entries(newHeroState()).every(([key, usual]) => {
    const value = hero[key];
    if (Array.isArray(usual)) return Array.isArray(value) && value.every(isVec);
    return typeof usual === 'number' ? Number.isFinite(value) : typeof value === typeof usual;
  });
}

/**
 * Whether the simulation can go on from `v`, with that many corners in each room. A save may come from the partner, who
 * may send anything.
 */
function isState(v: unknown, cornersIn: number[]): v is State {
  const { tick, room, since, finishedAt, heroes, bends, active, safe, safeTicks, resetTicks, exitTicks } = Object(v) as Partial<State>;
  const { at, bends: safeBends } = Object(safe) as Partial<Place>;
  if (!Number.isInteger(room) || !(room! in cornersIn)) return false;
  const corners = cornersIn[room!];
  return (
    [tick, since, safeTicks, resetTicks, exitTicks].every(Number.isFinite) &&
    (finishedAt === null || Number.isFinite(finishedAt)) &&
    Array.isArray(active) &&
    active.length === corners &&
    active.every((is) => typeof is === 'boolean') &&
    arePair(heroes, isHeroState) &&
    areBends(bends, corners) &&
    arePair(at, isVec) &&
    areBends(safeBends, corners)
  );
}

/** Whether a restored body is there and somewhere. */
const isSound = (body: RAPIER.RigidBody | null): boolean => body !== null && isVec(body.translation()) && isVec(body.linvel());

/** The heroes are the first two bodies in the world of every room, so their handles are always the same. */
type Built = { physics: RAPIER.World; bodies: [number, number] };

/** The physics of a room as it begins. Everything is made in this order: boxes, Wren, Bodkin. */
function build(room: Room): Built {
  const physics = new RAPIER.World({ x: 0, y: 0 });
  physics.timestep = T.DT;
  for (const b of room.boxes) {
    physics.createCollider(RAPIER.ColliderDesc.cuboid(b.hw, b.hh).setTranslation(b.x, b.y).setCollisionGroups(ROOM_GROUPS));
  }
  const addHero = (spawn: Vec): number => {
    const body = physics.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setTranslation(spawn.x, spawn.y).lockRotations().setCanSleep(false),
    );
    physics.createCollider(
      RAPIER.ColliderDesc.capsule(T.HERO_HALF_HEIGHT, T.HERO_RADIUS)
        .setFriction(0)
        .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
        .setCollisionGroups(HERO_GROUPS),
      body,
    );
    return body.handle;
  };
  return { physics, bodies: [addHero(room.spawns[0]), addHero(room.spawns[1])] };
}

/** Gives back the memory of a world. One that broke in the middle of a step cannot be freed: that memory stays taken. */
function release(physics: RAPIER.World): void {
  try {
    physics.free();
  } catch {
    // As said.
  }
}

/** The rooms of a chapter, one after another: it holds the one that the heroes are in. */
export class SimWorld {
  private physics: RAPIER.World;
  private readonly bodies: [number, number];
  private readonly rooms: Room[];
  /** Of every room. */
  private readonly allCorners: Corner[][];
  private state: State;

  constructor(rooms: Room[], start = 0) {
    this.rooms = rooms;
    this.allCorners = rooms.map((room) => cornersOf(room.boxes, propsOf(room), room.turns));
    ({ physics: this.physics, bodies: this.bodies } = build(rooms[start]));
    this.state = this.newState(start);
  }

  /** Begins again from tick 0, in this room: just like a new world that starts there. */
  startAt(room: number): void {
    this.load(room);
    this.state = this.newState(room);
  }

  step(buttons: [Buttons, Buttons]): void {
    const { state } = this;
    state.tick++;
    state.since++;
    state.resetTicks = buttons[0] & buttons[1] & Btn.Reset ? Math.min(state.resetTicks + 1, T.RESET_TICKS + 1) : 0;
    if (state.finishedAt !== null && state.resetTicks === T.RESET_TICKS) return this.enter(0);

    const from = this.places();
    const grounded: [boolean, boolean] = [this.grounded(this.body(0)), this.grounded(this.body(1))];
    const back = this.placeToReturnTo(from, grounded);
    if (back) this.putAt(back);
    else this.setVelocities(buttons, from, grounded);
    this.physics.step();
    if (!back) state.bends = this.bend(state.bends, from, this.places());
    this.watchExit();
  }

  /** Layout: snapshot length (4 bytes), Rapier snapshot, our state. */
  save(): Uint8Array {
    const snapshot = this.physics.takeSnapshot();
    const state = new TextEncoder().encode(JSON.stringify(this.state));
    const data = new Uint8Array(4 + snapshot.length + state.length);
    new DataView(data.buffer).setUint32(0, snapshot.length);
    data.set(snapshot, 4);
    data.set(state, 4 + snapshot.length);
    return data;
  }

  /** Throws if `data` is not a save of such a world, and then changes nothing. */
  restore(data: Uint8Array): void {
    const end = 4 + new DataView(data.buffer, data.byteOffset, data.byteLength).getUint32(0);
    const state: unknown = JSON.parse(new TextDecoder().decode(data.subarray(end)));
    if (!isState(state, this.allCorners.map((corners) => corners.length))) throw new Error('not a saved state');
    // Null if it cannot be read, whatever its type says.
    const physics = RAPIER.World.restoreSnapshot(data.slice(4, end)) as RAPIER.World | null;
    if (!physics) throw new Error('not a saved world');
    if (!this.bodies.every((handle) => isSound(physics.getRigidBody(handle)))) {
      physics.free();
      throw new Error('a world without its heroes');
    }
    release(this.physics);
    this.physics = physics;
    this.state = state;
  }

  fingerprint(): number {
    return fingerprint(this.save());
  }

  view(): WorldView {
    const at = this.places();
    const { tick, room, since, finishedAt } = this.state;
    return {
      tick,
      heroes: [this.heroView(0), this.heroView(1)],
      bends: this.path(at).slice(1, -1),
      taut: this.isTaut(at),
      room,
      since,
      finished: finishedAt !== null,
      finishedAt,
    };
  }

  dispose(): void {
    release(this.physics);
  }

  private get room(): Room {
    return this.rooms[this.state.room];
  }

  private get corners(): Corner[] {
    return this.allCorners[this.state.room];
  }

  /** What `State` is when a room begins, at tick 0. */
  private newState(room: number): State {
    const { spawns, boxes } = this.rooms[room];
    return {
      tick: 0,
      room,
      since: 0,
      finishedAt: null,
      heroes: [newHeroState(), newHeroState()],
      bends: [],
      // Props do nothing yet. Once they do, the corners of those that begin solid have to begin active.
      active: this.allCorners[room].map(({ box }) => box < boxes.length),
      safe: { at: spawns, bends: [] },
      safeTicks: 0,
      resetTicks: 0,
      exitTicks: 0,
    };
  }

  private load(room: number): void {
    const { physics } = build(this.rooms[room]);
    release(this.physics);
    this.physics = physics;
  }

  /** Goes on in another room, or in the same one from its beginning. Keys that are held are not pressed anew by that. */
  private enter(room: number): void {
    const { tick, resetTicks, heroes } = this.state;
    this.load(room);
    this.state = { ...this.newState(room), tick, resetTicks, heroes: [stillHeld(heroes[0]), stillHeld(heroes[1])] };
  }

  /** Once both have stood in the exit for long enough, the next room begins, or the chapter is finished. */
  private watchExit(): void {
    const { state, room } = this;
    if (state.finishedAt !== null) return;
    const { exit } = room;
    const isIn = ({ x, y }: Vec): boolean => Math.abs(x - exit.x) <= exit.hw && Math.abs(y - exit.y) <= exit.hh;
    const both = this.places().every(isIn) && this.grounded(this.body(0)) && this.grounded(this.body(1));
    state.exitTicks = both ? state.exitTicks + 1 : 0;
    if (state.exitTicks < T.EXIT_TICKS) return;
    if (state.room + 1 < this.rooms.length) this.enter(state.room + 1);
    else state.finishedAt = state.tick;
  }

  private bend(bends: Bend[], from: [Vec, Vec], to: [Vec, Vec]): Bend[] {
    return updateBends(bends, this.corners, from, to, this.state.active);
  }

  private body(i: 0 | 1): RAPIER.RigidBody {
    return this.physics.getRigidBody(this.bodies[i]);
  }

  private heroView(i: 0 | 1): HeroView {
    const body = this.body(i);
    const { x, y } = body.translation();
    const v = body.linvel();
    const { bracing, heavy } = this.state.heroes[i];
    return { pos: { x, y }, vel: { x: v.x, y: v.y }, grounded: this.grounded(body), bracing, heavy };
  }

  private grounded(body: RAPIER.RigidBody): boolean {
    if (body.linvel().y > T.GROUNDED_MAX_VY) return false;
    const { x, y } = body.translation();
    return [-T.GROUND_RAY_SIDE, 0, T.GROUND_RAY_SIDE].some((dx) => {
      const ray = new RAPIER.Ray({ x: x + dx, y }, { x: 0, y: -1 });
      return this.physics.castRay(ray, T.GROUND_RAY_LENGTH, true, undefined, HERO_GROUPS) !== null;
    });
  }

  private places(): [Vec, Vec] {
    const [a, b] = [this.body(0).translation(), this.body(1).translation()];
    return [{ x: a.x, y: a.y }, { x: b.x, y: b.y }];
  }

  /** The points the chain runs through, from Wren to Bodkin. The corners are copies. */
  private path(at: [Vec, Vec], bends = this.state.bends): Vec[] {
    return [at[0], ...bends.map((b) => clean(this.corners[b.corner])), at[1]];
  }

  private isTaut(at: [Vec, Vec]): boolean {
    return pathLength(this.path(at)) >= T.CHAIN_LENGTH - T.TAUT_SLACK;
  }

  /** Where the heroes must be put this step, if they fell or both asked for a reset. Also keeps the safe place. */
  private placeToReturnTo(at: [Vec, Vec], grounded: [boolean, boolean]): Place | null {
    const { state, room } = this;
    if (state.resetTicks === T.RESET_TICKS) {
      state.safe = { at: room.spawns, bends: [] };
      return state.safe;
    }
    if (at.some((p) => p.y < room.fallY)) return state.safe;

    state.safeTicks = grounded[0] && grounded[1] ? Math.min(state.safeTicks + 1, T.SAFE_TICKS) : 0;
    if (state.safeTicks === T.SAFE_TICKS) {
      state.safe = { at: [clean(at[0]), clean(at[1])], bends: state.bends };
    }
    return null;
  }

  private putAt(place: Place): void {
    const { state } = this;
    for (const i of [0, 1] as const) {
      state.heroes[i] = stillHeld(state.heroes[i]);
      this.body(i).setTranslation(place.at[i], true);
      this.body(i).setLinvel({ x: 0, y: 0 }, true);
    }
    state.bends = place.bends;
    state.safeTicks = 0;
  }

  /** Turns the buttons, gravity and the chain into velocities, before the physics step. */
  private setVelocities(buttons: [Buttons, Buttons], at: [Vec, Vec], grounded: [boolean, boolean]): void {
    const { heroes } = this.state;
    const now = this.look(buttons, at, grounded);
    const { v, contacts, toward, taut } = now;

    // Both stances come first: a tug or a climb depends on whether the partner braces.
    for (const i of [0, 1] as const) takeStance(heroes[i], buttons[i], i === 1, grounded[i], feetTouch(contacts[i]));

    const footings = ([0, 1] as const).map((i) => {
      const footing = move(heroes[i], buttons[i], v[i], grounded[i], taut, toward[i].x - at[i].x);
      v[i].y -= T.GRAVITY * T.DT;
      return footing;
    });

    for (const i of [0, 1] as const) {
      this.tug(i, now, footings);
      this.climb(i, now);
      if (heroes[i].lift.length > 0) v[i] = liftSpeed(heroes[i], at[i]);
    }

    this.pull(now, footings);
    for (const i of [0, 1] as const) this.body(i).setLinvel(v[i], true);
  }

  private look(buttons: [Buttons, Buttons], at: [Vec, Vec], grounded: [boolean, boolean]): Moment {
    const { boxes } = this.room;
    const path = this.path(at);
    const toward: [Vec, Vec] = [path[1], path[path.length - 2]];
    const speed = (i: 0 | 1): Vec => {
      const { x, y } = this.body(i).linvel();
      return { x, y };
    };
    return {
      buttons,
      at,
      grounded,
      taut: this.isTaut(at),
      over: pathLength(path) - T.CHAIN_LENGTH,
      turn: totalTurn(path),
      toward,
      along: [direction(at[0], toward[0]), direction(at[1], toward[1])],
      contacts: [contactsAt(boxes, at[0]), contactsAt(boxes, at[1])],
      v: [speed(0), speed(1)],
    };
  }

  /** Hero `i` yanks the partner, if that is what the buttons say. A partner who slides has no footing. */
  private tug(i: 0 | 1, { buttons, at, grounded, toward, along, v }: Moment, footings: (Footing | null)[]): void {
    const { heroes } = this.state;
    const partner = i === 0 ? 1 : 0;
    if (!tugs(heroes[i], buttons[i], grounded[i]) || invMass(heroes[partner]) === 0) return;
    pullAlong(v[partner], along[partner], T.TUG_SPEED);
    heroes[partner].slide = T.TUG_SLIDE_TICKS;
    if (grounded[partner]) slowToStopWithin(v[partner], toward[partner].x - at[partner].x);
    footings[partner] = null;
  }

  /** Hero `i` climbs the chain, if that is what the buttons say, and is lifted onto the ledge at its end. */
  private climb(i: 0 | 1, { buttons, at, grounded, taut, turn, toward, along, v }: Moment): void {
    const { heroes } = this.state;
    const hero = heroes[i];
    hero.climbing =
      (buttons[i] & Btn.Tug) !== 0 &&
      !grounded[i] &&
      heroes[i === 0 ? 1 : 0].bracing &&
      along[i].y > 0 &&
      turn <= T.CLIMB_MAX_TURN &&
      (taut || hero.climbing);
    if (!hero.climbing) return;
    pullAlong(v[i], along[i], T.CLIMB_SPEED);
    if (hero.lift.length === 0) hero.lift = this.liftOnto(i, at, toward[i]);
  }

  /** What the chain, the feet and the boxes make of the speeds that the heroes want. */
  private pull({ at, toward, along, over, turn, contacts, v }: Moment, footings: (Footing | null)[]): void {
    const { heroes } = this.state;
    const hangers = ([0, 1] as const).map((i) => {
      const mass = invMass(heroes[i]);
      // Nothing changes how this hero moves, so the chain must see the true speed.
      if (heroes[i].bracing) v[i] = { x: 0, y: 0 };
      else if (heroes[i].settling) v[i] = { x: 0, y: settleSpeed(v[i].y, contacts[i]) };
      else if (mass === 0) stopAtContacts(v[i], contacts[i]);
      // While the feet are not fully used they hold against the chain as if pulling away from it.
      const footing = footings[i];
      if (footing) v[i].x += along[i].x > 0 ? -footing.spare : along[i].x < 0 ? footing.spare : 0;
      return { at: at[i], toward: toward[i], vel: v[i], invMass: mass, contacts: contacts[i] };
    });
    pullHeroes(hangers[0], hangers[1], over, turn);

    for (const i of [0, 1] as const) {
      const footing = footings[i];
      if (footing && (footing.speed - v[i].x) * along[i].x > 0) v[i].x = footing.speed;
      stopAtContacts(v[i], contacts[i]);
    }
  }

  /** The way onto the ledge whose edge hero `i` has climbed up to, or nothing if there is none or something is in the way. */
  private liftOnto(i: 0 | 1, at: [Vec, Vec], toward: Vec): Vec[] {
    for (const b of this.room.boxes) {
      for (const side of [-1, 1] as const) {
        const edge = b.x + side * b.hw;
        if (!this.leadsOver(b, side, toward)) continue;
        const ends = [b.y + b.hh, b.y - b.hh].map((y) => size(minus(at[i], { x: edge, y })));
        if (Math.min(ends[0], ends[1]) > T.LEDGE_REACH) continue;

        const outside = edge + side * (T.HERO_RADIUS + T.LEDGE_CLEARANCE);
        const top = b.y + b.hh + T.HERO_HALF_HEIGHT + T.HERO_RADIUS + T.LEDGE_CLEARANCE;
        const lift = [
          { x: outside, y: at[i].y },
          { x: outside, y: top },
          { x: edge - side * T.LEDGE_INSET, y: top },
        ].map(clean);
        if (this.canLift(i, at, lift)) return lift;
      }
    }
    return [];
  }

  /** Whether the chain from a hero to `toward` runs over that side of `b`, or straight to a partner standing on it. */
  private leadsOver(b: Box, side: -1 | 1, toward: Vec): boolean {
    if (this.state.bends.length > 0) {
      const x = b.x + side * (b.hw + T.CHAIN_CLEARANCE);
      const y = b.hh + T.CHAIN_CLEARANCE;
      return Math.abs(toward.x - x) < 1e-6 && Math.abs(Math.abs(toward.y - b.y) - y) < 1e-6;
    }
    const height = toward.y - T.HERO_HALF_HEIGHT - T.HERO_RADIUS - (b.y + b.hh);
    return Math.abs(height) < T.LEDGE_STAND && Math.abs(toward.x - b.x) <= b.hw + T.HERO_RADIUS;
  }

  /** Whether hero `i` can follow `lift` without meeting a box, on the chain there is. */
  private canLift(i: 0 | 1, at: [Vec, Vec], lift: Vec[]): boolean {
    let bends = this.state.bends;
    let from = at;
    for (const place of lift) {
      const to: [Vec, Vec] = i === 0 ? [place, at[1]] : [at[0], place];
      if (!isClear(this.room.boxes, from[i], place)) return false;
      bends = this.bend(bends, from, to);
      if (pathLength(this.path(to, bends)) > T.CHAIN_LENGTH) return false;
      from = to;
    }
    return true;
  }
}
