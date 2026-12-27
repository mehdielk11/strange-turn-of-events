import { Pad } from '../input/gamepad';
import { Keyboard, OWN } from '../input/keyboard';
import type { Link } from '../net/link';
import type { Session } from '../net/session';
import { Btn, type Buttons } from '../sim/buttons';
import { crookedSteeple } from '../sim/levels';
import { Overlay, PausedBy, type Notice } from '../ui/overlay';
import { now } from './clock';
import { Game, loadPhysics, loadPicture } from './game';
import { saveRoom, savedRoom } from './progress';
import type { SignalKind } from './signals';
import { Slow } from './slow';

/** What is over sooner than this, such as a friend's reload, is not worth a word. */
const LATE_MS = 500;
/** For how long after it was moved the mouse is what a player points with. */
const MOUSE_MS = 1000;

/** A connection that is lost, and until when it is waited for. The times are those of `now`. */
export type Lost = {
  since: number;
  until: number;
  /** Whether the room server is within reach. If not, it is this computer that is cut off. */
  online: boolean;
  /** Whether the friend came back with another version of the game. */
  otherVersion: boolean;
};

/** Loads all that a game needs. After that it begins at once, whatever becomes of the internet. */
export async function loadParts(): Promise<void> {
  await Promise.all([loadPhysics(), loadPicture()]);
}

/** The game with a friend, over one direct connection: from when that is there until it ends or another takes its place. */
export class OnlineGame {
  readonly overlay: Overlay;
  lost: Lost | null = null;
  private readonly link: Link;
  private readonly hero: 0 | 1;
  private readonly failed: () => void;
  private readonly playing = new AbortController();
  private readonly pausedBy = new PausedBy();
  private readonly slow = new Slow();
  private readonly keyboard = new Keyboard(window, OWN, {
    KeyQ: () => this.signal('point'),
    KeyR: () => this.signal('count'),
    Digit1: () => this.signal('cheer'),
    Digit2: () => this.signal('sorry'),
    Digit3: () => this.signal('laugh'),
    Digit4: () => this.signal('panic'),
  });
  private readonly pad = new Pad((what) => this.signal(what));
  /** Where the mouse was last moved to over the picture, and when. */
  private mouse = { x: 0, y: 0, at: -Infinity };
  private game: Game | undefined;
  /** The room that both have come to, as the session last had it. */
  private reached: Session['reached'] | null = null;
  /** Whether the last room was finished, for certain, and no new start was made since. */
  private finished = false;
  private waitingSince: number | null = null;
  /**
   * Whether the player wants to start again. It holds down the key for that, as both have to. So the worlds begin again
   * in the same tick, like with anything else that is pressed.
   */
  private again = false;

  constructor(link: Link, hero: 0 | 1, act: { leave: () => void; failed: () => void }) {
    this.link = link;
    this.hero = hero;
    this.failed = act.failed;
    this.overlay = new Overlay(hero, { again: () => (this.again = !this.again), leave: act.leave });
  }

  /** To be called once the overlay is in the page. */
  async begin(): Promise<void> {
    const { signal } = this.playing;
    try {
      const scene = await Game.prepare(this.overlay.stage, crookedSteeple.rooms, signal);
      if (!scene) return;
      this.game = new Game({
        scene,
        rooms: crookedSteeple.rooms,
        // After a lost connection too: both have saved the room that they were in, or a later one.
        start: savedRoom(crookedSteeple),
        link: this.link,
        player: this.hero,
        buttons: () => this.keyboard.read(this.hero) | this.readPad() | (this.again ? Btn.Reset : 0),
        drawn: (time) => this.drawn(time),
        failed: this.failed,
      });
    } catch (error) {
      // Another game may have taken its place.
      if (signal.aborted) return;
      console.error(error);
      return this.failed();
    }
    const look = (): void => this.game!.attempt(() => this.look());
    document.addEventListener('visibilitychange', look, { signal });
    look();
    this.overlay.stage.addEventListener('pointermove', (e) => (this.mouse = { x: e.clientX, y: e.clientY, at: now() }), { signal });
    window.addEventListener('keydown', (e) => this.holdTab(e), { signal });
    window.addEventListener('keyup', (e) => e.code === 'Tab' && this.overlay.showControls(false), { signal });
    window.addEventListener('blur', () => this.overlay.showControls(false), { signal });
  }

  /** While there is nothing on the page that it could lead to, Tab shows the keys. */
  private holdTab(e: KeyboardEvent): void {
    if (e.code !== 'Tab' || e.ctrlKey || e.metaKey || e.altKey || this.overlay.hasButtons) return;
    e.preventDefault();
    this.overlay.showControls(true);
  }

  private signal(kind: SignalKind): void {
    this.game?.signal(kind, kind === 'point' && now() - this.mouse.at < MOUSE_MS ? this.mouse : undefined);
  }

  /** Two windows side by side both hear the gamepad: it is for the one that has the focus, like the keyboard. */
  private readPad(): Buttons {
    if (document.hasFocus()) return this.pad.read();
    this.pad.release();
    return 0;
  }

  stop(): void {
    this.playing.abort();
    this.keyboard.dispose();
    this.game?.stop();
  }

  /** The player's tab is in view, or is not. Chrome stops the frames of a hidden tab, so both players have to wait. */
  private look(): void {
    // Chrome does not always say that the focus is gone as well.
    this.keyboard.releaseAll();
    this.game!.session.setAway(document.hidden);
    this.overlay.show(this.notice());
  }

  private drawn(time: number): void {
    const { session, win } = this.game!;
    if (!win.reached) this.again = false;
    this.remember(session.reached);
    // A pair that has finished and leaves begins at the start next time.
    if (win.reached && !this.finished) saveRoom(crookedSteeple, 0);
    this.finished = win.reached;
    this.overlay.show(this.notice());
    this.overlay.showSlow(this.lost === null && this.slow.see(session.status, session.stats.pingMs, time));
  }

  /** Only what they come to in play is saved: where they begin, one of them may not have been yet. */
  private remember(reached: Session['reached']): void {
    if (reached === this.reached) return;
    this.reached = reached;
    if (reached.at > 0) saveRoom(crookedSteeple, reached.room);
  }

  private notice(): Notice {
    const at = now();
    const { lost } = this;
    const { session, win } = this.game!;
    const { pause } = session;
    const who = this.pausedBy.see(pause);
    this.waitingSince = session.status === 'waiting' ? (this.waitingSince ?? at) : null;
    if (lost && at - lost.since > LATE_MS) {
      return { kind: 'lost', left: lost.until - at, online: lost.online && navigator.onLine, otherVersion: lost.otherVersion };
    }
    if (pause) return { kind: 'paused', who, left: pause.left };
    if (this.waitingSince !== null && at - this.waitingSince > LATE_MS) return { kind: 'waiting' };
    if (win.reached) return { kind: 'won', again: this.again };
    return document.hasFocus() ? null : { kind: 'notFocused' };
  }
}
