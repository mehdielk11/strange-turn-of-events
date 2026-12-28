import RAPIER from '@dimforge/rapier2d-deterministic-compat';
import { Btn, type Buttons } from './buttons';
import { bendsAtFirst, cornersOf, pathLength, releaseBends, totalTurn, updateBends, type Bend, type Corner } from './chainPath';
import { pullHeroes, stopAtContacts } from './chainSolver';
import {
  calmSwing,
  canFling,
  climbOn,
  climbSpeed,
  edgeInHands,
  fling,
  hangOn,
  holds,
  invMass,
  isAnchor,
  liftSpeed,
  move,
  newHeroState,
  pullAlong,
  pushes,
  slowToStopWithin,
  stepOnto,
  takeStance,
  tugs,
  useHands,
  useSkill,
  type Footing,
  type HeroState,
} from './hero';
import { fingerprint, type Vec } from './math';
import { BROKEN, crackFurther, gustOf, isLit, newBell, solidAtFirst, solidBoxes, swingBell, windAt, type BellState } from './props';
import {
  contactsAt,
  crosses,
  distanceTo,
  feetTouch,
  isBelow,
  isClear,
  isInside,
  propsOf,
  settleSpeed,
  turned,
  wallBeside,
  type Box,
  type Contact,
  type Room,
  type Wall,
} from './room';
import * as T from './tuning';

/**
 * The three ways to play. In a tall room `lanterns` lets the two light a few places themselves, to come back to; `cursed` has
 * none; with a `helping` hand there are always more, and hands hold on for twice as long.
 */
export const WAYS = ['lanterns', 'cursed', 'helping'] as const;
export type Way = (typeof WAYS)[number];
/** Lanterns to begin a tall room with. Nobody lights as many as the last. */
const LANTERNS: Record<Way, number> = { lanterns: 2, cursed: 0, helping: 9999 };

/** Hero 0 = Wren, hero 1 = Bodkin. */
export type HeroView = {
  pos: Vec;
  vel: Vec;
  grounded: boolean;
  bracing: boolean;
  heavy: boolean;
  /** Has hold of a wall. With no grip left, that is a slide down along it. */
  grabbing: boolean;
  /** How long this hero can still hold on: from 1 to 0. */
  grip: number;
  /** Wren's lantern is up. */
  glowing: boolean;
  /** Steps since the last jump or hop off a wall: 0 in the step that it was, and no more than JUMP_SEEN_TICKS. */
  sinceJump: number;
  /** Steps until the next tug on the ground: TUG_WAIT_TICKS in the step that one was. */
  tugWait: number;
  /**
   * Climbing, hand over hand: how far this hero is in a pull with one hand, from 0 to 1, or with the other, from 1 to 2.
   * null if not.
   */
  climb: number | null;
  /** The edge of the ledge onto which this hero is climbing, with the hands on it. */
  edge: Vec | null;
};
export type WorldView = {
  tick: number;
  heroes: [HeroView, HeroView];
  bends: Vec[];
  taut: boolean;
  /** Whether the chain is there: in some rooms it only snaps on. */
  chained: boolean;
  /** Which of the rooms this is. */
  room: number;
  /** Steps in this room. */
  since: number;
  /** In this step both were put back to the start of the room, as both held Reset. */
  restarted: boolean;
  /** Both have reached the exit of the last room. It stays so until both hold Reset, which begins the first room. */
  finished: boolean;
  /** The tick at which that was; null if it is not so. */
  finishedAt: number | null;
  /** How often both were brought back in this room, by a fall or a reset. */
  fails: number;
  /** The tick of the last time; null if there was none. */
  failedAt: number | null;
  /** For each ghost platform, whether it is solid. */
  ghosts: boolean[];
  /** For each cracked floor, how far it has cracked under Heavy, from 0 to 1, or `BROKEN`. */
  cracked: number[];
  /**
   * `angle` of the clapper in radians, above 0 on the right; `rung` counts good swings, up to those that the room asks for.
   * `way` is where it is going, -1 or 1, or 0 when it hangs still: a push that way, and a new one each time `way` changes,
   * is a push in time. `push` is the way in which both are pushing it together right now, or 0.
   */
  bell: { angle: number; rung: number; way: -1 | 0 | 1; push: -1 | 0 | 1 } | null;
  /** Steps for which the tower has been shaking, up to `SHAKE_TICKS`, when it falls; 0 if it does not. */
  shaking: number;
  way: Way;
  /**
   * In a tall room: how many lanterns the two can still light, how far along the next one is, from 0 to 1, and where the last one
   * stands; null if there is none yet. Both holding Reset leads back to that.
   */
  lantern: { left: number; lighting: number; at: Vec | null } | null;
  /** For each hidden bell of the room, whether somebody has touched it. */
  chimes: boolean[];
  /** For each wind of the room, how hard it blows now, in m/s² to the right. */
  winds: number[];
  /** Steps since the tower fell on its side: 0 in the step in which it did, `LONG_AGO` or nearly if it did not. */
  turned: number;
};

