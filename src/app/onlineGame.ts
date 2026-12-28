import { Pad } from '../input/gamepad';
import { ownMap } from '../input/keys';
import type { Link } from '../net/link';
import type { Buttons } from '../sim/buttons';
import { PausedBy, type Notice } from '../ui/overlay';
import { now } from './clock';
import { loadPhysics, loadPicture } from './game';
import { Play, type PlayActions } from './play';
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
export class OnlineGame extends Play {
  lost: Lost | null = null;
  private readonly link: Link;
  private readonly pausedBy = new PausedBy();
  private readonly slow = new Slow();
  private readonly pad = new Pad((what) => this.signal(what));
  /** Where the mouse was last moved to over the picture, and when. */
  private mouse = { x: 0, y: 0, at: -Infinity };
  private waitingSince: number | null = null;

  constructor(link: Link, hero: 0 | 1, act: PlayActions) {
    super(hero, ownMap, act, {
      KeyQ: () => this.signal('point'),
      KeyR: () => this.signal('count'),
      Digit1: () => this.signal('cheer'),
      Digit2: () => this.signal('sorry'),
      Digit3: () => this.signal('laugh'),
      Digit4: () => this.signal('panic'),
    });
    this.link = link;
  }

  /** To be called once the overlay is in the page. */
  async begin(): Promise<void> {
    const { signal } = this.playing;
    this.overlay.stage.addEventListener('pointermove', (e) => (this.mouse = { x: e.clientX, y: e.clientY, at: now() }), { signal });
    await this.start(this.link);
  }

  protected held(hero: 0 | 1): Buttons {
    return this.keyboard.read(hero) | this.readPad();
  }

  private signal(kind: SignalKind): void {
    if (this.menu.isOpen) return;
    this.game?.signal(kind, kind === 'point' && now() - this.mouse.at < MOUSE_MS ? this.mouse : undefined);
  }

  /** Two windows side by side both hear the gamepad: it is for the one that has the focus, like the keyboard. */
  private readPad(): Buttons {
    if (document.hasFocus()) return this.pad.read();
    this.pad.release();
    return 0;
  }

  protected override menuOpened(isOpen: boolean): void {
    super.menuOpened(isOpen);
    this.pad.release();
  }

  protected override drawn(time: number): void {
    const { session } = this.game!;
    this.overlay.showSlow(this.lost === null && this.slow.see(session.status, session.stats.pingMs, time));
  }

  protected notice(): Notice {
    const at = now();
    const { lost } = this;
    const { session } = this.game!;
    const { pause } = session;
    const who = this.pausedBy.see(pause);
    this.waitingSince = session.status === 'waiting' ? (this.waitingSince ?? at) : null;
    if (lost && at - lost.since > LATE_MS) {
      return { kind: 'lost', left: lost.until - at, online: lost.online && navigator.onLine, otherVersion: lost.otherVersion };
    }
    if (pause) return { kind: 'paused', who, left: pause.left };
    if (this.waitingSince !== null && at - this.waitingSince > LATE_MS) return { kind: 'waiting' };
    return document.hasFocus() ? null : { kind: 'notFocused' };
  }
}
