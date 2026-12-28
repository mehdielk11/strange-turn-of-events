import type { Buttons } from '../sim/buttons';
import { DEFAULT_KEYS, sharedMap, type KeyMap } from './keys';

/** The keys that are held, as buttons. */
export class Keyboard {
  /** Codes of the keys that are down. */
  private readonly held = new Set<string>();
  /** Buttons that went down since each player's last read, so that no tap is too short to count. */
  private readonly tapped: [Buttons, Buttons] = [0, 0];
  private readonly listening = new AbortController();
  /** What the keys press. Set it anew when the player has changed them. */
  keys: KeyMap;
  /** While it is off no key presses anything, and the browser has them all: a menu is open. */
  private on = true;
  private readonly acts: Record<string, () => void>;

  /** `acts` are keys that press no button, but do something each time they go down. */
  constructor(target: Window, keys: KeyMap = sharedMap(DEFAULT_KEYS), acts: Record<string, () => void> = {}) {
    this.keys = keys;
    this.acts = acts;
    const { signal } = this.listening;
    target.addEventListener('keydown', (e) => this.press(e), { signal });
    target.addEventListener(
      'keyup',
      (e) => {
        this.held.delete(e.code);
        this.checkShift(e);
      },
      { signal },
    );
    // Keys let go while another window has the focus are never heard of.
    target.addEventListener('blur', () => this.releaseAll(), { signal });
  }

  /** The buttons that player holds, or has tapped since this was last called for them. */
  read(player: 0 | 1): Buttons {
    let buttons = this.tapped[player];
    this.tapped[player] = 0;
    for (const code of this.held) buttons |= this.keys[code]?.[player] ?? 0;
    return buttons;
  }

  /** Lets go of everything, and hears nothing until it is turned on again. */
  turn(on: boolean): void {
    if (on === this.on) return;
    this.on = on;
    this.releaseAll();
  }

  dispose(): void {
    this.listening.abort();
    this.releaseAll();
  }

  /** With both Shift keys down, Windows does not tell when the first is let go. But every event says if one is still held. */
  private checkShift({ shiftKey }: KeyboardEvent): void {
    if (shiftKey === false) for (const code of ['ShiftLeft', 'ShiftRight']) this.held.delete(code);
  }

  private press(e: KeyboardEvent): void {
    this.checkShift(e);
    if (!this.on || e.ctrlKey || e.metaKey || e.altKey) return;
    const act = this.acts[e.code];
    if (act) {
      e.preventDefault();
      if (!e.repeat) act();
      return;
    }
    const isSpace = e.code === 'Space';
    // Space and Enter must still press a button that has the focus.
    if ((isSpace || e.code === 'Enter') && (e.target as Partial<Element> | null)?.closest?.('button, a')) return;
    const keys = this.keys[e.code];
    // Where it is not used, it would scroll the page.
    if (keys || isSpace) e.preventDefault();
    // A repeat of a key that is not held is one that stayed down while the focus was away.
    if (!keys || e.repeat) return;
    this.held.add(e.code);
    this.tapped[0] |= keys[0];
    this.tapped[1] |= keys[1];
  }

  /** As if all keys were let go. Those that are still down count again when they are pressed anew. */
  releaseAll(): void {
    this.held.clear();
    this.tapped.fill(0);
  }
}
