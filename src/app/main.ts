/// <reference types="vite/client" />
import { Keyboard } from '../input/keyboard';
import { LagLink, type Link, type Message } from '../net/link';
import { Session } from '../net/session';
import { Motion } from '../render/motion';
import { Scene } from '../render/scene';
import { greyRoom } from '../sim/room';
import { initSim, SimWorld, type WorldView } from '../sim/world';
import { PartnerWindow, type Lag } from './partnerWindow';

type Player = 0 | 1;

const HEROES = ['Wren', 'Bodkin'] as const;
/** How often the numbers in the bar change, in milliseconds. */
const COUNT_MS = 500;
/** Longest frame, in seconds, that the drawing makes up for. */
const MAX_FRAME = 0.1;

/** Aborted when the page goes away or Vite replaces this file. */
const leaving = new AbortController();
const { signal } = leaving;

const element = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

/** Opens a player's window on their half of the screen. Works once per click. False if the browser refused. */
function openWindow(player: Player): boolean {
  const { availWidth, availHeight, availLeft = 0, availTop = 0 } = screen as Screen & { availLeft?: number; availTop?: number };
  const width = Math.floor(availWidth / 2);
  const place = `popup,left=${availLeft + player * width},top=${availTop},width=${width},height=${availHeight}`;
  return window.open(`?p=${player + 1}`, `strange-turn-player-${player + 1}`, place) !== null;
}

function showStart(): void {
  const start = element('start');
  start.hidden = false;
  const begin = (): void => {
    const opened = openWindow(1);
    start.hidden = true;
    history.replaceState(null, '', '?p=1');
    if (opened) showTip();
    void play(0, opened ? undefined : 'The browser did not let this page open player 2’s window.');
  };
  start.querySelector('button')!.addEventListener('click', begin, { signal });
}

/** A page cannot move its own window, so the player is asked to. */
function showTip(): void {
  const tip = element('tip');
  const update = (): void => {
    tip.hidden = window.outerWidth < screen.availWidth * 0.6;
  };
  const done = new AbortController();
  window.addEventListener('resize', update, { signal: AbortSignal.any([signal, done.signal]) });
  tip.querySelector('button')!.addEventListener(
    'click',
    () => {
      done.abort();
      tip.hidden = true;
    },
    { signal },
  );
  update();
}

/** Ends the game with a message. */
function showEnd(message: string): void {
  element('game').hidden = true;
  const ended = element('ended');
  ended.textContent = message;
  ended.hidden = false;
}

async function play(player: Player, whyWaiting?: string): Promise<void> {
  try {
    await startGame(player, whyWaiting);
  } catch (error) {
    console.error(error);
    showEnd('The game could not start. Try again in an up-to-date browser.');
  }
}

/** Runs the game as `player` until the page goes away. */
async function startGame(player: Player, whyWaiting?: string): Promise<void> {
  const partner: Player = player === 0 ? 1 : 0;
  element('game').hidden = false;
  showWho(player, partner);
  const away = `Player ${partner + 1}’s window is closed or hidden. Keep both windows in view.`;
  element('why').textContent = whyWaiting ?? away;

  await initSim();
  if (signal.aborted) return;
  const scene = await Scene.create(element('stage'), greyRoom);
  if (signal.aborted) return scene.destroy();

  // One clock for both windows and across reloads. During a frame it stands still at the time that frame is for.
  let frameTime: number | null = null;
  const now = (): number => performance.timeOrigin + (frameTime ?? performance.now());

  const world = new SimWorld(greyRoom);
  const link = new LagLink(connect(), now, Math.floor(now()));
  const session = new Session({ world, link, player, now });
  const motion = new Motion(greyRoom.boxes, partner);
  const keyboard = new Keyboard(window);

  let won = false;
  const other = new PartnerWindow(new BroadcastChannel('strange-turn-windows'), player, now, {
    lag: (lag) => useLag(lag),
    won: () => (won = true),
    replaced: () => {
      stop();
      showEnd(`Player ${player + 1} is now in another window. You can close this one.`);
    },
  });

  const playing = new AbortController();
  const useLag = lagControls(link, (lag) => other.setLag(lag), playing.signal);
  // At once instead of with the next frame, so that the other window is no slower to act than this one.
  const tell = (): void => other.tell(document.hasFocus(), keyboard.read(partner));
  for (const type of ['keydown', 'keyup', 'focus'] as const) window.addEventListener(type, tell, { signal: playing.signal });
  window.addEventListener('blur', () => other.tell(false, 0), { signal: playing.signal });

  const showNumbers = numbersFor(session);
  let last = performance.now();
  const frame = (time: number): void => {
    request = requestAnimationFrame(frame);
    frameTime = time;
    const dt = Math.min(Math.max(0, time - last) / 1000, MAX_FRAME);
    last = time;

    tell();
    const { replayed } = session.stats;
    link.pump();
    session.frame(keyboard.read(player) | other.read());
    const view = world.view();
    scene.draw(motion.draw(view, session.ahead, session.stats.replayed > replayed, dt), dt);

    if (isAtStart(view)) {
      won = false;
    } else if (view.won && !won) {
      won = true;
      other.tellWon();
    }
    const waiting = session.status === 'waiting';
    if (!waiting && !element('waiting').hidden) element('why').textContent = away;
    element('waiting').hidden = !waiting;
    element('won').hidden = waiting || !won;
    element('unfocused').hidden = document.hasFocus() || other.focused;
    showNumbers(time);
    frameTime = null;
  };
  let request = requestAnimationFrame(frame);

  const stop = (): void => {
    if (playing.signal.aborted) return;
    playing.abort();
    cancelAnimationFrame(request);
    other.close();
    keyboard.dispose();
    link.close();
    scene.destroy();
    world.dispose();
  };
  signal.addEventListener('abort', stop);
}

