import { expect, test, vi } from 'vitest';
import { Pad } from '../../src/input/gamepad';
import { Btn } from '../../src/sim/buttons';

/** A gamepad with these buttons down, as far as each says, and the left stick at `x`. */
function gamepad(down: Record<number, number> = {}, x = 0, more: Partial<Gamepad> = {}): Gamepad {
  const buttons = Array.from({ length: 17 }, (_, i) => ({ value: down[i] ?? 0, pressed: (down[i] ?? 0) > 0.9, touched: false }));
  return { connected: true, mapping: 'standard', axes: [x, 0, 0, 0], buttons, ...more } as unknown as Gamepad;
}

function setUp() {
  let pads: (Gamepad | null)[] = [null, null, null, null];
  const act = vi.fn();
  const pad = new Pad(act, () => pads);
  return { act, read: (...now: (Gamepad | null)[]) => ((pads = now), pad.read()), pad };
}

test('gamepad maps every action; unplugging releases everything; small stick drift is ignored', () => {
  const { act, read } = setUp();
  expect(read(gamepad())).toBe(0);
  expect(read(gamepad({}, -1))).toBe(Btn.Left);
  expect(read(gamepad({}, 1))).toBe(Btn.Right);
  const buttons: [number, number][] = [[0, Btn.Jump], [1, Btn.Skill], [2, Btn.Tug], [6, Btn.Brace | Btn.Grab], [7, Btn.Brace | Btn.Grab]];
  for (const [button, does] of buttons) expect(read(gamepad({ [button]: 1 })), `button ${button}`).toBe(does);
  // A trigger is held long before it is all the way down.
  expect(read(gamepad({ 6: 0.5, 7: 0.5 }))).toBe(Btn.Brace | Btn.Grab);
  expect(read(gamepad({ 6: 0.05, 7: 0.05 }))).toBe(0);
  expect(act).not.toHaveBeenCalled();

  read(gamepad({ 3: 1 }));
  read(gamepad({ 3: 1 }));
  read(gamepad({ 12: 1 }));
  expect(act.mock.calls).toEqual([['point'], ['count']]);

  for (const x of [-0.2, 0.05, 0.2]) expect(read(gamepad({}, x)), `drift ${x}`).toBe(0);

  expect(read(gamepad({ 0: 1, 7: 1 }, 1))).toBe(Btn.Jump | Btn.Brace | Btn.Grab | Btn.Right);
  expect(read(null)).toBe(0);
  expect(read(gamepad({ 0: 1 }, 1, { connected: false }))).toBe(0);
  expect(read()).toBe(0);
});

test('the first gamepad that has the usual layout is the one', () => {
  const { read } = setUp();
  read(gamepad());
  expect(read(null, gamepad({ 0: 1 }, 0, { mapping: '' }), gamepad({ 2: 1 }), gamepad({ 1: 1 }))).toBe(Btn.Tug);
});

test('what is held when the game begins to listen is no signal', () => {
  const { act, read, pad } = setUp();
  read(gamepad({ 3: 1 }));
  expect(act).not.toHaveBeenCalled();
  read(gamepad());
  read(gamepad({ 3: 1 }));
  expect(act).toHaveBeenCalledTimes(1);
  // Another window has the focus for a while.
  pad.release();
  read(gamepad({ 12: 1 }));
  expect(act).toHaveBeenCalledTimes(1);
});

test('a browser without gamepads, or that forbids them, has none', () => {
  const pad = new Pad(() => {}, () => {
    throw new DOMException('Denied', 'SecurityError');
  });
  expect(pad.read()).toBe(0);
});

test('what is held when it is listened to again counts only once it was let go', () => {
  const { read, pad } = setUp();
  read(gamepad());
  // A closed the menu, and is still down.
  pad.release();
  expect(read(gamepad({ 0: 1 }))).toBe(0);
  expect(read(gamepad({ 0: 1, 1: 1 }, 1)), 'another one counts at once, and so does the stick').toBe(Btn.Skill | Btn.Right);
  read(gamepad());
  expect(read(gamepad({ 0: 1 }))).toBe(Btn.Jump);
  // Let go and pressed again while nobody listened comes to the same.
  pad.release();
  pad.release();
  expect(read(gamepad({ 0: 1, 7: 0.5 }))).toBe(0);
  expect(read(gamepad({ 0: 1 }))).toBe(0);
  expect(read(gamepad({ 0: 1, 7: 0.5 }))).toBe(Btn.Brace | Btn.Grab);
});
