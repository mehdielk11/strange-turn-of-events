import type { Pause } from '../net/session';
import { announce, button, el, setText } from './dom';
import * as words from './words';

/** What stands over the picture. Only one thing at a time, the first of these that is true. */
export type Notice =
  /** The friend's browser is gone. `left` is in ms; `otherVersion`: it came back with another version of the game. */
  | { kind: 'lost'; left: number; otherVersion: boolean }
  /** `left` is in ms, and null while somebody is still away. */
  | { kind: 'paused'; who: 'me' | 'friend'; left: number | null }
  | { kind: 'waiting' }
  /** `again`: this player has asked for another game. */
  | { kind: 'won'; again: boolean }
  | { kind: 'notFocused' }
  | null;

/** Remembers who made the game pause, for the time in which it counts down and both are back. */
export class PausedBy {
  private who: 'me' | 'friend' | null = null;

  /** Call every frame, and whenever the pause changes. */
  see(pause: Pause | null): 'me' | 'friend' {
    if (!pause) this.who = null;
    else if (pause.mine) this.who = 'me';
    else if (pause.theirs) this.who = 'friend';
    // It was too short to hear of.
    else this.who ??= 'friend';
    return this.who ?? 'friend';
  }
}

const SLOW_ICON = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round">
  <path d="M2.5 9a14 14 0 0 1 19 0M6 13a9 9 0 0 1 12 0"/><circle cx="12" cy="18" r="1.2" fill="currentColor"/><path d="M4 21 20 3"/></svg>`;

/** The page while a game is on: the picture, a line above it and one below, and what is to be said. */
export class Overlay {
  readonly root: HTMLElement;
  /** Where the picture goes. */
  readonly stage = el('div', { className: 'stage', tabIndex: -1, ariaLabel: words.TITLE, role: 'group' });
  private readonly slow = el('span', { className: 'slow', role: 'img', ariaLabel: words.game.slow, title: words.game.slow, hidden: true });
  private readonly card = el('div', { className: 'card', hidden: true });
  private readonly big = el('p', { className: 'count' });
  private shown = '';

  constructor(
    hero: 0 | 1,
    private readonly act: { again: () => void; leave: () => void },
  ) {
    this.slow.innerHTML = SLOW_ICON;
    const you = el('b', { className: words.HEROES[hero].toLowerCase() }, words.game.you(hero));
    const keys = words.keysOf(hero).map(({ keys, does }) => el('li', {}, ...keys.map((key) => el('kbd', {}, key)), ` ${does}`));
    this.stage.append(this.card);
    this.root = el('div', { className: 'game' }, el('header', {}, you, this.slow), this.stage, el('ul', { className: 'keys' }, ...keys));
  }

  showSlow(slow: boolean): void {
    if (this.slow.hidden !== slow) return;
    this.slow.hidden = !slow;
    if (slow) announce(words.game.slow);
  }

  /** Call every frame. */
  show(notice: Notice): void {
    const key = notice === null ? '' : 'left' in notice ? JSON.stringify({ ...notice, left: notice.left !== null }) : JSON.stringify(notice);
    if (key !== this.shown) {
      this.shown = key;
      this.fill(notice);
    }
    if (notice && 'left' in notice && notice.left !== null) setText(this.big, String(Math.max(0, Math.ceil(notice.left / 1000))));
  }

  private fill(notice: Notice): void {
    const { card } = this;
    // Not on none: whoever plays by keyboard would have to look for it.
    const hadFocus = card.contains(document.activeElement);
    card.hidden = notice === null;
    card.className = `card ${notice?.kind ?? ''}`;
    card.replaceChildren(...this.contents(notice));
    if (hadFocus) (card.querySelector('button') ?? this.stage).focus();
  }

  private contents(notice: Notice): (Node | string)[] {
    const text = words.game;
    const strong = (line: string): HTMLElement => el('strong', {}, line);
    switch (notice?.kind) {
      case undefined:
        return [];
      case 'lost':
        if (notice.otherVersion) {
          announce(words.lobby.otherVersion);
          return [strong(words.lobby.otherVersion), button(words.refresh, () => location.reload())];
        }
        announce(`${text.lost}. ${text.lostAbout}`);
        return [strong(text.lost), el('p', {}, text.lostAbout), this.big, el('p', {}, text.seconds), button(words.back, this.act.leave)];
      case 'paused':
        announce(notice.left === null ? text.paused[notice.who] : text.goingOn);
        return [strong(text.paused[notice.who]), ...(notice.left === null ? [] : [this.big])];
      case 'waiting':
        return [strong(text.waiting)];
      case 'won': {
        announce(notice.again ? text.againWaiting : `${text.won} ${text.againAbout}`);
        const again = button(text.again, this.act.again, 'main');
        again.ariaPressed = String(notice.again);
        return [strong(text.won), el('p', {}, notice.again ? text.againWaiting : text.againAbout), again];
      }
      case 'notFocused':
        return [text.notFocused];
    }
  }
}
