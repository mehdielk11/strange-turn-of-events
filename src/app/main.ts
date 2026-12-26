/// <reference types="vite/client" />
import { isRoomCode } from '../../server/protocol';
import { RoomClient } from '../net/roomClient';
import { warmUpRtc } from '../net/rtcLink';
import { joinScreen, messageScreen, startScreen, type Screen } from '../ui/lobby';
import * as words from '../ui/words';
import type { OnlineGame } from './onlineGame';
import { loadSettings, saveSettings } from './settings';
import type { Page, Visit } from './visit';

/** The game with its physics is large. The first screens do not wait for it. */
const loading = import('./visit');
loading.catch(() => {});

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
  again: () => void enter(codeInAddress()),
};

/** Capitals, as a link may have been typed. */
const codeInAddress = (): string => location.pathname.replace(/^\/r\/?|\/$/g, '').toUpperCase();

function leave(): void {
  moves++;
  visit?.leave();
  visit = null;
}

/** Takes a seat in a room. */
async function enter(code: string): Promise<void> {
  leave();
  const move = moves;
  page.show(messageScreen({ title: words.joining }));
  try {
    const { Visit } = await loading;
    if (move === moves) visit = new Visit(code, page);
  } catch (error) {
    console.error(error);
    if (move === moves) page.show(messageScreen(words.endings.server, { words: words.refresh, press: () => location.reload() }));
  }
}

async function makeRoom(): Promise<string | null> {
  const move = moves;
  try {
    const code = await RoomClient.create();
    if (move !== moves) return null;
    history.pushState(null, '', `/r/${code}`);
    void enter(code);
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
  if (RoomClient.hadSeat(code)) void enter(code);
  else show(joinScreen(loadSettings(), saveSettings, () => void enter(code)));
}

// From here on every page may lead to a game.
void warmUpRtc();
window.addEventListener('popstate', route);
// Its connections were closed when it was left.
window.addEventListener('pageshow', (e) => {
  if (e.persisted) location.reload();
});
import.meta.hot?.accept(() => location.reload());
route();
