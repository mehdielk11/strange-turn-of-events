import type { RoomState } from '../net/roomClient';
import { USUAL_NAMES, type Names } from '../net/names';
import { WAYS, type Way } from '../sim/world';
import { controls } from './controls';
import { announce, button, el, heading, setText } from './dom';
import type { KeySets } from '../input/keys';
import { icon } from './icons';
import * as words from './words';

/** What fills the page in place of the game. The focus goes to its heading. */
export type Screen = {
  root: HTMLElement;
  title: HTMLElement;
  /** Where Escape leads, if there is a way back that loses nothing. */
  back?: () => void;
};

/** For how long a player waits for a friend who is there but not ready before being told what may be the reason. */
const PATIENCE_MS = 20_000;

/** A picture that says nothing which the words don't. */
const picture = (file: string): HTMLImageElement => el('img', { src: `${import.meta.env.BASE_URL}art/${file}.webp`, alt: '' });

/** The game's name in painted letters, with the words themselves for who can't see them. */
const lettering = (file: string): Node[] => [picture(file), el('span', { className: 'unseen' }, words.TITLE)];

/** A button with a drawing, and a line on what it leads to. */
const choice = (drawing: Parameters<typeof icon>[0], name: HTMLElement, about: string, press: () => void, className = ''): HTMLButtonElement => {
  const made = button('', press, className);
  made.append(icon(drawing), el('span', { className: 'text' }, name, ...(about ? [el('small', {}, about)] : [])));
  return made;
};

const star = (): HTMLElement => el('div', { className: 'star', ariaHidden: 'true' }, '✦');

/** For who opens a link on a phone. Elsewhere it is not shown. */
const needsKeys = (): HTMLElement => el('p', { className: 'needs-keys' }, words.start.needsKeys);

/** The ways to play, one of which is chosen. */
function wayPicker(chosen: Way, choose: (way: Way) => void): HTMLElement {
  const about = el('p', { className: 'hint', id: 'way-about' });
  const buttons = WAYS.map((way) => {
    const made = button('', () => {
      choose(way);
      show(way);
    });
    made.append(el('span', { className: 'ring' }, icon(way)), el('span', {}, words.ways[way].name));
    return made;
  });
  const show = (now: Way): void => {
    WAYS.forEach((way, i) => (buttons[i].ariaPressed = String(way === now)));
    setText(about, words.ways[now].about);
  };
  show(chosen);
  return el('div', { className: 'ways', role: 'group', ariaLabel: words.wayTitle }, el('b', {}, words.wayTitle), el('div', { className: 'row' }, ...buttons), about);
}

/** The first page. `play` gives the words for what went wrong, if it did. */
export function startScreen(go: { play: () => Promise<string | null>; oneKeyboard: () => void; settings: () => void; way: Way; choose: (way: Way) => void }): Screen {
  const title = el('h1', { tabIndex: -1, className: 'lettering' }, ...lettering('logo'));
  const problem = el('p', { className: 'problem' });
  const name = el('b', {}, words.start.play);
  const play = choice('friends', name, words.start.playAbout, async () => {
    if (play.ariaDisabled === 'true') return;
    play.ariaDisabled = 'true';
    setText(name, words.start.making);
    setText(problem, '');
    const wrong = await go.play();
    if (wrong === null) return;
    play.ariaDisabled = 'false';
    setText(name, words.start.play);
    setText(problem, wrong);
    announce(wrong);
  }, 'main');
  play.append(icon('arrow'));
  play.dataset.first = '';
  const root = el(
    'div',
    { className: 'start' },
    title,
    el('p', { className: 'about' }, words.start.about),
    wayPicker(go.way, go.choose),
    play,
    problem,
    star(),
    el(
      'div',
      { className: 'others' },
      choice('keyboard', el('b', {}, words.start.oneKeyboard), words.start.oneKeyboardAbout, go.oneKeyboard),
      choice('settings', el('b', {}, words.settings.title), '', go.settings),
    ),
    needsKeys(),
  );
  return { root, title };
}

/** What a link leads to. Only pressing Join takes a seat, as chat programs open links by themselves. */
export function joinScreen(go: { join: () => void; settings: () => void; way: Way }): Screen {
  const title = heading(words.join.title);
  const root = el(
    'div',
    { className: 'start join' },
    el('p', { className: 'lettering' }, ...lettering('logo-small')),
    title,
    el('p', { className: 'about' }, words.start.about),
    el('p', { className: 'about' }, words.wayIs(go.way)),
    star(),
    button(words.join.join, go.join, 'main'),
    el('div', { className: 'others' }, choice('settings', el('b', {}, words.settings.title), '', go.settings)),
    needsKeys(),
  );
  return { root, title };
}

