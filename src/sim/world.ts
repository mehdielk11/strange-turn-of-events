import RAPIER from '@dimforge/rapier2d-deterministic-compat';
import { Btn, type Buttons } from './buttons';
import { fingerprint, type Vec } from './math';
import type { Room } from './room';
import * as T from './tuning';

/** Hero 0 = Wren, hero 1 = Bodkin. */
export type HeroView = { pos: Vec; vel: Vec; grounded: boolean; bracing: boolean; heavy: boolean };
export type WorldView = { tick: number; heroes: [HeroView, HeroView]; bends: Vec[]; taut: boolean; won: boolean };

// Collision groups: membership in the high 16 bits, what it collides with in the low 16.
// Heroes only meet the room, so they pass through each other.
const ROOM_GROUPS = 0x0001_0002;
const HERO_GROUPS = 0x0002_0001;

export async function initSim(): Promise<void> {
  await RAPIER.init();
}

type HeroState = {
  /** Steps since last grounded, counted no further than just past the coyote window. */
  airTicks: number;
  /** Steps for which the last jump press is still remembered. */
  jumpBuffer: number;
  jumpHeld: boolean;
};

/** Everything about the simulation that Rapier's snapshot lacks. Plain data, saved as JSON. */
type State = { tick: number; heroes: [HeroState, HeroState] };

const newHeroState = (): HeroState => ({ airTicks: T.COYOTE_TICKS + 1, jumpBuffer: 0, jumpHeld: false });

export class SimWorld {
  private physics: RAPIER.World;
  /** Body handles; they stay valid across a restore. */
  private readonly bodies: [number, number];
  private state: State = { tick: 0, heroes: [newHeroState(), newHeroState()] };

  constructor(room: Room) {
    this.physics = new RAPIER.World({ x: 0, y: 0 });
    this.physics.timestep = T.DT;
    for (const b of room.boxes) {
      this.physics.createCollider(
        RAPIER.ColliderDesc.cuboid(b.hw, b.hh).setTranslation(b.x, b.y).setCollisionGroups(ROOM_GROUPS),
      );
    }
    const addHero = (spawn: Vec): number => {
      const body = this.physics.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic().setTranslation(spawn.x, spawn.y).lockRotations().setCanSleep(false),
      );
      this.physics.createCollider(
        RAPIER.ColliderDesc.capsule(T.HERO_HALF_HEIGHT, T.HERO_RADIUS)
          .setFriction(0)
          .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
          .setCollisionGroups(HERO_GROUPS),
        body,
      );
      return body.handle;
    };
    this.bodies = [addHero(room.spawns[0]), addHero(room.spawns[1])];
  }

  step(buttons: [Buttons, Buttons]): void {
    this.stepHero(0, buttons[0]);
    this.stepHero(1, buttons[1]);
    this.physics.step();
    this.state.tick++;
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

  restore(data: Uint8Array): void {
    const end = 4 + new DataView(data.buffer, data.byteOffset).getUint32(0);
    this.physics.free();
    this.physics = RAPIER.World.restoreSnapshot(data.slice(4, end));
    this.state = JSON.parse(new TextDecoder().decode(data.subarray(end)));
  }

  fingerprint(): number {
    return fingerprint(this.save());
  }

  view(): WorldView {
    return {
      tick: this.state.tick,
      heroes: [this.heroView(0), this.heroView(1)],
      bends: [],
      taut: false,
      won: false,
    };
  }

  dispose(): void {
    this.physics.free();
  }

  private body(i: 0 | 1): RAPIER.RigidBody {
    return this.physics.getRigidBody(this.bodies[i]);
  }

  private heroView(i: 0 | 1): HeroView {
    const body = this.body(i);
    const { x, y } = body.translation();
    const v = body.linvel();
    return { pos: { x, y }, vel: { x: v.x, y: v.y }, grounded: this.grounded(body), bracing: false, heavy: false };
  }

  private grounded(body: RAPIER.RigidBody): boolean {
    if (body.linvel().y > T.GROUNDED_MAX_VY) return false;
    const { x, y } = body.translation();
    return [-T.GROUND_RAY_SIDE, 0, T.GROUND_RAY_SIDE].some((dx) => {
      const ray = new RAPIER.Ray({ x: x + dx, y }, { x: 0, y: -1 });
      return this.physics.castRay(ray, T.GROUND_RAY_LENGTH, true, undefined, HERO_GROUPS) !== null;
    });
  }

  /** Turns one hero's buttons into a velocity, before the physics step. */
  private stepHero(i: 0 | 1, buttons: Buttons): void {
    const hero = this.state.heroes[i];
    const body = this.body(i);
    const grounded = this.grounded(body);
    let { x: vx, y: vy } = body.linvel();

    const direction = (buttons & Btn.Right ? 1 : 0) - (buttons & Btn.Left ? 1 : 0);
    const change = (grounded ? T.GROUND_ACCEL : T.AIR_ACCEL) * T.DT;
    vx += Math.max(-change, Math.min(change, direction * T.RUN_SPEED - vx));

    hero.airTicks = grounded ? 0 : Math.min(hero.airTicks + 1, T.COYOTE_TICKS + 1);
    const jump = (buttons & Btn.Jump) !== 0;
    if (jump && !hero.jumpHeld) hero.jumpBuffer = T.JUMP_BUFFER_TICKS + 1;
    else if (hero.jumpBuffer > 0) hero.jumpBuffer--;
    hero.jumpHeld = jump;

    if (hero.jumpBuffer > 0 && hero.airTicks <= T.COYOTE_TICKS) {
      vy = T.JUMP_SPEED;
      hero.jumpBuffer = 0;
      hero.airTicks = T.COYOTE_TICKS + 1;
    }

    body.setLinvel({ x: vx, y: vy - T.GRAVITY * T.DT }, true);
  }
}
