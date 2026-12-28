import { loadSounds } from '../audio/effects';
import { Sound } from '../audio/sound';
import type { Link } from '../net/link';
import type { Names } from '../net/names';
import { Session } from '../net/session';
import { RoomChange } from '../render/roomChange';
import { Scene } from '../render/scene';
import type { Buttons } from '../sim/buttons';
import { checked } from '../sim/levels/check';
import type { Vec } from '../sim/math';
import type { Room } from '../sim/room';
import { initSim, SimWorld, type Way } from '../sim/world';
import { afterFall, bubbles } from '../ui/words';
import { now } from './clock';
import { LocalSession, type AnySession } from './localSession';
import { News } from './news';
import { Signals, type SignalKind } from './signals';
import type { Story } from './story';
import { warmUp } from './warmUp';
import { Win } from './win';

/** For the browser checks. Not in the published game. */
const testHook = import.meta.env.DEV || import.meta.env.MODE === 'e2e' ? await import('./testHook') : null;

/** Longest frame, in seconds, that the drawing makes up for. */
const MAX_FRAME = 0.1;

let physics: Promise<void> | undefined;

/** Loads the physics and has the browser compile it, and fetches the sounds meanwhile. Call it early, so that a game can begin at once. */
export function loadPhysics(): Promise<void> {
  if (!physics) void loadSounds();
  return (physics ??= initSim().then(warmUp));
}

let picture: Promise<void> | undefined;

/** Loads all that drawing takes: its library fetches the greater part only when the first picture is made. Fails as `Scene.warmUp`. */
export function loadPicture(): Promise<void> {
  // One that failed can be tried again.
  return (picture ??= Scene.warmUp().catch((error: unknown) => {
    picture = undefined;
    throw error;
  }));
}

export type GameOptions = {
  scene: Scene;
  rooms: Room[];
  /** The room that this player would begin in. The game does in that of the partner, if it comes before. */
  start?: number;
  /** How this player would play. */
  way?: Way;
  /** To the partner; null if both are at this computer. */
  link: Link | null;
  /** With a link, which hero this player is. */
  player: 0 | 1;
  /** With a link: what this player has to tell of the chapter so far, and what is to go on when a run begins. */
  story?: Pick<Story, 'told' | 'agree'>;
  /** With a link: what this player calls the heroes, and what hears how the partner does. */
  names?: { mine: () => Names; theirs: (names: Names) => void };
  /** The buttons held now by a hero's player. Asked first of all in each frame: for `player` alone, or for both without a link. */
  buttons(hero: 0 | 1): Buttons;
  /** The frame's ticks have run, and all that they have to tell the partner was given to the link. */
  played?(): void;
  /** The frame is drawn. `time` is the browser's for it. */
  drawn(time: number): void;
  /** Something went wrong in a frame or while taking in a message. The game has stopped, and says nothing itself. */
  failed(): void;
};

/** One game on a link, from the first frame until it is stopped: the world, the session and the picture. */
export class Game {
  readonly session: AnySession;
  readonly win = new Win();
  /** Tells what happens. Whoever shows or sounds it is one of its listeners. */
  readonly news: News;
  readonly sound: Sound;
  private readonly opts: GameOptions;
  private readonly world: SimWorld;
  private readonly picture: RoomChange;
  private readonly signals: Signals;
  private readonly runFrame: (at: number) => void;
  private last = performance.now();
  private request: number;
  private stopped = false;

  /** All that takes time before a game with these rooms. Fails if one is damaged. Null if `signal` was aborted meanwhile. */
  static async prepare(stage: HTMLElement, rooms: Room[], signal: AbortSignal): Promise<Scene | null> {
    checked(rooms, bubbles);
    await loadPhysics();
    if (signal.aborted) return null;
    const scene = await Scene.create(stage, rooms);
    if (!signal.aborted) return scene;
    scene.destroy();
    return null;
  }

  constructor(opts: GameOptions) {
    this.opts = opts;
    const { scene, rooms, start, way, link, player, story, names } = opts;
    this.world = new SimWorld(rooms, start, way);
    this.picture = new RoomChange(rooms);
    this.news = new News(player, rooms);
    this.sound = new Sound(player, rooms);
    this.news.listeners.push((event) => this.sound.hear(event), (event) => scene.happened(event));
    if (link) {
      const session = (this.session = new Session({
        world: this.world,
        link: this.guard(link),
        player,
        now,
        corrected: (was, is) => {
          this.picture.correct(was, is);
          this.news.correct(was, is);
        },
        signalled: (s) => this.signals.take(s),
        tale: story && (() => story.told),
        met: (...told) => story?.agree(...told),
        names,
      }));
      const run = testHook?.addTestHook(session, this.world, player, scene) ?? session.frame.bind(session);
      this.runFrame = (at) => run(opts.buttons(player), at);
    } else {
      const session = (this.session = new LocalSession(this.world, now));
      const run = testHook?.addLocalHook(session, this.world, scene) ?? session.frame.bind(session);
      this.runFrame = (at) => run([opts.buttons(0), opts.buttons(1)], at);
    }
    this.signals = new Signals(player, rooms, (s) => this.session.say(s), now, bubbles);
    let falls = 0;
    this.news.listeners.push((event) => {
      if (event.t === 'plunge') this.signals.comment(event.who, afterFall[event.who][falls++ % afterFall[event.who].length]);
    });
    this.request = requestAnimationFrame((time) => this.frame(time));
  }

  /** This player tells the other something. `mouse` is what to point at, as a point of the window. */
  signal(kind: SignalKind, mouse?: Vec): void {
    const { status } = this.session;
    // Nobody would see it.
    if (this.stopped || status === 'waiting' || status === 'paused') return;
    this.attempt(() => this.signals.press(kind, mouse && this.opts.scene.placeAt(mouse)));
  }

  /** Less movement of the camera, from now on. */
  set calm(calm: boolean) {
    this.opts.scene.calm = calm;
  }

  /** What stands over the heroes. */
  set names(names: Names) {
    this.opts.scene.names = names;
  }

  /** This player calls the heroes something else now. */
  tellNames(): void {
    if (!this.stopped && this.session instanceof Session) this.session.tellNames();
  }

  /** Ends it for good. The link stays as it is. */
  stop(): void {
    if (this.stopped) return;
    this.stopped = true;
    cancelAnimationFrame(this.request);
    this.sound.stop();
    this.opts.scene.destroy();
    this.world.dispose();
  }

  private frame(time: number): void {
    this.request = requestAnimationFrame((next) => this.frame(next));
    this.attempt(() => {
      const dt = Math.min(Math.max(0, time - this.last) / 1000, MAX_FRAME);
      this.last = time;
      const { opts, session, world } = this;
      this.runFrame(performance.timeOrigin + time);
      opts.played?.();
      const view = world.view();
      this.win.see(view, session.certain);
      this.news.tell(view, session);
      const picture = this.picture.draw(view, session.ahead, session.certain, dt);
      const signs = this.signals.see(view, picture.view, session.certain);
      opts.scene.draw(picture, dt, signs);
      this.sound.frame(view, session, opts.scene, dt);
      this.sound.signs(signs, view);
      opts.drawn(time);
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
