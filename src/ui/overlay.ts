import type { Pause } from '../net/session';
import { controls } from './controls';
import { announce, button as makeButton, el, setText } from './dom';
import * as words from './words';

/** What stands over the picture. Only one thing at a time, the first of these that is true. */
export type Notice =
  /**
   * The friend's browser is gone, or if not `online`, this one's connection. `left` is in ms; `otherVersion`: the friend
   * came back with another version of the game.
   */
  | { kind: 'lost'; left: number; online: boolean; otherVersion: boolean }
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

/** A snail. */
const SLOW_ICON = `<svg viewBox="0 0 32 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
  <path d="M2 21h20c4 0 6-2 6-5v-5M28 11l2-5M28 11l-3-5"/><path d="M5 21a8.2 8.2 0 1 1 15-4.5a5.3 5.3 0 0 1-10.3-1a3 3 0 0 1 5.6-1"/></svg>`;

/** The page while a game is on: the picture, a line above it and one below, and what is to be said. */
export class Overlay {
  readonly root: HTMLElement;
  /** Where the picture goes. */
  readonly stage = el('div', { className: 'stage', tabIndex: -1, ariaLabel: words.TITLE, role: 'group' });
  private readonly slow = el('span', { className: 'slow', hidden: true });
  private readonly card = el('div', { className: 'card', hidden: true });
  /** All that can be pressed, while Tab is held. */
  private readonly help: HTMLElement;
  private readonly big = el('p', { className: 'count' });
  /** Those made for the card, which may not have all of them. */
  private buttons: HTMLButtonElement[] = [];
  private shown = '';

  constructor(
    hero: 0 | 1,
    private readonly act: { again: () => void; leave: () => void },
  ) {
    const icon = el('span', { className: 'icon' });
    icon.innerHTML = SLOW_ICON;
    this.slow.append(icon, words.game.slow);
    const you = el('b', { className: words.HEROES[hero].toLowerCase() }, words.game.you(hero));
    this.help = el('div', { className: 'card help', hidden: true }, controls(hero));
    const keys = [...words.keysOf(hero), words.moreKeys].map(({ keys, does }) => el('li', {}, ...keys.map((key) => el('kbd', {}, key)), ` ${does}`));
    this.stage.append(this.card, this.help);
    this.root = el('div', { className: 'game' }, el('header', {}, you, this.slow), this.stage, el('ul', { className: 'keys' }, ...keys));
  }

  showSlow(slow: boolean): void {
    if (this.slow.hidden !== slow) return;
    this.slow.hidden = !slow;
    if (slow) announce(words.game.slow);
  }

  /** Whether there is something on the card to press. */
  get hasButtons(): boolean {
    return !this.card.hidden && this.buttons.some((b) => this.card.contains(b));
  }

  /** The keys and the gamepad, unless something else has to be said. */
  showControls(shown: boolean): void {
    this.help.hidden = !shown || this.hasButtons;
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
    const focused = card.contains(document.activeElement) ? document.activeElement!.textContent : null;
    card.hidden = notice === null;
    card.className = `card ${notice?.kind ?? ''}`;
    card.replaceChildren(...this.contents(notice));
    if (this.hasButtons) this.help.hidden = true;
    // Nor on another button, which the next Space would press.
    if (focused !== null) (this.buttons.find((b) => card.contains(b) && b.textContent === focused) ?? this.stage).focus();
  }

  private contents(notice: Notice): (Node | string)[] {
    const text = words.game;
    const strong = (line: string): HTMLElement => el('strong', {}, line);
    this.buttons = [];
    const button = (...args: Parameters<typeof makeButton>): HTMLButtonElement => {
      const made = makeButton(...args);
      this.buttons.push(made);
      return made;
    };
    const toStart = button(words.back, this.act.leave);
    switch (notice?.kind) {
      case undefined:
        return [];
      case 'lost':
        if (notice.otherVersion) {
          announce(words.lobby.otherVersion);
          return [strong(words.lobby.otherVersion), el('div', { className: 'row' }, button(words.refresh, () => location.reload(), 'main'), toStart)];
        }
        if (!notice.online) {
          announce(`${text.offline}. ${text.offlineAbout}`);
          return [strong(text.offline), el('p', {}, text.offlineAbout), toStart];
        }
        announce(`${text.lost}. ${text.lostAbout}`);
        return [strong(text.lost), el('p', {}, text.lostAbout), this.big, el('p', {}, text.seconds), toStart];
      case 'paused':
        announce(notice.left === null ? text.paused[notice.who] : text.goingOn);
        return [strong(text.paused[notice.who]), ...(notice.left === null ? [] : [this.big]), toStart];
      case 'waiting':
        announce(text.waiting);
        return [strong(text.waiting), toStart];
      case 'won': {
        announce(notice.again ? text.againWaiting : `${text.won} ${text.againAbout}`);
        const again = button(text.again, this.act.again, 'main');
        again.ariaPressed = String(notice.again);
        return [strong(text.won), el('p', {}, notice.again ? text.againWaiting : text.againAbout), el('div', { className: 'row' }, again, toStart)];
      }
      case 'notFocused':
        return [text.notFocused];
    }
  }
}
