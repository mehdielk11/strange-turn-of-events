import type { Buttons } from '../sim/buttons';

/** The part of a BroadcastChannel used here. */
export type Channel = Pick<BroadcastChannel, 'onmessage' | 'postMessage' | 'close'>;

export type Lag = { pingMs: number; lossPercent: number };

type Note =
  | { t: 'opened'; player: 0 | 1 }
  /** Sent every frame. `buttons` are those that the sender's window reads for the other player. */
  | { t: 'keys'; focused: boolean; buttons: Buttons }
  | { t: 'lag'; lag: Lag }
  | { t: 'won' }
  | { t: 'failed' };

/** A window that has said nothing for this long has died or is hidden: its keys no longer count. */
const KEYS_EXPIRE_MS = 300;

/**
 * What the two windows on one computer share besides the game itself, without lag. Only the focused window hears the
 * keyboard, so it reads the keys of both players and hands the other window's over.
 */
export class PartnerWindow {
  private readonly channel: Channel;
  private readonly now: () => number;
  private lag: Lag = { pingMs: 0, lossPercent: 0 };
  private keys = { focused: false, buttons: 0, at: -Infinity };
  /** Buttons handed over since the last read, so that a short tap is not missed. */
  private tapped: { buttons: Buttons; at: number }[] = [];

  constructor(
    channel: Channel,
    player: 0 | 1,
    now: () => number,
    hear: { lag(lag: Lag): void; won(): void; failed(): void; replaced(): void },
  ) {
    this.channel = channel;
    this.now = now;
    channel.onmessage = ({ data }) => {
      const note = data as Note;
      switch (note.t) {
        case 'opened':
          if (note.player === player) hear.replaced();
          else this.post({ t: 'lag', lag: this.lag });
          break;
        case 'keys':
          this.keys = { focused: note.focused, buttons: note.buttons, at: this.now() };
          // This window may be hidden and not reading: what was pressed long ago must not act on return.
          this.tapped = [...this.recentTaps(), { buttons: note.buttons, at: this.now() }];
          break;
        case 'lag':
          this.lag = note.lag;
          hear.lag(note.lag);
          break;
        case 'won':
          hear.won();
          break;
        case 'failed':
          hear.failed();
      }
    };
    this.post({ t: 'opened', player });
  }

  /** Whether the other window has the focus. */
  get focused(): boolean {
    return this.keys.focused && this.now() - this.keys.at < KEYS_EXPIRE_MS;
  }

  /** The buttons that the other window reads for this one's player. */
  read(): Buttons {
    const taps = this.recentTaps().reduce((all, tap) => all | tap.buttons, 0);
    this.tapped = [];
    return this.focused ? this.keys.buttons | taps : 0;
  }

  /** Call every frame, and at once when a key or the focus changes. */
  tell(focused: boolean, buttons: Buttons): void {
    this.post({ t: 'keys', focused, buttons });
  }

  setLag(lag: Lag): void {
    this.lag = lag;
    this.post({ t: 'lag', lag });
  }

  tellWon(): void {
    this.post({ t: 'won' });
  }

  /** Says that this window's game has stopped because of an error. */
  tellFailed(): void {
    this.post({ t: 'failed' });
  }

  close(): void {
    this.tell(false, 0);
    this.channel.onmessage = null;
    this.channel.close();
  }

  private recentTaps(): { buttons: Buttons; at: number }[] {
    return this.tapped.filter((tap) => this.now() - tap.at < KEYS_EXPIRE_MS);
  }

  private post(note: Note): void {
    this.channel.postMessage(note);
  }
}
