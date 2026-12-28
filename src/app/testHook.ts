import type { RoomClient } from '../net/roomClient';
import type { Session } from '../net/session';
import { INPUT_DELAY } from '../net/tuning';
import type { Scene } from '../render/scene';
import type { Signs } from '../render/signalsArt';
import type { Buttons } from '../sim/buttons';
import { crookedSteeple } from '../sim/levels';
import { greyRoom } from '../sim/levels/grey';
import type { Room } from '../sim/room';
import { DT } from '../sim/tuning';
import { SimWorld, type WorldView } from '../sim/world';
import type { AnySession, LocalSession } from './localSession';

/** Wren's and Bodkin's buttons, one pair per tick. */
export type Script = readonly (readonly [Buttons, Buttons])[];

/** What the checks in `e2e` use. It exists in development only, once the game in this window has started. */
export type Grey = {
  /** Plays a script in a fresh world and returns its fingerprint. `each` sees that world after every tick. */
  run(script: Script, each?: (world: SimWorld, tick: number) => void, rooms?: Room[]): number;
  /** The rooms of the online game. */
  readonly chapter: Room[];
  readonly session: AnySession;
  readonly stats: Session['stats'];
  readonly view: WorldView;
  /** The signals, speech and help in the last picture. */
  readonly signs: Signs | null;
  /** Fingerprints of this run by tick, each taken when nothing before that tick could change any more. */
  readonly prints: ReadonlyMap<number, number>;
  /** Every frame that was both played and drawn: the time it was for, in ms since 1970, and the tick it got to. */
  readonly frames: readonly { at: number; tick: number }[];
  /** For each change of rooms, how long the drawing of its first frame took, in ms. */
  readonly changes: readonly number[];
  /** How long the last drawings took, in ms. */
  readonly draws: readonly number[];
  readonly scene: Scene;
  /**
   * This window's player presses their half of the script from tick `from` of this run on. Meanwhile the keys do not count.
   * From then on the game catches up after a pause, where real play drops all but a few ticks of the time.
   */
  press(script: Script, from: number): void;
};

declare global {
  interface Window {
    __grey?: Grey;
    /** The place in the room, once the page has asked for one. */
    __client?: RoomClient;
  }
}

export function showClient(client: RoomClient): void {
  window.__client = client;
}

/** Sets `window.__grey` and watches what `scene` draws. Returns what to call every frame in place of `session.frame`. */
export function addTestHook(session: Session, world: SimWorld, player: 0 | 1, scene: Scene): Session['frame'] {
  let run = session['run'];
  const prints = new Map<number, number>();
  let playing: { script: Script; from: number } | null = null;
  let last: number | null = null;

  const frames: Grey['frames'][number][] = [];
  /** The frame that was played but not drawn yet. */
  let undrawn: Grey['frames'][number] | null = null;
  const drawing = watchDrawing(world, scene, () => {
    if (undrawn) frames.push(undrawn);
    undrawn = null;
  });

  window.__grey = Object.defineProperties({
    run: runScript,
    chapter: crookedSteeple.rooms,
    session,
    stats: session.stats,
    prints,
    frames,
    press: (script: Script, from: number) => {
      playing = { script, from };
    },
  }, drawing) as unknown as Grey;

  return (local, at = performance.timeOrigin + performance.now()) => {
    const since = last ?? at;
    last = at;
    // All ticks that run in one call get the same buttons. In parts shorter than a tick, each tick gets its own. This
    // also gets round the session's limit on ticks per call, so a script catches up after a pause and real play does not.
    const parts = playing ? Math.floor((at - since) / (DT * 1000)) + 1 : 1;
    for (let i = 1; i <= parts; i++) {
      const buttons = playing ? (playing.script[session['run'].tick + INPUT_DELAY - playing.from]?.[player] ?? local) : local;
      session.frame(buttons, since + ((at - since) * i) / parts);
    }

    if (run !== session['run']) {
      prints.clear();
      playing = null;
    }
    run = session['run'];
    undrawn = { at, tick: run.tick };
    // The first one stays: after a repair the session has the partner's.
    for (const [tick, print] of run.prints) if (!prints.has(tick)) prints.set(tick, print);
  };
}

/** Notes what `scene` draws. Returns the parts of `Grey` that tell of it. */
function watchDrawing(world: SimWorld, scene: Scene, drawn: () => void): PropertyDescriptorMap {
  const draw = scene.draw.bind(scene);
  let signs: Signs | null = null;
  let shown: WorldView | null = null;
  const [changes, draws]: number[][] = [[], []];
  scene.draw = (...args) => {
    const from = performance.now();
    draw(...args);
    const took = performance.now() - from;
    if (args[0].isNew) changes.push(took);
    draws.push(took);
    if (draws.length > 600) draws.shift();
    signs = args[2] ?? null;
    shown = world.view();
    drawn();
  };
  return {
    // The last one that was drawn, once the game is over and its world is gone.
    view: { get: () => (scene.isOver ? shown! : world.view()) },
    signs: { get: () => signs },
    changes: { value: changes },
    draws: { value: draws },
    scene: { value: scene },
  };
}

/** The same for a game of two at one computer. `press` is for both heroes. */
export function addLocalHook(session: LocalSession, world: SimWorld, scene: Scene): LocalSession['frame'] {
  let playing: { script: Script; from: number } | null = null;
  const step = session.step.bind(session);
  session.step = (held) => step((playing?.script[world.view().tick - playing.from] as typeof held | undefined) ?? held);
  window.__grey = Object.defineProperties(
    {
      run: runScript,
      chapter: crookedSteeple.rooms,
      session,
      stats: session.stats,
      prints: new Map(),
      frames: [],
      press: (script: Script, from: number) => void (playing = { script, from }),
    },
    watchDrawing(world, scene, () => {}),
  ) as unknown as Grey;
  return session.frame.bind(session);
}

export function runScript(script: Script, each?: (world: SimWorld, tick: number) => void, rooms = [greyRoom]): number {
  const world = new SimWorld(rooms);
  script.forEach(([wren, bodkin], i) => {
    world.step([wren, bodkin]);
    each?.(world, i + 1);
  });
  const print = world.fingerprint();
  world.dispose();
  return print;
}
