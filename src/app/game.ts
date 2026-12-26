import type { Link } from '../net/link';
import { Session } from '../net/session';
import { Motion } from '../render/motion';
import { Scene } from '../render/scene';
import type { Buttons } from '../sim/buttons';
import type { Room } from '../sim/room';
import { initSim, SimWorld } from '../sim/world';
import { now } from './clock';
import { warmUp } from './warmUp';
import { Win } from './win';

/** For the browser checks. Not in the published game. */
const testHook = import.meta.env.DEV || import.meta.env.MODE === 'e2e' ? await import('./testHook') : null;

/** Longest frame, in seconds, that the drawing makes up for. */
const MAX_FRAME = 0.1;

let physics: Promise<void> | undefined;

/** Loads the physics and has the browser compile it. Call it early, so that a game can begin at once. */
export function loadPhysics(): Promise<void> {
  return (physics ??= initSim().then(warmUp));
}

let picture: Promise<void> | undefined;

/** Loads all that drawing takes: its library fetches the greater part only when the first picture is made. */
export function loadPicture(): Promise<void> {
  // One that failed can be tried again.
  return (picture ??= Scene.warmUp().catch((error: unknown) => {
    picture = undefined;
    throw error;
  }));
}

export type GameOptions = {
  scene: Scene;
  room: Room;
  link: Link;
  player: 0 | 1;
  /** The buttons held now. Asked first of all in each frame. */
  buttons(): Buttons;
  /** The frame's ticks have run, and all that they have to tell the partner was given to the link. */
  played?(): void;
  /** The frame is drawn. `time` is the browser's for it, and `foundWin` is true once for each time the room is finished. */
  drawn(time: number, foundWin: boolean): void;
  /** Something went wrong in a frame or while taking in a message. The game has stopped, and says nothing itself. */
  failed(): void;
};

/** One game on a link, from the first frame until it is stopped: the world, the session and the picture. */
export class Game {
  readonly session: Session;
  readonly win: Win;
  private readonly opts: GameOptions;
  private readonly world: SimWorld;
  private readonly motion: Motion;
  private readonly runFrame: Session['frame'];
  private last = performance.now();
  private request: number;
  private stopped = false;

  /** All that takes time before a game. Null if `signal` was aborted meanwhile. */
  static async prepare(stage: HTMLElement, room: Room, signal: AbortSignal): Promise<Scene | null> {
    await loadPhysics();
    if (signal.aborted) return null;
    const scene = await Scene.create(stage, room);
    if (!signal.aborted) return scene;
    scene.destroy();
    return null;
  }

  constructor(opts: GameOptions) {
    this.opts = opts;
    const { scene, room, link, player } = opts;
    this.world = new SimWorld(room);
    this.motion = new Motion(room.boxes);
    this.win = new Win(room.spawns);
    this.session = new Session({
      world: this.world,
      link: this.guard(link),
      player,
      now,
      corrected: (was, is) => this.motion.correct(was, is),
    });
    this.runFrame = testHook?.addTestHook(this.session, this.world, player, scene) ?? this.session.frame.bind(this.session);
    this.request = requestAnimationFrame((time) => this.frame(time));
  }

  /** Ends it for good. The link stays as it is. */
  stop(): void {
    if (this.stopped) return;
    this.stopped = true;
    cancelAnimationFrame(this.request);
    this.opts.scene.destroy();
    this.world.dispose();
  }

  private frame(time: number): void {
    this.request = requestAnimationFrame((next) => this.frame(next));
    this.attempt(() => {
      const dt = Math.min(Math.max(0, time - this.last) / 1000, MAX_FRAME);
      this.last = time;
      const { opts, session, world } = this;
      this.runFrame(opts.buttons(), performance.timeOrigin + time);
      opts.played?.();
      const view = world.view();
      opts.scene.draw(this.motion.draw(view, session.ahead, dt), dt);
      opts.drawn(time, this.win.see(view, session.status !== 'playing'));
    });
  }

  /** The link, but what arrives on it can neither reach a game that has stopped nor fail unnoticed. */
  private guard(link: Link): Link {
    return {
      send: (m) => link.send(m),
      onMessage: (cb) => link.onMessage((m) => !this.stopped && this.attempt(() => cb(m))),
      close: () => link.close(),
    };
  }

  /** Does something that belongs to the game. If it fails, so has the game. */
  attempt(job: () => void): void {
    try {
      job();
    } catch (error) {
      // Going on would leave a frozen picture that looks like a game.
      console.error(error);
      try {
        this.stop();
      } catch (also) {
        // What is broken may not even come to an end. The player has to hear of it all the same.
        console.error(also);
      }
      this.opts.failed();
    }
  }
}
