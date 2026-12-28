import { Btn, type Buttons } from '../sim/buttons';

/** Where each button is in the layout that browsers call standard, as on an Xbox gamepad. */
const HELD: [number, Buttons][] = [
  [0, Btn.Jump], // A
  [1, Btn.Skill], // B
  [2, Btn.Tug], // X
  [6, Btn.Brace | Btn.Grab], // left trigger
  [7, Btn.Brace | Btn.Grab], // right trigger
];
const ACTS = [
  [3, 'point'], // Y
  [12, 'count'], // up on the pad
] as const;
/** Sticks that are let go do not quite come back to the middle. */
const DRIFT = 0.3;
/** How far down a trigger counts as held. */
const PULLED = 0.3;

/** The first gamepad that is plugged in, as buttons. The browser has to be asked for it anew each time. */
export class Pad {
  /** What was down when last asked; null if there was no gamepad. */
  private down: Set<number> | null = null;
  /** What was down already when it began to be listened to. It counts once it was let go. */
  private stale = new Set<number>();

  constructor(
    private readonly act: (what: 'point' | 'count') => void,
    private readonly all: () => (Gamepad | null)[] = () => navigator.getGamepads(),
  ) {}

  /** The buttons held now. Call every frame. */
  read(): Buttons {
    const pad = this.find();
    if (!pad) {
      this.release();
      return 0;
    }
    const { down: before } = this;
    const down = new Set(pad.buttons.flatMap(({ pressed, value }, i) => (pressed || value > PULLED ? [i] : [])));
    this.down = down;
    this.stale = before ? new Set([...this.stale].filter((button) => down.has(button))) : down;
    if (before) for (const [button, what] of ACTS) if (down.has(button) && !before.has(button)) this.act(what);
    const x = pad.axes[0] ?? 0;
    const way = x > DRIFT ? Btn.Right : x < -DRIFT ? Btn.Left : 0;
    return HELD.reduce((all, [button, does]) => (down.has(button) && !this.stale.has(button) ? all | does : all), way as Buttons);
  }

  /** It is not listened to for a while. What is down when that is over counts only once it was let go. */
  release(): void {
    this.down = null;
  }

  private find(): Gamepad | undefined {
    try {
      return this.all().find((pad) => pad?.connected && pad.mapping === 'standard') ?? undefined;
    } catch {
      // The page may not ask, or there is no such thing here.
      return undefined;
    }
  }
}
