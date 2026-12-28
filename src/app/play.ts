import { Keyboard } from '../input/keyboard';
import type { KeyMap, KeySets } from '../input/keys';
import type { Link } from '../net/link';
import type { Session } from '../net/session';
import { agreedNames, NOT_NAMED, shownNames, type Names } from '../net/names';
import { Btn, type Buttons } from '../sim/buttons';
import type { WorldView } from '../sim/world';
import { Best, bellsIn, heightIn, topOf } from './best';
import { played, way } from './chapter';
import { Menu } from '../ui/menu';
import { Overlay, type Notice } from '../ui/overlay';
import { keysScreen, settingsScreen } from '../ui/settings';
import { now } from './clock';
import { Game } from './game';
import { saveRoom, savedRoom } from './progress';
import type { Mode } from './keep';
import { followSettings, loadSettings, settingsStore } from './settings';
import { Story, type Tale } from './story';

/** For how long a player asks to start the room again. Both have to at the same time. */
const ASKS_MS = 10_000;
/** For how long the friend has to hold the key before it is a question. When both start again, one lets go a little later. */
const ASKED_MS = 300;

/** Where a game leads when it is over. */
export type PlayActions = { leave: () => void; failed: () => void };

/** A game on the page, whoever plays it: the picture with what stands round it, the menu, progress and the ending. */
export abstract class Play {
  readonly overlay: Overlay;
  protected game: Game | undefined;
  protected readonly keyboard: Keyboard;
  protected readonly playing = new AbortController();
  protected readonly menu: Menu;
  /**
   * Whether the player wants to play again after the end. It holds down the key for that, as both have to. So the worlds
   * begin again in the same tick, like with anything else that is pressed.
   */
  protected again = false;
  /** The room is to start again: until when that is asked for, and how often it has been so far. */
  private asks: { until: number; fails: number } | null = null;
  /** Since when the friend has been holding the key for it. */
  private askedSince: number | null = null;
  /** Whether the partner has held Reset since the last game was over. */
  private stillHolds = false;
  /** The room that both have come to, as the session last had it. */
  private reached: Session['reached'] | null = null;
  /** Whether the last room was finished, for certain, and no new start was made since. */
  private finished = false;
  private readonly mode: Mode;
  /** How this is played. A friend who comes by a link has the same. */
  private readonly way = way();
  private readonly story: Story;
  private readonly best: Best;
  /** Whether they were faster than ever before. */
  private isRecord = false;
  /** As it was at the end. */
  private tale: Tale | undefined;
  private readonly failed: () => void;
  private readonly unfollow: () => void;
  /** What this player calls the heroes, and what the friend does. */
  private mine = NOT_NAMED;
  private theirs = NOT_NAMED;

  /** Without a hero both players are at this computer. */
  constructor(
    private readonly hero: 0 | 1 | null,
    private readonly mapOf: (keys: KeySets) => KeyMap,
    act: PlayActions,
    acts: Record<string, () => void> = {},
  ) {
    this.failed = act.failed;
    this.mode = hero === null ? 'here' : 'online';
    this.story = new Story(played, this.mode, this.way);
    this.best = new Best(played, this.mode, this.way);
    this.overlay = new Overlay(hero, { again: () => (this.again = !this.again), leave: act.leave, menu: () => this.menu.open() });
    this.keyboard = new Keyboard(window, undefined, acts);
    const { overlay } = this;
    this.menu = new Menu([...overlay.root.children] as HTMLElement[], hero !== null, {
      opened: (isOpen) => this.menuOpened(isOpen),
      canRestart: () => !this.finished,
      restart: () => this.restart(),
      leave: act.leave,
      settings: (back, keys) => settingsScreen(settingsStore, { back, keys }, hero !== null),
      keys: (back) => keysScreen(settingsStore, back),
    });
    overlay.root.append(this.menu.root);
    this.unfollow = followSettings(({ keys, calm, names }) => {
      this.keyboard.keys = this.mapOf(keys);
      overlay.setKeys(keys);
      if (this.game) this.game.calm = calm;
      if (names[0] === this.mine[0] && names[1] === this.mine[1]) return;
      this.mine = names;
      this.showNames();
      this.game?.tellNames();
    });
  }

  private showNames(): void {
    const names = shownNames(this.hero === null ? this.mine : agreedNames(this.mine, this.theirs, this.hero));
    this.overlay.setNames(names);
    if (this.game) this.game.names = names;
  }

  /** What a hero's player holds down at the moment. */
  protected abstract held(hero: 0 | 1): Buttons;
  /** What this kind of game has to say, first of all else. */
  protected abstract notice(): Notice;
  protected menuOpened(isOpen: boolean): void {
    this.keyboard.turn(!isOpen);
    if (!isOpen) this.overlay.stage.focus();
  }
  /** Each frame, once it is drawn. */
  protected drawn(_time: number): void {}

