/// <reference types="vite/client" />
import { isRoomCode } from '../../server/protocol';
import { listenForPress } from '../audio/engine';
import { RoomClient } from '../net/roomClient';
import { warmUpRtc } from '../net/rtcLink';
import { joinScreen, messageScreen, startScreen, type Screen } from '../ui/lobby';
import * as words from '../ui/words';
import type { OnlineGame } from './onlineGame';
import { loadSettings, saveSettings } from './settings';
import { Visit, type Page } from './visit';

// The game is large, and there is time to load it while the first screens are read. A visit tries again if it has to.
import('./onlineGame').catch(() => {});

const place = document.getElementById('page')!;
let visit: Visit | null = null;
/** Goes up with each change of place, so that what took its time can tell that it comes too late. */
let moves = 0;
/** Nobody's focus is moved when the page has just been loaded. */
let isFirst = true;

const page: Page = {
  show(screen) {
    place.className = '';
    place.replaceChildren(screen.root);
    page.setTitle(screen.title.textContent);
    if (!isFirst) screen.title.focus();
    isFirst = false;
  },
  showGame(game: OnlineGame) {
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
    history.pushState(null, '', '/');
    route();
  },
  again: () => enter(codeInAddress()),
};

/** Capitals, as a link may have been typed. */
const codeInAddress = (): string => location.pathname.replace(/^\/r\/?|\/$/g, '').toUpperCase();

function leave(): void {
  moves++;
  visit?.leave();
  visit = null;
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
    history.pushState(null, '', `/r/${code}`);
    enter(code);
    return null;
  } catch (error) {
    return (error as Error).cause === 429 ? words.start.tooMany : words.start.noServer;
  }
}

/** Shows what the address asks for. */
function route(): void {
  leave();
  const show = (screen: Screen): void => page.show(screen);
  if (!/^\/r(\/|$)/.test(location.pathname)) {
    history.replaceState(null, '', '/');
    return show(startScreen(loadSettings(), saveSettings, makeRoom));
  }
  const code = codeInAddress();
  if (!isRoomCode(code)) return show(messageScreen(words.endings.badLink, { words: words.back, press: page.goToStart }));
  history.replaceState(null, '', `/r/${code}`);
  // Only who has a seat already comes in without asking: a page loaded again.
  if (RoomClient.hadSeat(code)) enter(code);
  else show(joinScreen(loadSettings(), saveSettings, () => enter(code)));
}

// From here on every page may lead to a game.
void warmUpRtc();
listenForPress();
window.addEventListener('popstate', route);
// Its connections were closed when it was left.
window.addEventListener('pageshow', (e) => {
  if (e.persisted) location.reload();
});
import.meta.hot?.accept(() => location.reload());
route();
