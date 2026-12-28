import { RoomClient, type RoomState } from '../net/roomClient';
import { shownNames } from '../net/names';
import { LOST_AFTER_MS } from '../net/tuning';
import { Lobby, messageScreen, type Parting, type Screen } from '../ui/lobby';
import * as words from '../ui/words';
import { addressOf, played, way } from './chapter';
import { now } from './clock';
import { loadGame } from './loadGame';
import type { Lost, OnlineGame } from './onlineGame';
import type { Play } from './play';
import { savedRoom, saveRoom } from './progress';
import { loadSettings, saveSettings } from './settings';

/** How long a friend whose connection is lost is waited for. */
const LOST_MS = 60_000;
/** Whoever was offline when that time ran out gets this long to find the friend again. */
const GRACE_MS = 5000;
/**
 * If the server gives up a lost friend this shortly before we would do so, it comes to the same. It may have noticed at
 * once, while we notice only after a time of silence.
 */
const ABOUT_MS = LOST_AFTER_MS + 5000;
/** A friend's page answers at once when it is asked. After this long without a word nobody is there, whatever the server says. */
const SILENT_MS = 3000;

/** What a visit does to the page around it. */
export type Page = {
  /** Shows a screen in place of what was there. */
  show(screen: Screen): void;
  /** Shows the game in place of a screen. */
  showGame(game: Play): void;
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
  /** The game on a link, once it is loaded. */
  private playing: { link: RoomState['link']; game: OnlineGame | null } | null = null;
  private lost: Lost | null = null;
  private patience: ReturnType<typeof setTimeout> | undefined;
  /** Runs in the lobby while the friend should be there but has not said anything. */
  private silence: ReturnType<typeof setTimeout> | undefined;
  private parting: Parting = null;
  private over = false;

  constructor(code: string, page: Page) {
    this.page = page;
    this.client = new RoomClient(code, loadSettings());
    this.lobby = new Lobby(new URL(addressOf(`/r/${code}`), location.href).href, {
      choose: (hero) => this.client.chooseHero(hero),
      ready: (ready) => this.client.setReady(ready),
      leave: page.goToStart,
      hasBegun: () => savedRoom(played, 'online', way()) > 0,
      anew: () => saveRoom(played, 0, 'online', way()),
    }, loadSettings().keys, shownNames(loadSettings().names), way());
    // For the browser checks. Not in the published game.
    if (import.meta.env.MODE === 'e2e') void import('./testHook').then((hook) => hook.showClient(this.client));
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
    this.watchSilence(false);
    this.endGame();
    this.lobby.stop();
    this.client.leave();
  }

  private update(state: RoomState): void {
    if (this.over) return;
    const { phase, link, seat, seats } = state;
    if (phase !== 'lobby') this.lobby.stop();
    this.watchSilence(phase === 'lobby' && state.online && seats![1 - seat!].online && !state.heard);
    // Behind what is shown first, so that it is there by the time that both players are ready.
    if (phase !== 'joining') loadGame().catch(() => {});
    if (phase === 'open' || phase === 'lost') {
      this.parting = null;
      if (link !== this.playing?.link) void this.play(link!, seats![seat!].hero!);
      return this.setLost(phase === 'lost', state);
    }
    if (this.playing) {
      const wasLong = this.lost !== null && now() - this.lost.since >= LOST_MS - ABOUT_MS;
      this.endGame();
      this.parting = wasLong ? 'lost' : 'left';
    }
    switch (phase) {
      case 'joining':
        return this.busy(words.joining);
      case 'connecting':
        return this.busy(state.online ? words.connecting : words.lobby.noServer);
      case 'lobby':
        if (this.parting === 'lost' ? state.heard : seats![1 - seat!].taken) this.parting = null;
        this.lobby.update(state, this.parting);
        this.show(this.lobby, this.lobby);
        return this.page.setTitle(this.lobby.title.textContent);
      case 'refused':
      case 'failed':
        return this.ended(state.why);
    }
  }

  private watchSilence(isSilent: boolean): void {
    if (!isSilent) {
      clearTimeout(this.silence);
      this.silence = undefined;
      return;
    }
    this.silence ??= setTimeout(() => {
      this.parting = 'lost';
      this.update(this.client.state);
    }, SILENT_MS);
  }

  /** A connection that was never there before: a page was loaded, and the game begins at its start. */
  private async play(link: NonNullable<RoomState['link']>, hero: 0 | 1): Promise<void> {
    this.endGame();
    const playing: NonNullable<Visit['playing']> = { link, game: null };
    this.playing = playing;
    const isOver = (): boolean => this.playing !== playing;
    // On most computers it is there already, and this is not worth a word.
    const late = setTimeout(() => !isOver() && this.busy(words.loading), 300);
    try {
      const Game = await loadGame();
      if (isOver()) return;
      const game = new Game(link, hero, { leave: this.page.goToStart, failed: () => this.problem() });
      playing.game = game;
      game.lost = this.lost;
      this.shown = game;
      this.page.showGame(game);
      void game.begin();
    } catch (error) {
      if (isOver()) return;
      console.error(error);
      const message = (error as Error).cause === 'picture' ? words.endings.picture : words.endings.server;
      this.end(messageScreen(message, { words: words.refresh, press: () => location.reload() }, this.toStart));
    } finally {
      clearTimeout(late);
    }
  }

  private endGame(): void {
    clearTimeout(this.patience);
    this.lost = null;
    this.playing?.game?.stop();
    this.playing = null;
  }

  /**
   * The room server need not have noticed that the friend is gone: if both reach it but not each other, it never gives up
   * a seat. So it is told. If it is out of reach itself, the room's state says when that has lasted too long.
   */
  private setLost(isLost: boolean, { online, why }: RoomState): void {
    const at = now();
    const { lost } = this;
    const since = lost?.since ?? at;
    const until = since + LOST_MS;
    if (!isLost || lost?.online !== online) {
      clearTimeout(this.patience);
      if (isLost && online) this.patience = setTimeout(() => this.client.giveUp(), Math.max(until - at, GRACE_MS));
    }
    this.lost = isLost ? { since, until, online, otherVersion: why === 'version' } : null;
    if (this.playing!.game) this.playing!.game.lost = this.lost;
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
            saveSettings({ hideAddress: false });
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