/** A few words, and what can be done next: the first is the most likely, unless it is `quiet`. */
export function messageScreen(
  message: { title: string; about?: string },
  ...choices: { words: string; press: () => void; quiet?: boolean }[]
): Screen {
  const title = heading(message.title);
  const root = el('div', { className: 'panel message' }, title);
  if (message.about) {
    const about = el('p', { id: 'message-about' }, message.about);
    title.setAttribute('aria-describedby', about.id);
    root.append(about);
  }
  const buttons = choices.map((choice, i) => button(choice.words, choice.press, i === 0 && !choice.quiet ? 'main' : ''));
  if (buttons.length > 0) root.append(el('div', { className: 'row' }, ...buttons));
  return { root, title };
}

/** How the last game ended, if it was the friend who ended it: 'lost' until the friend is heard of again. */
export type Parting = 'left' | 'lost' | null;

/** The state of the lobby in one line, from the point of view of the player who sees it. */
export function lobbyStatus({ online, seat, seats }: Pick<RoomState, 'online' | 'seat' | 'seats'>, parting: Parting): string {
  const [me, friend] = [seats![seat!], seats![1 - seat!]];
  if (!online) return words.lobby.noServer;
  // The server may still take a computer that sleeps for a friend who is there.
  if (parting === 'lost') return words.lobby.friendLost;
  if (!friend.taken) return words.lobby.noFriend;
  if (!friend.online) return words.lobby.friendDropped;
  if (me.hero === null) return words.lobby.chooseHero;
  if (!me.ready) return friend.ready ? words.lobby.friendIsReady : words.lobby.pressReady;
  return words.lobby.friendNotReady;
}

export type LobbyActions = {
  /** Null lets go of the hero. */
  choose(hero: 0 | 1 | null): void;
  ready(ready: boolean): void;
  leave(): void;
  /** Whether a room beyond the first is kept here. The game begins in the earlier one of what both have. */
  hasBegun(): boolean;
  anew(): void;
};

/** Where two players find each other, choose heroes and get ready. It is changed in place, so that nobody loses the focus. */
export class Lobby implements Screen {
  readonly root: HTMLElement;
  readonly title = heading('');
  private readonly note = el('p', { className: 'note', hidden: true });
  private readonly refresh = button(words.refresh, () => location.reload());
  private readonly invitation: HTMLElement;
  private readonly heroes: { choose: HTMLButtonElement; who: HTMLElement }[];
  /** The chain between the two. */
  private readonly tie = el('span', { className: 'tie', ariaHidden: 'true' }, icon('chain'));
  private readonly ready: HTMLButtonElement;
  private readonly keys: HTMLElement;
  private readonly showKeys: HTMLButtonElement;
  private readonly hint = el('p', { className: 'hint', id: 'ready-hint' });
  private readonly progress = el('p', { className: 'hint' });
  private readonly anew: HTMLButtonElement;
  private readonly hasBegun: () => boolean;
  private state!: RoomState;
  private patience: ReturnType<typeof setTimeout> | undefined;

  constructor(link: string, act: LobbyActions, keys?: KeySets, names: Names = USUAL_NAMES, way: Way = WAYS[0]) {
    this.invitation = invitation(link);
    this.heroes = ([0, 1] as const).map((hero) => {
      const who = el('span', { className: 'who' });
      const choose = button('', () => {
        const mine = this.me.hero === hero;
        if (this.can(hero)) act.choose(mine ? null : hero);
      });
      choose.className = `hero ${words.HEROES[hero]}`;
      choose.append(
        el('span', { className: 'portrait' }, picture(words.HEROES[hero])),
        el('span', { className: 'about' }, el('b', {}, names[hero]), ' ', el('span', {}, words.lobby.skills[hero])),
        ' ',
        who,
      );
      return { choose, who };
    });
    this.ready = button(words.lobby.ready, () => this.canBeReady && act.ready(!this.me.ready), 'main');
    this.ready.setAttribute('aria-describedby', this.hint.id);
    this.anew = button(words.lobby.anew, () => {
      act.anew();
      setText(this.progress, words.lobby.isAnew);
      announce(words.lobby.isAnew);
      this.ready.focus();
      this.anew.hidden = true;
    });
    this.hasBegun = act.hasBegun;
    const heroes = el('div', { className: 'heroes', role: 'group', ariaLabel: words.lobby.heroes }, this.heroes[0].choose, this.tie, this.heroes[1].choose);
    this.keys = el('section', { className: 'panel', id: 'lobby-keys', ariaLabel: words.controls.title, hidden: true }, controls(null, keys), button(words.settings.done, () => this.openKeys(false)));
    this.showKeys = button(words.controls.title, () => this.openKeys(Boolean(this.keys.hidden)));
    this.showKeys.ariaExpanded = 'false';
    this.showKeys.setAttribute('aria-controls', this.keys.id);
    this.root = el(
      'div',
      { className: 'lobby' },
      el('p', { className: 'lettering' }, ...lettering('logo-small')),
      this.note,
      this.refresh,
      this.title,
      star(),
      this.invitation,
      heroes,
      this.ready,
      this.hint,
      el('div', { className: 'progress' }, this.progress, this.anew),
      el('p', { className: 'hint way' }, words.wayIs(way)),
      el('div', { className: 'row' }, this.showKeys, button(words.back, act.leave)),
      this.keys,
    );
  }