/** Names the player of this window, and says how to get the other one. */
function showWho(player: Player, partner: Player): void {
  const who = element('who');
  who.textContent = `Player ${player + 1}: ${HEROES[player]}`;
  who.className = HEROES[player].toLowerCase();
  document.title = `${HEROES[player]} - Strange Turn Of Events`;
  const open = element<HTMLAnchorElement>('open-partner');
  open.textContent = `Open player ${partner + 1}’s window`;
  open.href = `?p=${partner + 1}`;
  // The plain link still works if the browser refuses this as well.
  open.addEventListener('click', (e) => openWindow(partner) && e.preventDefault(), { signal });
}

/** Both windows are on one computer: what one sends, the other hears at once. */
function connect(): Link {
  const channel = new BroadcastChannel('strange-turn-game');
  return {
    send: (m) => channel.postMessage(m),
    onMessage: (cb) => {
      channel.onmessage = (e: MessageEvent<Message>) => cb(e.data);
    },
    close: () => channel.close(),
  };
}

/** Makes the sliders work. Returns what sets them, and the link, to a value from the other window. */
function lagControls(link: LagLink, onChange: (lag: Lag) => void, until: AbortSignal): (lag: Lag) => void {
  const [ping, loss] = [element<HTMLInputElement>('ping'), element<HTMLInputElement>('loss')];
  const use = (lag: Lag): void => {
    // Each window delays what it sends, so each adds one way.
    link.oneWayMs = lag.pingMs / 2;
    link.loss = lag.lossPercent / 100;
    ping.valueAsNumber = lag.pingMs;
    loss.valueAsNumber = lag.lossPercent;
    ping.labels![0].querySelector('output')!.textContent = `${lag.pingMs} ms`;
    loss.labels![0].querySelector('output')!.textContent = `${lag.lossPercent}%`;
  };
  const change = (): void => {
    const lag = { pingMs: ping.valueAsNumber, lossPercent: loss.valueAsNumber };
    use(lag);
    onChange(lag);
  };
  for (const slider of [ping, loss]) slider.addEventListener('input', change, { signal: until });
  use({ pingMs: 0, lossPercent: 0 });
  return use;
}

/** Keeps the status, the frame rate and the replayed ticks in the bar up to date. Call every frame. */
function numbersFor(session: Session): (time: number) => void {
  const [status, rate, replays] = [element('status'), element('rate'), element('replayed')];
  let since = -Infinity;
  let frames = 0;
  let { replayed, stalls } = session.stats;
  let shown = '';
  return (time) => {
    frames++;
    const waiting = session.status === 'waiting';
    const due = time - since >= COUNT_MS;
    // Whether the partner is there is news at once; the rest would flicker.
    if (due || waiting !== (shown === 'Waiting for partner')) {
      const slow = session.status === 'stalled' || session.stats.stalls > stalls;
      shown = waiting ? 'Waiting for partner' : slow ? 'Slow connection' : 'Connected';
      status.textContent = shown;
      status.dataset.good = String(shown === 'Connected');
    }
    if (!due) return;
    const seconds = (time - since) / 1000;
    if (Number.isFinite(seconds)) {
      rate.textContent = `${Math.round(frames / seconds)} fps`;
      replays.textContent = `${Math.round((session.stats.replayed - replayed) / seconds)} replayed/s`;
    }
    since = time;
    frames = 0;
    ({ replayed, stalls } = session.stats);
  };
}

/** Whether both heroes are where a new game starts. */
function isAtStart(view: WorldView): boolean {
  return view.heroes.every(({ pos }, i) => {
    const spawn = greyRoom.spawns[i];
    return Math.hypot(pos.x - spawn.x, pos.y - spawn.y) < 0.1;
  });
}

window.addEventListener('pagehide', () => leaving.abort(), { signal });
// Everything was closed when the page was left, so one that is brought back as it was must start again.
window.addEventListener('pageshow', (e) => {
  if (e.persisted) location.reload();
});
import.meta.hot?.accept();
import.meta.hot?.dispose(() => leaving.abort());

const asked = new URLSearchParams(location.search).get('p');
if (asked === '1' || asked === '2') void play(asked === '1' ? 0 : 1);
else showStart();
