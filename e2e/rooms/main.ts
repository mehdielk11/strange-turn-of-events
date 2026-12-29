import { Delivery } from '../../src/app/delivery';
import { Game } from '../../src/app/game';
import { LagLink, type Link, type Message } from '../../src/net/link';
import { Scene } from '../../src/render/scene';
import { INPUT_DELAY } from '../../src/net/tuning';
import type { Session } from '../../src/net/session';
import { DT } from '../../src/sim/tuning';
import type { Script } from '../../src/app/testHook';
import { quickRooms } from '../../tests/sim/rooms/throughTower';

/**
 * For speed.spec.ts only: both players of one chapter side by side in this page, at 100 ms ping, on their way from room
 * to room as `__script` says.
 */
export type Seen = {
  /** The browser's time of the frame, in ms. */
  at: number;
  /** How long the page worked in it on one game, the one that took longer: a player's window has only one. */
  work: number;
  /** The rooms that the two worlds were in, and those that the two pictures showed. */
  worlds: number[];
  pictures: number[];
};

declare global {
  interface Window {
    /** What both press, tick by tick. To be there before the page is. */
    __script: Script;
    __seen: Seen[];
    __mismatches: () => number[];
  }
}

const rooms = quickRooms;
/** The first tick of the script: both have to have begun. */
const SOON = 30;
const now = (): number => performance.timeOrigin + performance.now();

const receivers: ((m: Message) => void)[] = [];
const wire = (player: 0 | 1): Link => ({
  send: (m) => receivers[1 - player]?.(structuredClone(m)),
  onMessage: (cb) => void (receivers[player] = cb),
  close: () => {},
});

/** What each picture shows. */
const pictures = [-1, -1];
const { draw } = Scene.prototype;
const scenes: Scene[] = [];
Scene.prototype.draw = function (picture, dt) {
  if (picture.isNew) pictures[scenes.indexOf(this)] = picture.view.room;
  draw.call(this, picture, dt);
};

const { signal } = new AbortController();
const stages = [...document.querySelectorAll('div')];
for (const stage of stages) scenes.push((await Game.prepare(stage, rooms, signal))!);

// Games ask for frames with this, each for its own, so all their work in a frame is seen here.
const request = window.requestAnimationFrame.bind(window);
let work = 0;
window.requestAnimationFrame = (run) =>
  request((time) => {
    const from = performance.now();
    run(time);
    work = Math.max(work, performance.now() - from);
  });

const games = ([0, 1] as const).map((player): Game => {
  const link = new LagLink(wire(player), now, player + 1);
  link.oneWayMs = 50;
  const delivery = new Delivery(link, now);
  const game = new Game({
    scene: scenes[player],
    rooms,
    link,
    player,
    buttons: () => 0,
    played: () => delivery.pump(),
    drawn: () => {},
    failed: () => {},
  });
  // All ticks that run in one call get the same buttons. In parts shorter than a tick, each tick gets its own.
  const session = game.session as Session;
  const frame = session.frame.bind(session);
  let last: number | null = null;
  session.frame = (_, at = now()) => {
    const since = last ?? at;
    last = at;
    const parts = Math.floor((at - since) / (DT * 1000)) + 1;
    for (let i = 1; i <= parts; i++) {
      frame(window.__script[session['run'].tick + INPUT_DELAY - SOON]?.[player] ?? 0, since + ((at - since) * i) / parts);
    }
  };
  return game;
});

window.__mismatches = () => games.map((g) => g.session.stats.mismatches);
window.__seen = [];
const look = (at: number): void => {
  request(look);
  window.__seen.push({ at, work, worlds: games.map((g) => g['world'].view().room), pictures: [...pictures] });
  work = 0;
};
request(look);
