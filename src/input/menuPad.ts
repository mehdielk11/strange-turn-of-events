/** What a gamepad does where there are buttons to choose from. */
export type PadAct = 'up' | 'down' | 'left' | 'right' | 'press' | 'back' | 'menu';

const BUTTONS: Record<number, PadAct> = { 0: 'press', 1: 'back', 9: 'menu', 12: 'up', 13: 'down', 14: 'left', 15: 'right' };
/** How far the stick has to go. */
const PUSHED = 0.6;
/** Often enough for the shortest press, in ms. */
const LOOK_MS = 30;

/** Tells once of each thing that is pressed on the first gamepad. `stick`: it was the stick, which also moves a hero. */
export class MenuPad {
  /** Null while there is no gamepad: what is down when it comes is not pressed anew. */
  private down: Set<string> | null = null;

  constructor(
    private readonly act: (what: PadAct, stick: boolean) => void,
    private readonly all: () => (Gamepad | null)[] = () => navigator.getGamepads(),
  ) {}

  /** Looks at the gamepad from now on, once there is one. */
  listen(): void {
    let timer: ReturnType<typeof setInterval> | undefined;
    window.addEventListener('gamepadconnected', () => {
      timer ??= setInterval(() => (document.hasFocus() ? this.look() : (this.down = null)), LOOK_MS);
    });
  }

  look(): void {
    const pad = this.all().find((p) => p?.connected && p.mapping === 'standard');
    if (!pad) {
      this.down = null;
      return;
    }
    const down = new Set(pad.buttons.flatMap(({ pressed }, i) => (pressed && BUTTONS[i] ? [BUTTONS[i] as string] : [])));
    const [x = 0, y = 0] = pad.axes;
    if (Math.abs(y) > PUSHED && Math.abs(y) >= Math.abs(x)) down.add(y < 0 ? 'stick up' : 'stick down');
    else if (Math.abs(x) > PUSHED) down.add(x < 0 ? 'stick left' : 'stick right');
    const before = this.down;
    this.down = down;
    if (!before) return;
    for (const what of down) if (!before.has(what)) this.act(what.replace('stick ', '') as PadAct, what.startsWith('stick'));
  }
}
