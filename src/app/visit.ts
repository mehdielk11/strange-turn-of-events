import { RoomClient, type RoomState } from '../net/roomClient';
import { LOST_AFTER_MS } from '../net/tuning';
import { Lobby, messageScreen, type Screen } from '../ui/lobby';
import * as words from '../ui/words';
import { loadPhysics, now } from './game';
import { LOST_MS, OnlineGame } from './onlineGame';
import { loadSettings, saveSettings } from './settings';

/** For the browser checks. Not in the published game. */
const testHook = import.meta.env.MODE === 'e2e' ? await import('./testHook') : null;

/**
 * If the server gives up a lost friend this shortly before we would do so, it comes to the same. It may have noticed at
 * once, while we notice only after a time of silence.
 */
const ABOUT_MS = LOST_AFTER_MS + 5000;

/** What a visit does to the page around it. */
export type Page = {
  /** Shows a screen in place of what was there. */
  show(screen: Screen): void;
  /** Shows the game in place of a screen. */
  showGame(game: OnlineGame): void;
  /** Names the page's tab: whoever has gone elsewhere to send the link sees there that the friend has come. */
  setTitle(what: string | null): void;
  goToStart(): void;
  /** Joins the same room anew. */
  again(): void;
};

/** One stay in a room, from joining it to leaving it: shows what the room's state asks for, and runs its games. */
export class Visit {
  private readonly client: RoomClient;
  private readonly page: Page;
  private readonly lobby: Lobby;
  /** What is shown, so that a change of the room's state that changes nothing here does not move the focus. */
  private shown: unknown;
  private playing: { link: RoomState['link']; game: OnlineGame } | null = null;
  private lostSince: number | null = null;
  private patience: ReturnType<typeof setTimeout> | undefined;
  private friendLeft = false;
  private over = false;

  constructor(code: string, page: Page) {
    this.page = page;
    this.client = new RoomClient(code, loadSettings());
    this.lobby = new Lobby(new URL(`/r/${code}`, location.href).href, {
      choose: (hero) => this.client.chooseHero(hero),
      ready: (ready) => this.client.setReady(ready),
      leave: page.goToStart,
    });
    testHook?.showClient(this.client);
    // Ready by the time that both players are.
    loadPhysics().catch(() => {});
    this.client.onChange((state) => {
      try {
        this.update(state);
      } catch (error) {
        console.error(error);
        this.problem();
      }
    });
    this.client.join();
  }

  /** Gives up the seat. */
  leave(): void {
    this.over = true;
    this.endGame();
    this.client.leave();
  }

  private update(state: RoomState): void {
    if (this.over) return;
    const { phase, link, seat, seats } = state;
    if (phase === 'open' || phase === 'lost') {
      this.friendLeft = false;
      if (link !== this.playing?.link) this.play(link!, seats![seat!].hero!);
      return this.setLost(phase === 'lost', state.why === 'version');
    }
    if (this.playing) {
      const isAsLong = this.lostSince !== null && now() - this.lostSince >= LOST_MS - ABOUT_MS;
      this.endGame();
      if (isAsLong) return this.friendGone();
      this.friendLeft = phase === 'lobby';
    }
    switch (phase) {
      case 'joining':
        return this.busy(words.joining);
      case 'connecting':
        return this.busy(state.online ? words.connecting : words.lobby.noServer);
      case 'lobby':
        if (seats![1 - seat!].taken) this.friendLeft = false;
        this.lobby.update(state, this.friendLeft);
        this.show(this.lobby, this.lobby);
        return this.page.setTitle(this.lobby.title.textContent);
      case 'refused':
      case 'failed':
        return this.ended(state.why);
    }
  }

  /** A connection that was never there before: a page was loaded, and the game begins at its start. */
  private play(link: NonNullable<RoomState['link']>, hero: 0 | 1): void {
    this.endGame();
    const game = new OnlineGame(link, hero, { leave: this.page.goToStart, failed: () => this.problem() });
    this.playing = { link, game };
    this.shown = game;
    this.page.showGame(game);
    void game.begin();
  }

  private endGame(): void {
    clearTimeout(this.patience);
    this.lostSince = null;
    this.playing?.game.stop();
    this.playing = null;
  }

  /** The room server need not have noticed: if both reach it but not each other, it never gives up a seat. */
  private setLost(lost: boolean, otherVersion: boolean): void {
    if (lost && this.lostSince === null) this.patience = setTimeout(() => this.friendGone(), LOST_MS);
    if (!lost) clearTimeout(this.patience);
    this.lostSince = lost ? (this.lostSince ?? now()) : null;
    this.playing!.game.lost = this.lostSince === null ? null : { since: this.lostSince, otherVersion };
  }

  private friendGone(): void {
    const { title, about, wait } = words.endings.friendGone;
    this.end(messageScreen({ title, about }, this.toStart, { words: wait, press: this.page.again }));
  }

  /** Something here broke. The friend sees that we have left. */
  private problem(): void {
    const { title, about, again } = words.endings.problem;
    this.end(messageScreen({ title, about }, { words: again, press: this.page.again }, this.toStart));
  }

  private end(screen: Screen): void {
    if (this.over) return;
    this.leave();
    this.page.show(screen);
  }

  /** The room was left or never entered. `join` may try again. */
  private ended(why: RoomState['why']): void {
    const { endings } = words;
    const retry = (label: string) => ({ words: label, press: () => this.client.join() });
    const { toStart } = this;
    const screen = (() => {
      switch (why) {
        case 'full':
          return messageScreen(endings.full, toStart, retry(words.tryAgain));
        case 'gone':
          return messageScreen(endings.gone, toStart);
        case 'version':
          return messageScreen(endings.version, { words: words.refresh, press: () => location.reload() }, toStart);
        case 'relay': {
          const without = () => {
            saveSettings({ ...loadSettings(), hideAddress: false });
            this.page.again();
          };
          return messageScreen(endings.relay, retry(words.tryAgain), { words: endings.relay.without, press: without }, toStart);
        }
        case 'server':
          return messageScreen(endings.server, retry(words.tryAgain), toStart);
        case 'replaced':
          return messageScreen(endings.replaced, retry(endings.replaced.here), toStart);
        case undefined:
          return messageScreen(endings.noWay, retry(words.tryAgain), toStart);
      }
    })();
    this.show(why, screen);
  }

  private busy(what: string): void {
    // Whoever waits may give up.
    if (this.shown !== what) this.show(what, messageScreen({ title: what }, { ...this.toStart, quiet: true }));
  }

  private show(what: unknown, screen: Screen): void {
    if (this.shown === what) return;
    this.shown = what;
    this.page.show(screen);
  }

  private get toStart() {
    return { words: words.back, press: this.page.goToStart };
  }
}