// Collision groups: membership in the high 16 bits, what it collides with in the low 16.
// Heroes only meet the room, so they pass through each other.
const ROOM_GROUPS = 0x0001_0002;
const HERO_GROUPS = 0x0002_0001;
/** For what is not solid: nothing meets it, no ray finds it. */
const NO_GROUPS = 0;

export async function initSim(): Promise<void> {
  await RAPIER.init();
}

/** Where both heroes are, whether the chain is there and how it runs between them, and which props are solid then. */
type Place = { at: [Vec, Vec]; chained: boolean; bends: Bend[]; solid: boolean[] };

/** What a step begins with. Only `v`, the speeds, is changed in the course of it. */
type Moment = {
  buttons: [Buttons, Buttons];
  at: [Vec, Vec];
  grounded: [boolean, boolean];
  taut: boolean;
  /** How much too long the chain is; below 0 while it is slack, and endlessly so if there is none. */
  over: number;
  /** How much it turns in all, in radians. */
  turn: number;
  /** Where the chain leads from each hero: to the nearest bend, or to the partner. */
  toward: [Vec, Vec];
  /** The unit vectors that point there. */
  along: [Vec, Vec];
  contacts: [Contact[], Contact[]];
  /** What each could hold on to. */
  walls: [Wall | null, Wall | null];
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
  /** Falls and resets in this room, and the tick of the last. */
  fails: number;
  failedAt: number | null;
  heroes: [HeroState, HeroState];
  /** Whether the chain is there. */
  chained: boolean;
  bends: Bend[];
  /** For each corner of the room, whether the chain can bend round it. */
  active: boolean[];
  /** For each of the room's `propsOf`, whether it is solid. */
  solid: boolean[];
  /** For each cracked floor, the steps for which Heavy has stood on it. At CRACK_TICKS it is broken. */
  cracks: number[];
  bell: BellState | null;
  way: Way;
  /** Lanterns that are left, steps for which the two have been at the next one, and the place of the last. */
  lanterns: { left: number; ticks: number; lit: Place | null };
  /** For each hidden bell, whether it was found. */
  chimes: boolean[];
  /** Steps for which the tower has been shaking. */
  shaking: number;
  /** Steps since it fell on its side, counted no further than LONG_AGO. */
  turned: number;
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

const signOf = (n: number): -1 | 0 | 1 => (n > 0 ? 1 : n < 0 ? -1 : 0);

/** Where to look for a free place: all around, straight down and up first, as (x, y) of about the same length. */
const AROUND: Vec[] = [
  { x: 0, y: 1 },
  { x: 0, y: -1 },
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0.7, y: 0.7 },
  { x: -0.7, y: 0.7 },
  { x: 0.7, y: -0.7 },
  { x: -0.7, y: -0.7 },
];

/** The nearest place to `at` in which a hero is clear of all boxes; null if there is none near. */
function freePlace(boxes: Box[], at: Vec): Vec | null {
  for (let far = 0; far * T.FREE_STEP <= T.FREE_REACH; far++) {
    for (const { x, y } of far === 0 ? [AROUND[0]] : AROUND) {
      const place = { x: at.x + x * far * T.FREE_STEP, y: at.y + y * far * T.FREE_STEP };
      if (isClear(boxes, place, place) && !boxes.some((b) => crosses(at, place, b))) return place;
    }
  }
  return null;
}

/** Adding 0 turns -0, which JSON would lose, into 0. */
const clean = (v: Vec): Vec => ({ x: v.x + 0, y: v.y + 0 });

/** A hero who is put somewhere forgets all but which keys are held, so that those are not taken for new presses. */
const stillHeld = ({ jumpHeld, tugHeld }: HeroState): HeroState => ({ ...newHeroState(), jumpHeld, tugHeld });

/** Where and how a room begins, and begins again. */
const startOf = (room: Room, corners: Corner[]): Place => ({
  at: room.spawns,
  chained: !room.chainFrom,
  bends: bendsAtFirst(room, corners),
  solid: solidAtFirst(room),
});

/** Whether a straight piece of chain from `a` to `b` would run through a box or too close to its corners. */
const runsInto = (a: Vec, b: Vec, box: Box): boolean => {
  const margin = T.CHAIN_CLEARANCE + T.GHOST_MARGIN;
  return crosses(a, b, { ...box, hw: box.hw + margin, hh: box.hh + margin });
};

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

const areFlags = (v: unknown, length: number): boolean =>
  Array.isArray(v) && v.length === length && v.every((is) => typeof is === 'boolean');

const areNumbers = (v: unknown, length: number): boolean => Array.isArray(v) && v.length === length && v.every(Number.isFinite);

const arePair = (v: unknown, is: (one: unknown) => boolean): boolean => Array.isArray(v) && v.length === 2 && v.every(is);

function isHeroState(v: unknown): boolean {
  const hero = Object(v) as Record<string, unknown>;
  return Object.entries(newHeroState()).every(([key, usual]) => {
    const value = hero[key];
    if (Array.isArray(usual)) return Array.isArray(value) && value.every(isVec);
    return typeof usual === 'number' ? Number.isFinite(value) : typeof value === typeof usual;
  });
}

