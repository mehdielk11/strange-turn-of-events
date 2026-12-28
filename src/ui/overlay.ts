import type { Tale } from '../app/story';
import { DEFAULT_KEYS, type KeySets } from '../input/keys';
import type { Pause } from '../net/session';
import { USUAL_NAMES, type Names } from '../net/names';
import type { Way } from '../sim/world';
import { caps, controls, sharedControls, sharedKeys } from './controls';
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
  /** `again`: this player has asked for another game. `tale`: what there is to tell of this one, and `climb`: of all so far. */
  | { kind: 'won'; again: boolean; tale?: Tale; climb?: { way: Way; best: number | null; isRecord: boolean; bells: number; allBells: number } }
  /** One of them wants to start the room again, which takes both. */
  | { kind: 'asking'; who: 'me' | 'friend' }
  | { kind: 'notFocused' }
  | null;

/** What is seen of the climb while it goes on, heights in metres. `lanterns`: how many are left; null where there are none. */
export type Climb = { height: number; best: number; top: number; lanterns: number | null; hasLit: boolean; bells: number; allBells: number };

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

/** The chain at rest, and a small leaf that comes out of one of its links. Drawn once: links that alternate, along a curve. */
const CHAIN_WITH_LEAF = (() => {
  const at = (t: number): [number, number] => [20 + 440 * t, 14 + 4 * 46 * t * (1 - t)];
  const links = Array.from({ length: 19 }, (_, i) => {
    const [[x, y], [x2, y2]] = [at(i / 19), at((i + 1) / 19)];
    const turn = (Math.atan2(y2 - y, x2 - x) * 180) / Math.PI;
    const shape = i % 2 === 0 ? '<rect x="-15" y="-6.5" width="30" height="13" rx="6.5" fill="none" stroke-width="4"/>' : '<path d="M-13 0H13" stroke-width="5"/>';
    return `<g transform="translate(${(x + x2) / 2} ${(y + y2) / 2}) rotate(${turn})">${shape}</g>`;
  });
  return `<svg viewBox="0 0 480 84" aria-hidden="true"><g stroke="#e8d5ae" stroke-linecap="round">${links.join('')}</g>
    <g transform="translate(296 53)"><g class="leaf"><path d="M0 0C-2-10 1-18 6-24" fill="none" stroke="#7fae5a" stroke-width="3" stroke-linecap="round"/>
    <path d="M6-24C4-40 16-50 32-50 32-34 22-24 6-24Z" fill="#9ccc6e" stroke="#2c4422" stroke-width="2"/><path d="M8-26 25-44" stroke="#4f7a38" stroke-width="1.6"/>
    <path d="M2-13C-6-22-16-22-23-17-17-9-8-7 2-13Z" fill="#84b85c" stroke="#2c4422" stroke-width="2"/></g></g></svg>`;
})();

/** The page while a game is on: the picture, a line above it and one below, and what is to be said. */
export class Overlay {
  readonly root: HTMLElement;
  /** Where the picture goes. */
  readonly stage = el('div', { className: 'stage', tabIndex: -1, ariaLabel: words.TITLE, role: 'group' });
  private readonly slow = el('span', { className: 'slow', hidden: true });
  private readonly card = el('div', { className: 'card', hidden: true });
  /** All that can be pressed, while Tab is held. */
  private readonly help = el('div', { className: 'card help', hidden: true });
  /** The keys, below the picture. */
  private readonly keys = el('div', { className: 'keys' });
  private readonly big = el('p', { className: 'count' });
  /** Beside the picture's edge: the tower from the bottom to the top, with where they are and where they have been. */
  private readonly now = el('b', { className: 'now' });
  private readonly mark = el('i', { className: 'mark' });
  private readonly tower = el('div', { className: 'height', ariaHidden: 'true', hidden: true }, this.mark, this.now);
  private readonly best = el('span', {});
  private readonly lanterns = el('span', { className: 'lanterns' });
  private readonly bells = el('span', {});
  private climbShown = '';
  /** Those made for the card, which may not have all of them. */
  private buttons: HTMLButtonElement[] = [];
  private readonly you: HTMLElement;
  private names: Names = USUAL_NAMES;
  private shown = '';

