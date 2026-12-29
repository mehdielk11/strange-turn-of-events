/// <reference types="vite/client" />
import { isRoomCode } from '../../server/protocol';
import { listenForPress } from '../audio/engine';
import { learnKeyboard } from '../input/keys';
import { MenuPad } from '../input/menuPad';
import { RoomClient } from '../net/roomClient';
import { warmUpRtc } from '../net/rtcLink';
import { addressOf, played, way } from './chapter';
import { focusButton, moveFocus } from '../ui/dom';
import { joinScreen, messageScreen, startScreen, type Screen } from '../ui/lobby';
import { oneKeyboardScreen } from '../ui/oneKeyboard';
import { shownNames } from '../net/names';
import { keysScreen, settingsScreen } from '../ui/settings';
import * as words from '../ui/words';
import { canDraw } from './canDraw';
import { loadGame } from './loadGame';
import type { Play } from './play';
import { saveRoom, savedRoom } from './progress';
import { followSettings, loadSettings, settingsStore } from './settings';
import { Visit, type Page } from './visit';

// The game is large, and there is time to load it while the first screens are read. A visit tries again if it has to.
import('./onlineGame').catch(() => {});

const place = document.getElementById('page')!;
let visit: Visit | null = null;
/** The game that is on the page, whoever plays it. */
let play: Play | null = null;
let screen: Screen | null = null;
/** Goes up with each change of place, so that what took its time can tell that it comes too late. */
let moves = 0;
/** Nobody's focus is moved when the page has just been loaded. */
let isFirst = true;

const page: Page = {
  show(next) {
    screen = next;
    play = null;
    // Who is on the way to a friend sees the two who set out; all else is before the tower.
    place.className = location.pathname.startsWith('/r') ? 'meeting' : '';
    place.replaceChildren(next.root);
    page.setTitle(next.title.textContent);
    if (!isFirst) next.title.focus();
    isFirst = false;
  },
  showGame(game) {
    screen = null;
    play = game;
    place.className = 'playing';
    place.replaceChildren(game.overlay.root);
    page.setTitle(null);
    game.overlay.stage.focus();
    isFirst = false;
  },
  setTitle(what) {
    document.title = what && what !== words.TITLE ? `${what} - ${words.TITLE}` : words.TITLE;
  },
  goToStart() {
    history.pushState(null, '', addressOf('/'));
    route();
  },
  again: () => enter(codeInAddress()),
};

/** Capitals, as a link may have been typed. */
const codeInAddress = (): string => location.pathname.replace(/^\/r\/?|\/$/g, '').toUpperCase();

function leave(): void {
  moves++;
  if (visit) visit.leave();
  else play?.stop();
  visit = play = null;
}

/** Takes a seat in a room. */
function enter(code: string): void {
  leave();
  visit = new Visit(code, page);
}

async function makeRoom(): Promise<string | null> {
  const move = moves;
  try {
    const code = await RoomClient.create();
    if (move !== moves) return null;
    history.pushState(null, '', addressOf(`/r/${code}`));
    enter(code);
    return null;
  } catch (error) {
    return (error as Error).cause === 429 ? words.start.tooMany : words.start.noServer;
  }
}

/** A screen between two others: what is under way there comes too late. The focus goes to the button with these words. */
function show(next: Screen, at?: string): void {
  moves++;
  page.show(next);
  if (at) focusButton(next.root, at);
}

/** What the waiting room is made of, so that it is there when a room is made. */
const fetchMeeting = (): void => {
  for (const file of ['meeting', 'logo-small', 'things/frame', 'things/ring', 'things/parchment', 'things/wax', 'things/brass', 'things/sign-dull'])
    new Image().src = `${import.meta.env.BASE_URL}art/${file}.webp`;
};

const showStart = (at?: string): void =>
  show(startScreen({ play: makeRoom, oneKeyboard: () => showOneKeyboard(), settings: () => showSettings(() => showStart(words.settings.title)), way: way(), choose: (how) => history.replaceState(null, '', addressOf('/', how)) }), at);
const showSettings = (back: () => void, at?: string): void =>
  show(settingsScreen(settingsStore, { back, keys: () => showKeys(() => showSettings(back, words.settings.keys)) }), at);
const showKeys = (back: () => void): void => show(keysScreen(settingsStore, back));

function showOneKeyboard(at?: string): void {
  const hasBegun = savedRoom(played, 'here', way()) > 0;
  const anew = (): void => {
    saveRoom(played, 0, 'here', way());
    void playHere();
  };
  const go = {
    start: () => void playHere(),
    anew: hasBegun ? anew : null,
    keys: () => showKeys(() => showOneKeyboard(words.settings.keys)),
    back: () => showStart(words.start.oneKeyboard),
    way: way(),
  };
  show(oneKeyboardScreen(loadSettings().keys, shownNames(loadSettings().names), go), at);
}