/** Whether `v` can be the state of the bell in a room that has one or not. */
const isBell = (v: unknown, has: boolean): boolean =>
  has ? v !== null && Object.keys(newBell()).every((key) => Number.isFinite((Object(v) as Record<string, unknown>)[key])) : v === null;

/**
 * Whether the simulation can go on from `v`, with these rooms and their corners. A save may come from the
 * partner, who may send anything.
 */
function isState(v: unknown, rooms: Room[], cornersIn: Corner[][]): v is State {
  const { way, lanterns, chimes, tick, room: n, since, finishedAt, fails, failedAt, heroes, chained, bends, active, solid, cracks, bell, shaking, turned, safe, safeTicks, resetTicks, exitTicks } =
    Object(v) as Partial<State>;
  if (!Number.isInteger(n) || !(n! in rooms)) return false;
  const room = rooms[n!];
  const corners = cornersIn[n!].length;
  const props = propsOf(room).length;
  const isPlace = (v: unknown): boolean => {
    const { at, chained, bends, solid } = Object(v) as Partial<Place>;
    return arePair(at, isVec) && typeof chained === 'boolean' && areBends(bends, corners) && areFlags(solid, props);
  };
  const { left, ticks, lit } = Object(lanterns) as Partial<State['lanterns']>;
  return (
    WAYS.includes(way!) &&
    areNumbers([left, ticks], 2) &&
    (lit === null || isPlace(lit)) &&
    areFlags(chimes, room.chimes?.length ?? 0) &&
    [tick, since, fails, shaking, turned, safeTicks, resetTicks, exitTicks].every(Number.isFinite) &&
    [finishedAt, failedAt].every((at) => at === null || Number.isFinite(at)) &&
    areFlags(active, corners) &&
    areFlags(solid, props) &&
    cornersIn[n!].every(({ box }, c) => active![c] === (box < room.boxes.length || solid![box - room.boxes.length])) &&
    areNumbers(cracks, room.cracked.length) &&
    isBell(bell, room.bell !== undefined) &&
    arePair(heroes, isHeroState) &&
    typeof chained === 'boolean' &&
    areBends(bends, corners) &&
    isPlace(safe)
  );
}

/** Whether a restored body is there and somewhere. */
const isSound = (body: RAPIER.RigidBody | null): boolean => body !== null && isVec(body.translation()) && isVec(body.linvel());

/** The heroes are the first two bodies in the world of every room, so their handles are always the same. */
type Built = { physics: RAPIER.World; bodies: [number, number] };