  /** Without a hero both players are at this computer. */
  constructor(
    private readonly hero: 0 | 1 | null,
    private readonly act: { again: () => void; leave: () => void; menu?: () => void },
    private sets: KeySets = DEFAULT_KEYS,
  ) {
    const icon = el('span', { className: 'icon' });
    icon.innerHTML = SLOW_ICON;
    this.slow.append(icon, words.game.slow);
    this.you = el('b', { className: hero === null ? '' : words.HEROES[hero] });
    const menu = makeButton(words.game.menu, () => act.menu?.(), 'openMenu');
    menu.append(' ', ...caps(['Esc']));
    this.setNames(this.names);
    this.stage.append(this.tower, this.card, this.help);
    const climb = el('div', { className: 'climb' }, this.best, this.lanterns, this.bells);
    this.root = el('div', { className: 'game' }, el('header', {}, this.you, climb, this.slow, menu), this.stage, this.keys);
  }

  /** What is pressed, as the player has it. */
  setKeys(keys: KeySets): void {
    const { hero, names } = this;
    this.sets = keys;
    const list = (controls: words.Control[], name = '', className = ''): HTMLElement =>
      el('ul', { className }, ...(name ? [el('li', {}, el('b', {}, name))] : []), ...controls.map(({ keys, short }) => el('li', {}, ...caps(keys), ` ${short}`)));
    this.help.replaceChildren(hero === null ? sharedControls(keys, names) : controls(hero, keys));
    this.keys.replaceChildren(
      ...(hero === null
        ? [list(sharedKeys(0, keys), names[0], words.HEROES[0]), list(sharedKeys(1, keys), names[1], words.HEROES[1])]
        : [list([...words.keysOf(hero, keys.own), words.moreKeys])]),
    );
  }

  /** What the heroes are called, by both players. */
  setNames(names: Names): void {
    const { hero } = this;
    this.names = names;
    setText(this.you, hero === null ? words.game.both(names) : words.game.you(names[hero]));
    this.setKeys(this.sets);
    // The ending tells of them: it is made anew with the next frame.
    if (this.shown !== '') this.shown = 'renamed';
  }

  showSlow(slow: boolean): void {
    if (this.slow.hidden !== slow) return;
    this.slow.hidden = !slow;
    if (slow) announce(words.game.slow);
  }

  /** Call every frame. */
  showClimb(climb: Climb): void {
    const key = JSON.stringify(climb);
    if (key === this.climbShown) return;
    this.climbShown = key;
    const { height, best, top, lanterns, hasLit, bells, allBells } = climb;
    const text = words.climb;
    this.tower.hidden = false;
    setText(this.now, text.metres(height));
    this.now.style.bottom = `${(100 * height) / top}%`;
    this.mark.style.bottom = `${(100 * best) / top}%`;
    setText(this.best, text.best(best));
    setText(this.lanterns, lanterns === null ? '' : `${text.lanterns(lanterns)}${lanterns > 0 && !hasLit ? `. ${text.toLight}` : ''}`);
    setText(this.bells, text.bells(bells, allBells));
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
        const isAlone = this.hero === null;
        const { tale, climb } = notice;
        const told = tale && words.endingOf(tale, this.names);
        announce(notice.again && !isAlone ? text.againWaiting : `${text.won} ${told ? `${told.dragged} ${told.verdict}` : ''} ${isAlone ? '' : text.againAbout}`);
        const again = button(text.again, this.act.again, 'main');
        again.ariaPressed = String(notice.again);
        const line = (name: string, what: string): HTMLElement => el('div', {}, el('dt', {}, name), el('dd', {}, what));
        const ofClimb = ({ way, best, isRecord, bells, allBells }: NonNullable<typeof climb>): HTMLElement[] => [
          line(text.way, words.ways[way].name),
          ...(best === null ? [] : [line(text.best, isRecord ? text.isRecord : words.clock(best))]),
          line(text.bells, bells === allBells ? text.allBells(allBells) : text.someBells(bells, allBells)),
        ];
        const chain = el('div', { className: 'chain' });
        chain.innerHTML = CHAIN_WITH_LEAF;
        return [
          el(
            'div',
            { className: 'panel ending' },
            chain,
            strong(text.won),
            ...(tale && told
              ? [el('dl', {}, line(text.time, words.clock(tale.seconds)), line(text.falls, told.falls), line(text.drags, told.dragged), ...(climb ? ofClimb(climb) : [])), el('p', { className: 'verdict' }, told.verdict)]
              : []),
            el('div', { className: 'row' }, again, toStart),
            ...(isAlone ? [] : [el('p', { className: 'hint' }, notice.again ? text.againWaiting : text.againAbout)]),
          ),
        ];
      }
      case 'asking':
        announce(text.asking[notice.who]);
        return [text.asking[notice.who]];
      case 'notFocused':
        return [text.notFocused];
    }
  }
}