/** Both heroes on this keyboard. */
async function playHere(): Promise<void> {
  leave();
  const move = moves;
  const isOver = (): boolean => move !== moves;
  const toStart = { words: words.back, press: page.goToStart };
  const fail = (): void => {
    leave();
    const { problemHere } = words.endings;
    show(messageScreen(problemHere, { words: problemHere.again, press: () => void playHere() }, toStart));
  };
  // On most computers it is there already, and this is not worth a word.
  const late = setTimeout(() => !isOver() && page.show(messageScreen({ title: words.loading }, { ...toStart, quiet: true })), 300);
  try {
    const [{ LocalGame }] = await Promise.all([import('./localGame'), loadGame()]);
    if (isOver()) return;
    const game = new LocalGame({ leave: page.goToStart, failed: fail });
    page.showGame(game);
    void game.begin();
  } catch (error) {
    if (isOver()) return;
    console.error(error);
    if ((error as Error).cause === 'picture') return showNoPicture();
    leave();
    show(messageScreen(words.endings.notLoaded, refresh, toStart));
  } finally {
    clearTimeout(late);
  }
}

/** Helps against a bad connection, and against a new version of the game: the parts of the old one are gone then. */
const refresh = { words: words.refresh, press: () => location.reload() };
const showNoPicture = (): void => show(messageScreen(words.endings.picture, refresh));

/** Shows what the address asks for. */
function route(): void {
  leave();
  if (!/^\/r(\/|$)/.test(location.pathname)) {
    history.replaceState(null, '', addressOf('/'));
    window.addEventListener('load', fetchMeeting, { once: true });
    return showStart();
  }
  const code = codeInAddress();
  if (!isRoomCode(code)) return show(messageScreen(words.endings.badLink, { words: words.back, press: page.goToStart }));
  history.replaceState(null, '', addressOf(`/r/${code}`));
  // Only who has a seat already comes in without asking: a page loaded again.
  if (RoomClient.hadSeat(code)) return enter(code);
  const showJoin = (at?: string): void =>
    show(joinScreen({ join: () => enter(code), settings: () => showSettings(() => showJoin(words.settings.title)), way: way() }), at);
  showJoin();
}

/** What Escape does: opens the menu of the game, or goes a step back. */
const back = (): void => (play ? play.back() : screen?.back?.());

/** Where there are buttons to choose from now. `isMenu`: nothing else hears the keys meanwhile. */
function choices(): { root: Element; isMenu: boolean } | null {
  if (!play) return { root: place, isMenu: true };
  const menu = place.querySelector('.menu:not([hidden])');
  if (menu) return { root: menu, isMenu: true };
  const card = place.querySelector('.card:not([hidden]):has(button)');
  return card && { root: card, isMenu: false };
}

window.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.code === 'Escape' && !e.repeat) return back();
  const way = e.code === 'ArrowDown' ? 1 : e.code === 'ArrowUp' ? -1 : 0;
  const here = choices();
  if (!way || !here?.isMenu) return;
  e.preventDefault();
  moveFocus(here.root, way);
});

new MenuPad((what, stick) => {
  const here = choices();
  if (what === 'menu') return back();
  // In play its buttons and the stick are for the hero.
  if (!here || (stick && !here.isMenu)) return;
  const at = here.root.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null;
  if (what === 'press') return at?.click();
  if (what === 'back') return here.isMenu ? back() : undefined;
  const isSlider = at instanceof HTMLInputElement && at.type === 'range';
  if (isSlider && (what === 'left' || what === 'right')) {
    if (what === 'left') at.stepDown();
    else at.stepUp();
    at.dispatchEvent(new Event('input'));
    return;
  }
  moveFocus(here.root, what === 'down' || what === 'right' ? 1 : -1);
}).listen();

// From here on every page may lead to a game.
void warmUpRtc();
listenForPress();
followSettings(({ calm }) => document.documentElement.classList.toggle('calm', calm));
window.addEventListener('popstate', route);
// Its connections were closed when it was left.
window.addEventListener('pageshow', (e) => {
  if (e.persisted) location.reload();
});
import.meta.hot?.accept(() => location.reload());
// The first page may name keys already: one that was loaded again in the lobby.
const [draws] = await Promise.all([canDraw(), learnKeyboard()]);
if (draws) route();
else showNoPicture();