  /** To be called once the overlay is in the page. `link` is null if both are at this computer. */
  protected async start(link: Link | null): Promise<void> {
    const { signal } = this.playing;
    try {
      const { rooms } = played;
      const scene = await Game.prepare(this.overlay.stage, rooms, signal);
      if (!scene) return;
      this.game = new Game({
        scene,
        rooms,
        // After a lost connection too: both have saved the room that they were in, or a later one.
        start: savedRoom(played, this.mode, this.way),
        way: this.way,
        story: this.story,
        names: {
          mine: () => this.mine,
          theirs: (names: Names) => {
            this.theirs = names;
            this.showNames();
          },
        },
        link,
        player: this.hero ?? 0,
        buttons: (hero) => (this.menu.isOpen ? 0 : this.held(hero)) | (this.again || this.asks ? Btn.Reset : 0),
        drawn: (time) => this.look(time),
        failed: this.failed,
      });
    } catch (error) {
      // Another game may have taken its place.
      if (signal.aborted) return;
      console.error(error);
      return this.failed();
    }
    const { game, overlay, story } = this;
    game.calm = loadSettings().calm;
    this.showNames();
    game.news.watchers.push((sure) => story.see(sure));
    game.news.listeners.push((event) => {
      if (event.t === 'fall' || event.t === 'plunge') story.fell();
      if (event.t === 'chime') this.best.find(event.room, event.n);
    });
    // What was reached counts only where somebody stands.
    game.news.watchers.push((sure) => sure.heroes.some((h) => h.grounded) && this.best.reach(heightIn(played.rooms[sure.room], { heroes: sure.heroes.filter((h) => h.grounded) })));
    const seen = (): void => game.attempt(() => this.seen());
    document.addEventListener('visibilitychange', seen, { signal });
    seen();
    // A page that is loaded again, or closed, ends without a word.
    window.addEventListener('pagehide', () => story.save(), { signal });
    window.addEventListener('keydown', (e) => this.holdTab(e), { signal });
    window.addEventListener('keyup', (e) => e.code === 'Tab' && overlay.showControls(false), { signal });
    window.addEventListener('blur', () => overlay.showControls(false), { signal });
  }

  stop(): void {
    this.story.save();
    this.playing.abort();
    this.unfollow();
    this.keyboard.dispose();
    this.game?.stop();
  }

  /** Escape. */
  back(): void {
    this.overlay.showControls(false);
    this.menu.back();
  }

  /** While there is nothing on the page that it could lead to, Tab shows the keys. */
  private holdTab(e: KeyboardEvent): void {
    if (e.code !== 'Tab' || e.ctrlKey || e.metaKey || e.altKey || this.menu.isOpen || this.overlay.hasButtons) return;
    e.preventDefault();
    this.overlay.showControls(true);
  }

  /** The player's tab is in view, or is not. Chrome stops the frames of a hidden tab, so both players have to wait. */
  private seen(): void {
    // Chrome does not always say that the focus is gone as well.
    this.keyboard.releaseAll();
    this.game!.session.setAway(document.hidden);
    this.overlay.show(this.told());
  }

  private look(time: number): void {
    const { session, win } = this.game!;
    if (!win.reached) this.again = false;
    if (this.asks && (session.confirmed.fails !== this.asks.fails || now() > this.asks.until)) this.asks = null;
    const holds = this.hero !== null && (session.partnerHolds & Btn.Reset) !== 0;
    // Who asked for another game still holds it as that begins, and asks for nothing more.
    this.stillHolds = holds && (this.stillHolds || win.reached);
    this.askedSince = holds && !this.stillHolds ? (this.askedSince ?? now()) : null;
    this.remember(session.reached);
    // A pair that has finished and leaves begins at the start next time.
    if (win.reached && !this.finished) {
      saveRoom(played, 0, this.mode, this.way);
      this.tale = this.story.told;
      this.isRecord = this.best.finish(this.tale.seconds);
    }
    this.finished = win.reached;
    this.overlay.show(this.told());
    this.showClimb(session.confirmed);
    this.drawn(time);
  }

  private told(): Notice {
    const first = this.notice();
    if (first && first.kind !== 'notFocused') return first;
    if (this.finished) {
      const { best, isRecord } = this;
      return { kind: 'won', again: this.again, tale: this.tale, climb: { way: this.way, best: best.seconds, isRecord, bells: best.bells, allBells: bellsIn(played) } };
    }
    if (this.asks && this.hero !== null) return { kind: 'asking', who: 'me' };
    if (this.askedSince !== null && now() - this.askedSince > ASKED_MS) return { kind: 'asking', who: 'friend' };
    return first;
  }

  private restart(): void {
    if (this.game && !this.finished) this.asks = { until: now() + ASKS_MS, fails: this.game.session.confirmed.fails };
  }

  /** How high they are, and what else there is to tell of the climb. */
  private showClimb(view: WorldView): void {
    this.overlay.showClimb({
      height: heightIn(played.rooms[view.room], view),
      best: this.best.height,
      top: topOf(played),
      lanterns: view.lantern && view.way !== 'cursed' ? view.lantern.left : null,
      hasLit: (view.lantern?.at ?? null) !== null,
      bells: this.best.bells,
      allBells: bellsIn(played),
    });
  }

  /** Only what they come to in play is saved: where they begin, one of them may not have been yet. */
  private remember(reached: Session['reached']): void {
    if (reached === this.reached) return;
    this.reached = reached;
    if (reached.at > 0) saveRoom(played, reached.room, this.mode, this.way);
  }
}
