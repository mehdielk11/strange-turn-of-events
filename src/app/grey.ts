/// <reference types="vite/client" />
import { Keyboard } from '../input/keyboard';
import { LagLink, type Link, type Message } from '../net/link';
import { crookedSteeple } from '../sim/levels';
import { greyRoom } from '../sim/levels/grey';
import { Delivery } from './delivery';
import { now } from './clock';
import { Game } from './game';
import type { AnySession } from './localSession';
import { PartnerWindow, type Lag } from './partnerWindow';

type Player = 0 | 1;

const HEROES = ['Wren', 'Bodkin'] as const;
/** How often the numbers in the bar change, in milliseconds. */
const COUNT_MS = 500;

const asked = new URLSearchParams(location.search);
/** `?room=2` is the second room of the chapter, to try out a room by itself. Without it, this is the grey room. */
const number = asked.get('room');
const room = crookedSteeple.rooms[Number(number) - 1] ?? greyRoom;
/** One that topples goes on in the next. */
const rooms = room.topples ? crookedSteeple.rooms.slice(Number(number) - 1, Number(number) + 1) : [room];
/** The address of a player's window. */
const addressOf = (player: Player): string => `?p=${player + 1}${room === greyRoom ? '' : `&room=${number}`}`;

/** Aborted when the page goes away or Vite replaces this file. */
const leaving = new AbortController();
const { signal } = leaving;

const element = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

/** Opens a player's window on their half of the screen. Works once per click. False if the browser refused. */
function openWindow(player: Player): boolean {
  const { availWidth, availHeight, availLeft = 0, availTop = 0 } = screen as Screen & { availLeft?: number; availTop?: number };
  const width = Math.floor(availWidth / 2);
  const place = `popup,left=${availLeft + player * width},top=${availTop},width=${width},height=${availHeight}`;
  return window.open(addressOf(player), `strange-turn-player-${player + 1}`, place) !== null;
}

function showStart(): void {
  const start = element('start');
  start.hidden = false;
  const begin = (): void => {
    const opened = openWindow(1);
    start.hidden = true;
    history.replaceState(null, '', addressOf(0));
    if (opened) showTip();
    void play(0, opened ? undefined : 'The browser did not let this page open player 2’s window.');
  };
  const button = start.querySelector('button')!;
  if (room !== greyRoom) button.textContent = `Start “${room.name}”`;
  button.addEventListener('click', begin, { signal });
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

/** Shows a message in place of the game, with a button to load the page again if that may help. */
function showEnd(message: string, canReload: boolean): void {
  element('game').hidden = true;
  element('end-message').textContent = message;
  const reload = element('reload');
  reload.hidden = !canReload;
  reload.addEventListener('click', () => location.reload(), { signal });
  element('ended').hidden = false;
}

async function play(player: Player, whyWaiting?: string): Promise<void> {
  try {
    await startGame(player, whyWaiting);
  } catch (error) {
    console.error(error);
    showEnd('The game could not start. If reloading does not help, try an up-to-date browser.', true);
  }
}

/** Runs the game as `player` until the page goes away. */
async function startGame(player: Player, whyWaiting?: string): Promise<void> {
  const partner: Player = player === 0 ? 1 : 0;
  element('game').hidden = false;
  showWho(player, partner);
  const away = `Player ${partner + 1}’s window is closed or hidden. Keep both windows in view.`;
  element('why').textContent = whyWaiting ?? away;

  const scene = await Game.prepare(element('stage'), rooms, signal);
  if (!scene) return;

  const link = new LagLink(connect(), now, Math.floor(now()));
  const keyboard = new Keyboard(window);
  const delivery = new Delivery(link, now);

  const other = new PartnerWindow(new BroadcastChannel('strange-turn-windows'), player, now, {
    lag: (lag) => useLag(lag),
    failed: () => {
      element('why').textContent = `Player ${partner + 1}’s window had a problem and stopped. Reload it, or open it again.`;
    },
    replaced: () => {
      showEnd(`Player ${player + 1} is now in another window. You can close this one.`, false);
      stop();
    },
  });

  const playing = new AbortController();
  const useLag = lagControls(link, (lag) => other.setLag(lag), playing.signal);
  // At once instead of with the next frame, so that the other window is no slower to act than this one.
  const tell = (): void => other.tell(document.hasFocus(), keyboard.read(partner));
  for (const type of ['keydown', 'keyup', 'focus'] as const) window.addEventListener(type, tell, { signal: playing.signal });
  window.addEventListener('blur', () => other.tell(false, 0), { signal: playing.signal });

  const game = new Game({
    scene,
    rooms,
    link,
    player,
    buttons: () => {
      tell();
      return keyboard.read(player) | other.read();
    },
    played: () => delivery.pump(),
    drawn: (time) => {
      const waiting = game.session.status === 'waiting';
      if (!waiting && !element('waiting').hidden) element('why').textContent = away;
      element('waiting').hidden = !waiting;
      element('won').hidden = waiting || !game.win.reached;
      element('unfocused').hidden = document.hasFocus() || other.focused;
      showNumbers(time);
    },
    failed: () => {
      other.tellFailed();
      showEnd(`Player ${player + 1}’s game had a problem and stopped. Reload to play on with player ${partner + 1}.`, true);
      stop();
    },
  });
  const showNumbers = numbersFor(game.session);

  const stop = (): void => {
    if (playing.signal.aborted) return;
    playing.abort();
    delivery.stop();
    other.close();
    keyboard.dispose();
    link.close();
    game.stop();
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
  open.href = addressOf(partner);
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
function numbersFor(session: AnySession): (time: number) => void {
  const [status, rate, replays] = [element('status'), element('rate'), element('replayed')];
  let since = -Infinity;
  let frames = 0;
  let { replayed, stalls } = session.stats;
  let shown = '';
  const show = (words: string): void => {
    if (words === shown) return;
    shown = words;
    status.textContent = words;
    status.dataset.good = String(words === 'Connected');
  };
  return (time) => {
    frames++;
    const waiting = session.status === 'waiting';
    const due = time - since >= COUNT_MS;
    // Whether the partner is there is news at once; the rest would flicker.
    if (due || waiting !== (shown === 'Waiting for partner')) {
      const slow = session.status === 'stalled' || session.stats.stalls > stalls;
      show(waiting ? 'Waiting for partner' : slow ? 'Slow connection' : 'Connected');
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

window.addEventListener('pagehide', () => leaving.abort(), { signal });
// Everything was closed when the page was left, so one that is brought back as it was must start again.
window.addEventListener('pageshow', (e) => {
  if (e.persisted) location.reload();
});
import.meta.hot?.accept();
import.meta.hot?.dispose(() => leaving.abort());

const player = asked.get('p');
if (player === '1' || player === '2') void play(player === '1' ? 0 : 1);
else showStart();