/** The physics of a room as it begins. Everything is made in this order: boxes, props, Wren, Bodkin. */
function build(room: Room): Built {
  const physics = new RAPIER.World({ x: 0, y: 0 });
  physics.timestep = T.DT;
  const addBox = (b: Box, groups: number): void =>
    void physics.createCollider(RAPIER.ColliderDesc.cuboid(b.hw, b.hh).setTranslation(b.x, b.y).setCollisionGroups(groups));
  const isSolid = solidAtFirst(room);
  for (const b of room.boxes) addBox(b, ROOM_GROUPS);
  propsOf(room).forEach((b, p) => addBox(b, isSolid[p] ? ROOM_GROUPS : NO_GROUPS));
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

/** Whether these are the physics of this room: as many colliders, and every box and prop where `build` puts it. */
function fits(physics: RAPIER.World, room: Room): boolean {
  const boxes = [...room.boxes, ...propsOf(room)];
  const colliders = physics.colliders.getAll();
  if (colliders.length !== boxes.length + 2) return false;
  // As exact as Rapier keeps them. A clapper swings.
  const clapper = room.bell ? boxes.length - 1 : -1;
  const isAt = (a: number, b: number): boolean => Math.abs(a - b) < 1e-3;
  return boxes.every(({ x, y }, i) => {
    if (i === clapper) return true;
    const at = colliders[i].translation();
    return isAt(at.x, x) && isAt(at.y, y);
  });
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

  constructor(rooms: Room[], start = 0, way: Way = 'lanterns') {
    this.rooms = rooms;
    this.allCorners = rooms.map((room) => cornersOf(room.boxes, propsOf(room), room.turns));
    ({ physics: this.physics, bodies: this.bodies } = build(rooms[start]));
    this.state = this.newState(start, way);
  }

  /** Begins again from tick 0, in this room: just like a new world that starts there. The way to play stays as it is unless it is given. */
  startAt(room: number, way = this.state.way): void {
    this.load(room);
    this.state = this.newState(room, way);
  }

  step(buttons: [Buttons, Buttons]): void {
    const { state } = this;
    state.tick++;
    state.since++;
    state.turned = Math.min(state.turned + 1, T.LONG_AGO);
    state.resetTicks = buttons[0] & buttons[1] & Btn.Reset ? Math.min(state.resetTicks + 1, T.RESET_TICKS + 1) : 0;
    if (state.finishedAt !== null && state.resetTicks === T.RESET_TICKS) return this.enter(0);

    const from = this.places();
    for (const i of [0, 1] as const) useSkill(state.heroes[i], buttons[i], i === 1);
    state.cracks = this.room.cracked.map((floor, f) => crackFurther(floor, state.cracks[f], from[1], state.heroes[1].heavy, this.room.tall));
    // Before the ground is looked for, so that nobody stands or jumps on what is gone.
    this.switchProps(from);
    const grounded: [boolean, boolean] = [this.grounded(this.body(0)), this.grounded(this.body(1))];
    const back = this.placeToReturnTo(from, grounded);
    if (back) {
      this.putAt(back);
      state.fails++;
      state.failedAt = state.tick;
    } else {
      if (this.room.tall) this.light(from, grounded);
      this.setVelocities(buttons, from, grounded);
    }
    this.physics.step();
    if (!state.chained) this.snapOn(this.places());
    else if (!back) state.bends = this.bend(state.bends, from, this.places());
    this.findChimes();
    if (state.bell) swingBell(state.bell, this.pushOnBell(buttons), this.room.bell!.swings);
    if (this.room.topples) this.watchBell();
    else this.watchExit();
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
    if (!isState(state, this.rooms, this.allCorners)) throw new Error('not a saved state');
    // Null if it cannot be read, whatever its type says.
    const physics = RAPIER.World.restoreSnapshot(data.slice(4, end)) as RAPIER.World | null;
    if (!physics) throw new Error('not a saved world');
    if (!this.bodies.every((handle) => isSound(physics.getRigidBody(handle)))) {
      physics.free();
      throw new Error('a world without its heroes');
    }
    if (!fits(physics, this.rooms[state.room])) {
      physics.free();
      throw new Error('a world of another room');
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
    const { tick, room, since, finishedAt, fails, failedAt, solid, cracks, bell, shaking, turned, resetTicks, way, lanterns, chimes } = this.state;
    const { ghosts, tall, winds = [] } = this.room;
    return {
      tick,
      heroes: [this.heroView(0), this.heroView(1)],
      bends: this.path(at).slice(1, -1),
      taut: this.isTaut(at),
      chained: this.state.chained,
      room,
      since,
      restarted: resetTicks === T.RESET_TICKS,
      finished: finishedAt !== null,
      finishedAt,
      fails,
      failedAt,
      ghosts: ghosts.map((_, g) => solid[g]),
      cracked: cracks.map((steps, f) => (solid[ghosts.length + f] ? steps / T.CRACK_TICKS : BROKEN)),
      bell: bell && { angle: bell.angle, rung: bell.rung, way: signOf(bell.speed || -bell.angle), push: signOf(bell.push) },
      way,
      lantern: tall ? { left: lanterns.left, lighting: Math.min(1, lanterns.ticks / T.LIGHT_TICKS), at: lanterns.lit && { ...lanterns.lit.at[0] } } : null,
      chimes,
      winds: winds.map((wind) => gustOf(wind, since)),
      shaking,
      turned,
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
  private newState(room: number, way: Way): State {
    const { boxes, cracked, bell, chimes = [], tall } = this.rooms[room];
    const safe = startOf(this.rooms[room], this.allCorners[room]);
    const { solid, chained, bends } = safe;
    return {
      tick: 0,
      room,
      since: 0,
      finishedAt: null,
      fails: 0,
      failedAt: null,
      heroes: [newHeroState(), newHeroState()],
      chained,
      bends,
      active: this.allCorners[room].map(({ box }) => box < boxes.length || solid[box - boxes.length]),
      solid,
      cracks: cracked.map(() => 0),
      bell: bell ? newBell() : null,
      way,
      lanterns: { left: tall ? LANTERNS[way] : 0, ticks: 0, lit: null },
      chimes: chimes.map(() => false),
      shaking: 0,
      turned: T.LONG_AGO,
      safe,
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
    const { tick, resetTicks, heroes, way } = this.state;
    this.load(room);
    this.state = { ...this.newState(room, way), tick, resetTicks, heroes: [stillHeld(heroes[0]), stillHeld(heroes[1])] };
  }

  /** Steps for which a hero can hold on with fresh hands. */
  private get mostGrip(): number {
    return this.state.way === 'helping' ? 2 * T.GRIP_TICKS : T.GRIP_TICKS;
  }

  /**
   * Side by side on firm stone, Wren glowing and Bodkin heavy: her flame, and he drives the post in. Then a lantern stands there,
   * and both come back to it when they hold Reset. Each needs a new press.
   */
  private light(at: [Vec, Vec], grounded: [boolean, boolean]): void {
    const { state, room, corners } = this;
    const { lanterns, heroes, chained, bends, solid } = state;
    const isStone = ({ box }: Corner): boolean => box < room.boxes.length;
    const isOn =
      lanterns.left > 0 &&
      heroes[0].glowing &&
      heroes[1].heavy &&
      size(minus(at[0], at[1])) <= T.LIGHT_NEAR &&
      ([0, 1] as const).every((i) => grounded[i] && this.hasFloor(this.body(i), 0) && feetTouch(contactsAt(room.boxes, at[i]))) &&
      bends.every((b) => isStone(corners[b.corner]));
    lanterns.ticks = isOn ? Math.min(lanterns.ticks + 1, T.LIGHT_TICKS + 1) : 0;
    if (lanterns.ticks !== T.LIGHT_TICKS) return;
    lanterns.left--;
    lanterns.lit = { at: [clean(at[0]), clean(at[1])], chained, bends, solid };
  }

  private findChimes(): void {
    const { state, room } = this;
    if (!room.chimes || !state.chimes.includes(false)) return;
    const at = this.places();
    state.chimes = room.chimes.map((c, n) => state.chimes[n] || at.some((p) => size(minus(p, c)) <= T.CHIME_REACH));
  }

  /** Once both have stood in the exit for long enough, the next room begins, or the chapter is finished. */
  private watchExit(): void {
    const { state, room } = this;
    if (state.finishedAt !== null) return;
    const { exit } = room;
    const isIn = ({ x, y }: Vec): boolean => Math.abs(x - exit.x) <= exit.hw && Math.abs(y - exit.y) <= exit.hh;
    const both = state.chained && this.places().every(isIn) && this.grounded(this.body(0)) && this.grounded(this.body(1));
    state.exitTicks = both ? state.exitTicks + 1 : 0;
    if (state.exitTicks < T.EXIT_TICKS) return;
    if (state.room + 1 < this.rooms.length) this.enter(state.room + 1);
    else state.finishedAt = state.tick;
  }

  /** Once the bell has rung in full the tower shakes, and then it falls on its side. */
  private watchBell(): void {
    const { state, room } = this;
    if (state.finishedAt !== null) return;
    state.shaking = state.bell!.rung >= room.bell!.swings ? state.shaking + 1 : 0;
    if (state.shaking < T.SHAKE_TICKS) return;
    if (state.room + 1 < this.rooms.length) this.topple();
    else state.finishedAt = state.tick;
  }

  /**
   * The next room is this one after a quarter turn. The heroes, their speeds and the chain turn with it in this very step,
   * and all go on from there: nobody is put anywhere, except for the little that it takes to be clear of the walls, as
   * heroes stay upright. The bell tears loose, so the chain falls off it first.
   */
  private topple(): void {
    const at = this.places();
    const v = ([0, 1] as const).map((i) => turned(this.body(i).linvel()));
    this.makeSolid(propsOf(this.room).length - 1, false);
    const hung = releaseBends(this.state.bends, this.corners, at, this.state.active);

    this.enter(this.state.room + 1);
    const { state } = this;
    state.turned = 0;
    const there: [Vec, Vec] = [turned(at[0]), turned(at[1])];
    const boxes = this.boxes();
    const free = there.map((p) => freePlace(boxes, p));
    // Between two walls where nobody fits any more: then both begin where they would after a reset.
    if (!free[0] || !free[1]) return;
    const to: [Vec, Vec] = [clean(free[0]), clean(free[1])];
    state.bends = this.bend(hung, there, to);
    for (const i of [0, 1] as const) {
      this.body(i).setTranslation(to[i], true);
      this.body(i).setLinvel(v[i], true);
    }
  }

  private bend(bends: Bend[], from: [Vec, Vec], to: [Vec, Vec]): Bend[] {
    return updateBends(bends, this.corners, from, to, this.state.active);
  }

  /** Once nothing keeps them apart in the place where the chain is waiting, it is there, and draws them together. */
  private snapOn(at: [Vec, Vec]): void {
    const { state, room } = this;
    const { chainFrom } = room;
    if (!chainFrom || !at.every((p) => distanceTo(chainFrom, p) === 0)) return;
    if (size(minus(at[0], at[1])) > T.CHAIN_LENGTH || this.boxes().some((b) => runsInto(at[0], at[1], b))) return;
    state.chained = true;
    for (const i of [0, 1] as const) {
      const body = this.body(i);
      const partner = at[i === 0 ? 1 : 0];
      const { x, y } = body.linvel();
      const v = { x, y };
      pullAlong(v, direction(at[i], partner), T.TUG_SPEED);
      if (this.grounded(body)) slowToStopWithin(v, partner.x - at[i].x);
      state.heroes[i].slide = T.TUG_SLIDE_TICKS;
      body.setLinvel(v, true);
    }
  }

  /** The boxes that are solid at the moment. */
  private boxes(): Box[] {
    return solidBoxes(this.room, this.state.solid);
  }

  /**
   * Makes props solid or soft: ghost platforms by Wren's light, cracked floors unless they are broken. Nothing turns solid
   * as long as a hero or the chain is in it. What the chain was bent round and is gone lets go of it.
   */
  private switchProps(at: [Vec, Vec]): void {
    const { state, room } = this;
    const { ghosts, cracked } = room;
    const { heroes, solid, cracks } = state;
    const props = propsOf(room);
    let isGone = false;
    for (let p = 0; p < ghosts.length + cracked.length; p++) {
      const wanted = p < ghosts.length ? heroes[0].glowing && isLit(props[p], at[0]) : cracks[p - ghosts.length] < T.CRACK_TICKS;
      if (wanted === solid[p] || (wanted && !this.hasRoom(props[p], at))) continue;
      this.makeSolid(p, wanted);
      isGone ||= !wanted;
    }
    if (isGone) state.bends = releaseBends(state.bends, this.corners, at, state.active);
  }

  /** Whether neither a hero nor the chain is where `prop` would be. The chain must be clear of its corners as well. */
  private hasRoom(prop: Box, at: [Vec, Vec]): boolean {
    if (at.some((p) => isInside(prop, p))) return false;
    if (!this.state.chained) return true;
    const path = this.path(at);
    return !path.some((p, i) => i > 0 && runsInto(path[i - 1], p, prop));
  }

  /** For the heroes, the chain and whoever looks. Bends on the corners of what goes are for the caller to release. */
  private makeSolid(p: number, solid: boolean): void {
    const { state, room, corners } = this;
    const box = room.boxes.length + p;
    // They are in the order in which they were made, also after a restore.
    this.physics.colliders.getAll()[box].setCollisionGroups(solid ? ROOM_GROUPS : NO_GROUPS);
    state.solid = state.solid.with(p, solid);
    state.active = state.active.map((is, c) => (corners[c].box === box ? solid : is));
  }

  private body(i: 0 | 1): RAPIER.RigidBody {
    return this.physics.getRigidBody(this.bodies[i]);
  }

  private heroView(i: 0 | 1): HeroView {
    const body = this.body(i);
    const { x, y } = body.translation();
    const v = body.linvel();
    const hero = this.state.heroes[i];
    const { bracing, heavy, grabbing, grip, glowing, sinceJump, tugWait, climbTicks } = hero;
    return {
      pos: { x, y },
      vel: { x: v.x, y: v.y },
      grounded: this.grounded(body),
      bracing,
      heavy,
      grabbing,
      grip: Math.min(1, grip / this.mostGrip),
      glowing,
      sinceJump,
      tugWait,
      climb: climbTicks > 0 ? (climbTicks - 1) / T.PULL_TICKS : null,
      edge: edgeInHands(hero, { x, y }),
    };
  }

  private grounded(body: RAPIER.RigidBody): boolean {
    if (body.linvel().y > T.GROUNDED_MAX_VY) return false;
    return [-T.GROUND_RAY_SIDE, 0, T.GROUND_RAY_SIDE].some((dx) => this.hasFloor(body, dx));
  }

  /** Whether there is a floor right below a place `dx` beside a hero's middle. */
  private hasFloor(body: RAPIER.RigidBody, dx: number): boolean {
    const { x, y } = body.translation();
    const ray = new RAPIER.Ray({ x: x + dx, y }, { x: 0, y: -1 });
    return this.physics.castRay(ray, T.GROUND_RAY_LENGTH, true, undefined, HERO_GROUPS) !== null;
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
    return this.state.chained && pathLength(this.path(at)) >= T.CHAIN_LENGTH - T.TAUT_SLACK;
  }

  /** Where the heroes must be put this step, if they fell or both asked for a reset. Also keeps the safe place. */
  private placeToReturnTo(at: [Vec, Vec], grounded: [boolean, boolean]): Place | null {
    const { state, room } = this;
    if (state.resetTicks === T.RESET_TICKS) {
      state.safe = state.lanterns.lit ?? startOf(room, this.corners);
      state.bell &&= newBell();
      return state.safe;
    }
    if (at.some((p) => p.y < room.fallY)) return state.safe;

    // With the middle beyond the edge, a hero slides off it: brought back there, they would only fall again.
    const isFirm = ([0, 1] as const).every((i) => grounded[i] && this.hasFloor(this.body(i), 0));
    const isSafe = isFirm && !this.needsLight(at) && !room.noReturn?.some((b) => at.some((p) => isInside(b, p)));
    state.safeTicks = isSafe ? Math.min(state.safeTicks + 1, T.SAFE_TICKS) : 0;
    if (state.safeTicks === T.SAFE_TICKS) {
      const { chained, bends, solid } = state;
      state.safe = { at: [clean(at[0]), clean(at[1])], chained, bends, solid };
    }
    return null;
  }

  /** Whether a hero stands on a ghost platform or the chain is bent round one: nobody could come back to that in the dark. */
  private needsLight(at: [Vec, Vec]): boolean {
    const { state, room, corners } = this;
    const { boxes, ghosts } = room;
    const lit = ghosts.filter((_, g) => state.solid[g]);
    if (lit.length === 0) return false;
    const isGhost = ({ box }: Corner): boolean => box >= boxes.length && box < boxes.length + ghosts.length;
    return at.some((p) => feetTouch(contactsAt(lit, p))) || state.bends.some((b) => isGhost(corners[b.corner]));
  }

  /** Puts both somewhere, with the cracked floors as whole as they can be and the ghost platforms dark. */
  private putAt(place: Place): void {
    const { state, room } = this;
    for (const i of [0, 1] as const) {
      state.heroes[i] = stillHeld(state.heroes[i]);
      this.body(i).setTranslation(place.at[i], true);
      this.body(i).setLinvel({ x: 0, y: 0 }, true);
    }
    state.chained = place.chained;
    state.bends = place.bends;
    state.safeTicks = 0;
    state.cracks = state.cracks.map(() => 0);
    // First as it was in that place, as the chain may be bent round a floor. Then what was broken there comes back too,
    // unless somebody is in the way.
    for (let p = 0; p < room.ghosts.length + room.cracked.length; p++) {
      const wasSolid = p >= room.ghosts.length && place.solid[p];
      if (state.solid[p] !== wasSolid) this.makeSolid(p, wasSolid);
    }
    this.switchProps(place.at);
  }

  /** Which way both heroes push the clapper: -1, 0 or 1. They do only while they hang from the chain that runs over it. */
  private pushOnBell(buttons: [Buttons, Buttons]): number {
    const { state, room, corners } = this;
    const [wren, bodkin] = ([0, 1] as const).map((i) => pushes(state.heroes[i], buttons[i]));
    const clapper = room.boxes.length + room.ghosts.length + room.cracked.length;
    const hang =
      state.bends.some((b) => corners[b.corner].box === clapper) &&
      this.isTaut(this.places()) &&
      ([0, 1] as const).every((i) => invMass(state.heroes[i]) > 0 && !this.grounded(this.body(i)));
    return hang && wren === bodkin ? wren : 0;
  }

  /** Turns the buttons, gravity and the chain into velocities, before the physics step. */
  private setVelocities(buttons: [Buttons, Buttons], at: [Vec, Vec], grounded: [boolean, boolean]): void {
    const { state } = this;
    const { heroes } = state;
    const now = this.look(buttons, at, grounded);
    const { v, contacts, toward, along, walls, taut } = now;

    // What both hold on to comes first: a tug or a climb depends on whether the partner stands firm.
    // A chain that leads down or to the side holds nobody up, however firmly the partner stands.
    const helped = ([0, 1] as const).map((i) => {
      const partner = heroes[i === 0 ? 1 : 0];
      return taut && along[i].y > T.GRAB_HELP_UP && (isAnchor(partner) || partner.heavy);
    });
    const held = ([0, 1] as const).map((i) => isAnchor(heroes[i]));
    for (const i of [0, 1] as const) {
      takeStance(heroes[i], buttons[i], grounded[i], feetTouch(contacts[i]));
      useHands(heroes[i], buttons[i], at[i], grounded[i], walls[i], helped[i], this.mostGrip);
    }

    const footings = ([0, 1] as const).map((i) => {
      const edge = this.edgeInReach(i, now);
      const pressed = grounded[i] ? stepOnto(heroes[i], buttons[i], v[i], (dx) => this.hasFloor(this.body(i), dx)) : buttons[i];
      if (!heroes[i].grabbing) return move(heroes[i], pressed, v[i], grounded[i], taut, toward[i].x - at[i].x, edge, this.room.tall, windAt(this.room, at[i], state.since));
      hangOn(heroes[i], buttons[i], v[i], grounded[i], walls[i]!, edge);
      return null;
    });

    for (const i of [0, 1] as const) {
      const partner = i === 0 ? 1 : 0;
      if (!this.room.tall || !held[i] || isAnchor(heroes[i]) || !taut || grounded[partner] || !canFling(heroes[partner], v[partner])) continue;
      fling(heroes[i], v[i], heroes[partner], v[partner]);
      footings[i] = null;
      // Both go the same way at the same speed. Over the edge that it is still bent round, the chain would brake them.
      now.over = -Infinity;
    }

    for (const i of [0, 1] as const) {
      this.tug(i, now, footings);
      this.climb(i, now);
      if (!this.canGoOn(i, at)) heroes[i].lift = [];
      if (heroes[i].lift.length > 0) v[i] = liftSpeed(heroes[i], at[i]);
    }

    this.pull(now, footings);
    for (const i of [0, 1] as const) {
      this.body(i).setLinvel(v[i], true);
      if (holds(heroes[i])) heroes[i].grip--;
    }
  }

  /** On which side hero `i` hangs just below an edge that the chain runs over: -1, 1, or 0 if there is no such edge. */
  private edgeInReach(i: 0 | 1, { at, grounded, taut, toward }: Moment): number {
    if (grounded[i] || !taut || this.state.bends.length === 0) return 0;
    const { x, y } = at[i];
    for (const b of this.boxes()) {
      const top = b.y + b.hh;
      if (y > top || y < top - T.LEDGE_HANG || toward[i].y < top) continue;
      for (const side of [-1, 1] as const) {
        const gap = (x - b.x) * side - b.hw - T.HERO_RADIUS;
        if (gap > -2 * T.TOUCH && gap < T.GRAB_REACH && this.leadsOver(b, side, toward[i])) return -side;
      }
    }
    return 0;
  }

  private look(buttons: [Buttons, Buttons], at: [Vec, Vec], grounded: [boolean, boolean]): Moment {
    const boxes = this.boxes();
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
      over: this.state.chained ? pathLength(path) - T.CHAIN_LENGTH : -Infinity,
      turn: totalTurn(path),
      toward,
      along: [direction(at[0], toward[0]), direction(at[1], toward[1])],
      contacts: [contactsAt(boxes, at[0]), contactsAt(boxes, at[1])],
      walls: [wallBeside(boxes, at[0]), wallBeside(boxes, at[1])],
      v: [speed(0), speed(1)],
    };
  }

  /** Hero `i` yanks the partner, if that is what the buttons say. A partner who slides has no footing. */
  private tug(i: 0 | 1, { buttons, at, grounded, toward, along, v }: Moment, footings: (Footing | null)[]): void {
    const { heroes } = this.state;
    const partner = i === 0 ? 1 : 0;
    if (!tugs(heroes[i], buttons[i], grounded[i]) || !this.state.chained || invMass(heroes[partner]) === 0) return;
    pullAlong(v[partner], along[partner], T.TUG_SPEED);
    heroes[partner].slide = T.TUG_SLIDE_TICKS;
    if (grounded[partner]) slowToStopWithin(v[partner], toward[partner].x - at[partner].x);
    footings[partner] = null;
  }

  /** Hero `i` climbs the chain, if that is what the buttons say, and is lifted onto the ledge at its end. */
  private climb(i: 0 | 1, { buttons, at, grounded, taut, turn, toward, along, v }: Moment): void {
    const { heroes } = this.state;
    const hero = heroes[i];
    const lifted = hero.lift.length > 0;
    const climbs =
      (buttons[i] & Btn.Tug) !== 0 &&
      !grounded[i] &&
      !hero.grabbing &&
      !hero.glowing &&
      isAnchor(heroes[i === 0 ? 1 : 0]) &&
      along[i].y > 0 &&
      turn <= T.CLIMB_MAX_TURN &&
      (taut || hero.climbTicks > 0);
    if (climbs || lifted) climbOn(hero);
    else hero.climbTicks = 0;
    if (!climbs || lifted) return;
    if (this.room.tall) calmSwing(v[i], along[i]);
    pullAlong(v[i], along[i], climbSpeed(hero));
    hero.lift = this.liftOnto(i, at, toward[i]);
  }

  /** What the chain, the feet and the boxes make of the speeds that the heroes want. */
  private pull(now: Moment, footings: (Footing | null)[]): void {
    const { at, toward, along, over, turn, contacts, v } = now;
    const { heroes } = this.state;
    this.keepInReach(now);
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
    }
    if (this.smashes(now)) for (const i of [0, 1] as const) contacts[i] = contactsAt(this.boxes(), at[i]);
    for (const i of [0, 1] as const) stopAtContacts(v[i], contacts[i]);
  }

  /**
   * The hands draw a hero to the wall that they caught, but only as far as the chain goes: a partner who is wedged in
   * somewhere would otherwise be torn out at any speed.
   */
  private keepInReach({ at, v, over }: Moment): void {
    if (!this.state.chained) return;
    const next: [Vec, Vec] = [at[0], at[1]];
    for (const i of [0, 1] as const) {
      if (!holds(this.state.heroes[i])) continue;
      next[i] = { x: at[i].x + v[i].x * T.DT, y: at[i].y + v[i].y * T.DT };
      if (pathLength(this.path(next)) - T.CHAIN_LENGTH <= Math.max(0, over)) continue;
      next[i] = at[i];
      v[i] = { x: 0, y: 0 };
    }
  }

  /** Whether Heavy comes down on a cracked floor so hard that it breaks. Then it is gone at once, and he goes on falling. */
  private smashes({ at, v }: Moment): boolean {
    const { state, room } = this;
    if (!state.heroes[1].heavy || v[1].y > -T.CRACK_FALL_SPEED) return false;
    const isHit = room.cracked.map((floor, f) => {
      if (!state.solid[room.ghosts.length + f]) return false;
      return contactsAt([floor], at[1]).some((c) => isBelow(c) && c.normal.x * v[1].x + c.normal.y * v[1].y < c.limit);
    });
    if (!isHit.includes(true)) return false;
    state.cracks = state.cracks.map((steps, f) => (isHit[f] ? T.CRACK_TICKS : steps));
    this.switchProps(at);
    return true;
  }

  /** Whether nothing has turned solid in the way of a hero who is being lifted onto a ledge. */
  private canGoOn(i: 0 | 1, at: [Vec, Vec]): boolean {
    const { state, room } = this;
    const { lift } = state.heroes[i];
    return lift.length === 0 || isClear(propsOf(room).filter((_, p) => state.solid[p]), at[i], lift[0]);
  }

  /** The way onto the ledge whose edge hero `i` has climbed up to, or nothing if there is none or something is in the way. */
  private liftOnto(i: 0 | 1, at: [Vec, Vec], toward: Vec): Vec[] {
    const boxes = this.boxes();
    for (const b of boxes) {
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
        if (this.canLift(i, at, lift, boxes)) return lift;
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
  private canLift(i: 0 | 1, at: [Vec, Vec], lift: Vec[], boxes: Box[]): boolean {
    let bends = this.state.bends;
    let from = at;
    for (const place of lift) {
      const to: [Vec, Vec] = i === 0 ? [place, at[1]] : [at[0], place];
      if (!isClear(boxes, from[i], place)) return false;
      bends = this.bend(bends, from, to);
      if (pathLength(this.path(to, bends)) > T.CHAIN_LENGTH) return false;
      from = to;
    }
    return true;
  }
}