  update(state: RoomState, parting: Parting): void {
    this.state = state;
    const { me, friend } = this;
    const status = lobbyStatus(state, parting);
    if (this.title.textContent !== status) {
      setText(this.title, status);
      announce(status);
    }

    const note = state.why === 'version' ? words.lobby.otherVersion : parting === 'left' && !friend.taken ? words.lobby.friendLeft : '';
    if (note && this.note.textContent !== note) announce(`${note} ${status}`);
    setText(this.note, note);
    this.note.hidden = !note;
    this.refresh.hidden = state.why !== 'version';

    // What had the focus is about to go.
    const isHere = friend.taken && parting !== 'lost';
    if (isHere && this.invitation.contains(document.activeElement)) this.title.focus();
    this.invitation.hidden = isHere;

    this.anew.hidden = !this.hasBegun();
    // Who has pressed the button goes on reading what it did.
    if (!this.anew.hidden || this.progress.textContent === words.lobby.goesOn) setText(this.progress, this.anew.hidden ? '' : words.lobby.goesOn);

    this.heroes.forEach(({ choose, who }, hero) => {
      const owner = me.hero === hero ? 'yours' : friend.hero === hero ? 'friends' : 'free';
      setText(who, words.lobby[owner]);
      choose.dataset.owner = owner;
      choose.ariaPressed = String(owner === 'yours');
      choose.ariaDisabled = String(!this.can(hero as 0 | 1));
    });
    this.tie.dataset.closed = String(me.hero !== null && friend.hero !== null);
    this.ready.ariaPressed = String(me.ready);
    this.ready.ariaDisabled = String(!this.canBeReady);

    const waiting = me.ready && friend.online && isHere;
    if (!waiting) this.stop();
    if (waiting && this.patience === undefined) this.patience = setTimeout(() => this.showHint(words.lobby.notReadyYet), PATIENCE_MS);
    if (!waiting) this.showHint(me.hero === null ? words.lobby.heroFirst : '');
  }

  /** What Escape does. Leaving the room by it would be too easy. */
  back(): void {
    if (!this.keys.hidden) this.openKeys(false);
  }

  private openKeys(open: boolean): void {
    this.keys.hidden = !open;
    this.showKeys.ariaExpanded = String(open);
    if (!open) this.showKeys.focus();
  }

  /** To be called when it is not shown any more. `update` begins anew. */
  stop(): void {
    clearTimeout(this.patience);
    this.patience = undefined;
  }

  private get me() {
    return this.state.seats![this.state.seat!];
  }

  private get friend() {
    return this.state.seats![1 - this.state.seat!];
  }

  private get canBeReady(): boolean {
    return this.state.online && this.me.hero !== null;
  }

  private can(hero: 0 | 1): boolean {
    return this.state.online && this.friend.hero !== hero;
  }

  private showHint(hint: string): void {
    setText(this.hint, hint);
    if (hint === words.lobby.notReadyYet) announce(hint);
  }
}

/** The link, to be copied or, where the browser does not allow that, selected. */
function invitation(link: string): HTMLElement {
  const field = el('input', { readOnly: true, value: link, id: 'link', spellcheck: false });
  field.addEventListener('focus', () => field.select());
  const result = el('p', { className: 'hint' });
  const copy = button(words.lobby.copy, async () => {
    let said = words.lobby.copied;
    try {
      // Not there at all on a page that came over plain http from another computer.
      await navigator.clipboard.writeText(link);
    } catch {
      field.focus();
      field.select();
      said = words.lobby.notCopied(/Mac/.test(navigator.platform) ? 'Cmd' : 'Ctrl');
    }
    setText(result, said);
    announce(said);
  }, 'main');
  return el(
    'div',
    { className: 'invitation' },
    el('div', { className: 'pill' }, icon('send'), el('div', {}, el('label', { htmlFor: field.id }, words.lobby.link), field), copy),
    result,
  );
}
