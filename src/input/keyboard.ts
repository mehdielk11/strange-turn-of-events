import { Btn, type Buttons } from '../sim/buttons';

// By place on the keyboard, so other layouts and input methods change nothing.
const KEYS: Record<string, [wren: Buttons, bodkin: Buttons]> = {
  KeyA: [Btn.Left, 0],
  KeyD: [Btn.Right, 0],
  KeyW: [Btn.Jump, 0],
  KeyS: [Btn.Brace, 0],
  KeyE: [Btn.Tug, 0],
  KeyF: [Btn.Skill, 0],
  ArrowLeft: [0, Btn.Left],
  ArrowRight: [0, Btn.Right],
  ArrowUp: [0, Btn.Jump],
  ArrowDown: [0, Btn.Brace],
  Period: [0, Btn.Tug],
  Slash: [0, Btn.Skill],
  Backspace: [Btn.Reset, Btn.Reset],
};

/** One keyboard shared by both players. */
export class Keyboard {
  /** Codes of the keys that are down. */
  private readonly held = new Set<string>();
  /** Buttons that went down since each player's last read, so that no tap is too short to count. */
  private readonly tapped: [Buttons, Buttons] = [0, 0];
  private readonly listening = new AbortController();

  constructor(target: Window) {
    const { signal } = this.listening;
    target.addEventListener('keydown', (e) => this.press(e), { signal });
    target.addEventListener('keyup', (e) => this.held.delete(e.code), { signal });
    // Keys let go while another window has the focus are never heard of.
    target.addEventListener('blur', () => this.releaseAll(), { signal });
  }

  /** The buttons that player holds, or has tapped since this was last called for them. */
  read(player: 0 | 1): Buttons {
    let buttons = this.tapped[player];
    this.tapped[player] = 0;
    for (const code of this.held) buttons |= KEYS[code][player];
    return buttons;
  }

  dispose(): void {
    this.listening.abort();
    this.releaseAll();
  }

  private press(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const keys = KEYS[e.code];
    // Space is not used, but would scroll the page. It must still press a button that has the focus.
    const scrolls = e.code === 'Space' && !(e.target as Partial<Element> | null)?.closest?.('button, a');
    if (keys || scrolls) e.preventDefault();
    // A repeat of a key that is not held is one that stayed down while the focus was away.
    if (!keys || e.repeat) return;
    this.held.add(e.code);
    this.tapped[0] |= keys[0];
    this.tapped[1] |= keys[1];
  }

  private releaseAll(): void {
    this.held.clear();
    this.tapped.fill(0);
  }
}
