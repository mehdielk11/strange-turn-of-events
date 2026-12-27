import { Btn, type Buttons } from '../sim/buttons';

/** What each key presses, for Wren and for Bodkin. By place on the keyboard, so other layouts and input methods change nothing. */
type Keys = Record<string, [wren: Buttons, bodkin: Buttons]>;

/** Both players on one keyboard. */
const SHARED: Keys = {
  KeyA: [Btn.Left, 0],
  KeyD: [Btn.Right, 0],
  KeyW: [Btn.Jump, 0],
  KeyS: [Btn.Brace, 0],
  KeyE: [Btn.Tug, 0],
  KeyF: [Btn.Skill, 0],
  ShiftLeft: [Btn.Grab, 0],
  ArrowLeft: [0, Btn.Left],
  ArrowRight: [0, Btn.Right],
  ArrowUp: [0, Btn.Jump],
  ArrowDown: [0, Btn.Brace],
  Period: [0, Btn.Tug],
  Slash: [0, Btn.Skill],
  Comma: [0, Btn.Grab],
  Backspace: [Btn.Reset, Btn.Reset],
};

const both = (button: Buttons): [Buttons, Buttons] => [button, button];

/** The whole keyboard for one player, whichever hero that is. */
export const OWN: Keys = {
  KeyA: both(Btn.Left),
  ArrowLeft: both(Btn.Left),
  KeyD: both(Btn.Right),
  ArrowRight: both(Btn.Right),
  KeyW: both(Btn.Jump),
  ArrowUp: both(Btn.Jump),
  Space: both(Btn.Jump),
  KeyS: both(Btn.Brace),
  KeyE: both(Btn.Tug),
  KeyF: both(Btn.Skill),
  ShiftLeft: both(Btn.Grab),
  ShiftRight: both(Btn.Grab),
  // Pressing Shift five times brings up a question of Windows.
  KeyC: both(Btn.Grab),
  Backspace: both(Btn.Reset),
};

/** The keys that are held, as buttons. */
export class Keyboard {
  /** Codes of the keys that are down. */
  private readonly held = new Set<string>();
  /** Buttons that went down since each player's last read, so that no tap is too short to count. */
  private readonly tapped: [Buttons, Buttons] = [0, 0];
  private readonly listening = new AbortController();
  private readonly keys: Keys;
  private readonly acts: Record<string, () => void>;

  /** `acts` are keys that press no button, but do something each time they go down. */
  constructor(target: Window, keys = SHARED, acts: Record<string, () => void> = {}) {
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
    for (const code of this.held) buttons |= this.keys[code][player];
    return buttons;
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
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const act = this.acts[e.code];
    if (act) {
      e.preventDefault();
      if (!e.repeat) act();
      return;
    }
    const isSpace = e.code === 'Space';
    // Space must still press a button that has the focus.
    if (isSpace && (e.target as Partial<Element> | null)?.closest?.('button, a')) return;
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
