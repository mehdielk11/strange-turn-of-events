import { expect, test, vi } from 'vitest';
import { Keyboard } from '../../src/input/keyboard';
import { DEFAULT_KEYS, ownMap } from '../../src/input/keys';
import { Btn } from '../../src/sim/buttons';

const OWN = ownMap(DEFAULT_KEYS);

function setUp(keys?: typeof OWN) {
  const target = new EventTarget() as Window;
  const keyboard = new Keyboard(target, keys);
  const send = (type: 'keydown' | 'keyup', code: string, more: Partial<KeyboardEvent> = {}): Event => {
    const e = new Event(type, { cancelable: true });
    // Defined, not assigned: an event's target can only be read.
    for (const [name, value] of Object.entries({ code, ...more })) Object.defineProperty(e, name, { value });
    target.dispatchEvent(e);
    return e;
  };
  const read = () => [keyboard.read(0), keyboard.read(1)];
  return { target, keyboard, send, read };
}

/** One key braces on the ground and grabs in the air. */
const HOLD = Btn.Brace | Btn.Grab;

test('key sets map to the right player and buttons', () => {
  const { send, read } = setUp();
  const keys: [string, number, number][] = [
    ['KeyA', Btn.Left, 0],
    ['KeyD', Btn.Right, 0],
    ['KeyW', Btn.Jump, 0],
    ['KeyS', HOLD, 0],
    ['KeyE', Btn.Tug, 0],
    ['KeyF', Btn.Skill, 0],
    ['ArrowLeft', 0, Btn.Left],
    ['ArrowRight', 0, Btn.Right],
    ['ArrowUp', 0, Btn.Jump],
    ['ArrowDown', 0, HOLD],
    ['Period', 0, Btn.Tug],
    ['Slash', 0, Btn.Skill],
    ['Backspace', Btn.Reset, Btn.Reset],
    ['KeyR', 0, 0],
  ];
  for (const [code, wren, bodkin] of keys) {
    send('keydown', code);
    expect(read(), code).toEqual([wren, bodkin]);
    // Still held.
    expect(read(), code).toEqual([wren, bodkin]);
    send('keyup', code);
    expect(read(), code).toEqual([0, 0]);
  }

  for (const [code] of keys) send('keydown', code);
  expect(read()).toEqual([255, 255]);
});

test('losing focus releases every key', () => {
  const { target, send, read } = setUp();
  for (const code of ['KeyD', 'KeyW', 'ArrowLeft', 'Backspace']) send('keydown', code);
  target.dispatchEvent(new Event('blur'));
  expect(read()).toEqual([0, 0]);

  // A key that stayed down all along goes on repeating when the focus returns. Only a new press counts.
  send('keydown', 'KeyD', { repeat: true });
  expect(read()).toEqual([0, 0]);
  send('keyup', 'KeyD');
  send('keydown', 'KeyD');
  expect(read()).toEqual([Btn.Right, 0]);
});

test('arrow keys, space, slash and Backspace do not scroll or trigger the browser', () => {
  const { send } = setUp();
  for (const code of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Slash', 'Backspace']) {
    expect(send('keydown', code).defaultPrevented, code).toBe(true);
    expect(send('keydown', code, { repeat: true }).defaultPrevented, code).toBe(true);
  }
  for (const code of ['Tab', 'F5', 'Escape']) expect(send('keydown', code).defaultPrevented, code).toBe(false);
});

test('Space still presses a button or link that has the focus, but the keys of the game go on playing', () => {
  const { send, read } = setUp();
  const on = (name: string) => ({ target: { closest: (names: string) => (names.split(', ').includes(name) ? {} : null) } as never });
  for (const name of ['button', 'a']) {
    expect(send('keydown', 'Space', on(name)).defaultPrevented, name).toBe(false);
    expect(send('keydown', 'ArrowRight', on(name)).defaultPrevented, name).toBe(true);
    expect(read()).toEqual([0, Btn.Right]);
  }
  expect(send('keydown', 'Space', on('input')).defaultPrevented).toBe(true);
});

test('browser shortcuts are left alone and press nothing', () => {
  const { send, read } = setUp();
  for (const more of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }]) {
    expect(send('keydown', 'KeyD', more).defaultPrevented).toBe(false);
    expect(read()).toEqual([0, 0]);
  }
  // Letting go counts whatever else is held.
  send('keydown', 'KeyD');
  send('keyup', 'KeyD', { ctrlKey: true });
  read();
  expect(read()).toEqual([0, 0]);
});

test('a tap shorter than a frame is read once by each player it belongs to', () => {
  const { send, read } = setUp();
  send('keydown', 'KeyW');
  send('keyup', 'KeyW');
  expect(read()).toEqual([Btn.Jump, 0]);
  expect(read()).toEqual([0, 0]);
});

test('after dispose no key is heard or held', () => {
  const { keyboard, send, read } = setUp();
  send('keydown', 'KeyD');
  keyboard.dispose();
  expect(read()).toEqual([0, 0]);
  expect(send('keydown', 'ArrowUp').defaultPrevented).toBe(false);
  expect(read()).toEqual([0, 0]);
});

test('a player alone at the keyboard has all of it, whichever the hero', () => {
  const { send, read } = setUp(OWN);
  const keys: [string, number][] = [
    ['KeyA', Btn.Left],
    ['ArrowLeft', Btn.Left],
    ['KeyD', Btn.Right],
    ['ArrowRight', Btn.Right],
    ['KeyW', Btn.Jump],
    ['ArrowUp', Btn.Jump],
    ['Space', Btn.Jump],
    ['KeyS', HOLD],
    ['ArrowDown', HOLD],
    ['KeyE', Btn.Tug],
    ['KeyF', Btn.Skill],
    ['ShiftLeft', HOLD],
    ['ShiftRight', HOLD],
    ['Backspace', Btn.Reset],
    // Bodkin's in the grey room.
    ['Comma', 0],
    ['Period', 0],
    ['Slash', 0],
  ];
  for (const [code, button] of keys) {
    send('keydown', code);
    expect(read(), code).toEqual([button, button]);
    send('keyup', code);
    expect(read(), code).toEqual([0, 0]);
  }
  // Two keys for one button: it is held until both are let go.
  send('keydown', 'KeyA');
  send('keydown', 'ArrowLeft');
  send('keyup', 'KeyA');
  read();
  expect(read()).toEqual([Btn.Left, Btn.Left]);
});

test('Space on a button presses that, and does not jump', () => {
  const { send, read } = setUp(OWN);
  const target = { closest: (what: string) => (what.includes('button') ? {} : null) } as unknown as EventTarget;
  expect(send('keydown', 'Space', { target }).defaultPrevented).toBe(false);
  expect(read()).toEqual([0, 0]);
  expect(send('keydown', 'Space').defaultPrevented).toBe(true);
  expect(read()).toEqual([Btn.Jump, Btn.Jump]);
});

test('releaseAll lets go of keys that are still down, until they are pressed anew', () => {
  const { keyboard, send, read } = setUp(OWN);
  send('keydown', 'KeyD');
  keyboard.releaseAll();
  send('keydown', 'KeyD', { repeat: true });
  expect(read()).toEqual([0, 0]);
  send('keyup', 'KeyD');
  send('keydown', 'KeyD');
  expect(read()).toEqual([Btn.Right, Btn.Right]);
});

test('Shift lets go although Windows says nothing when the first of both Shift keys comes up', () => {
  const { send, read } = setUp(OWN);
  send('keydown', 'ShiftLeft', { shiftKey: true });
  send('keydown', 'ShiftRight', { shiftKey: true });
  // The left one comes up unheard; of the right one there is word.
  expect(read()).toEqual([HOLD, HOLD]);
  send('keyup', 'ShiftRight', { shiftKey: false });
  expect(read()).toEqual([0, 0]);

  // Neither is it stuck when the next key says that no Shift is down.
  send('keydown', 'ShiftLeft', { shiftKey: true });
  read();
  send('keydown', 'KeyD', { shiftKey: false });
  expect(read()).toEqual([Btn.Right, Btn.Right]);
  // While it is held, other keys work as ever.
  send('keydown', 'ShiftLeft', { shiftKey: true });
  send('keydown', 'KeyW', { shiftKey: true });
  expect(read()).toEqual([Btn.Right | Btn.Jump | HOLD, Btn.Right | Btn.Jump | HOLD]);
});

test('keys that do something else do it once for each press, and leave the browser its own', () => {
  const target = new EventTarget() as Window;
  const count = vi.fn();
  const keyboard = new Keyboard(target, OWN, { KeyR: count });
  const send = (more: object): Event => {
    const e = Object.assign(new Event('keydown', { cancelable: true }), { code: 'KeyR', ...more });
    target.dispatchEvent(e);
    return e;
  };
  expect(send({}).defaultPrevented).toBe(true);
  send({ repeat: true });
  // Holding on to a wall meanwhile.
  send({ shiftKey: true });
  expect(count).toHaveBeenCalledTimes(2);
  // Loads the page again.
  expect(send({ ctrlKey: true }).defaultPrevented).toBe(false);
  expect(count).toHaveBeenCalledTimes(2);
  expect(keyboard.read(0)).toBe(0);
});

test('while it is turned off no key is heard, and the browser has them all', () => {
  const { keyboard, send, read } = setUp(OWN);
  send('keydown', 'KeyD');
  keyboard.turn(false);
  expect(send('keydown', 'ArrowUp').defaultPrevented).toBe(false);
  expect(read()).toEqual([0, 0]);
  keyboard.turn(true);
  send('keydown', 'KeyD', { repeat: true });
  expect(read()).toEqual([0, 0]);
  send('keydown', 'KeyD');
  expect(read()).toEqual([Btn.Right, Btn.Right]);
});

test('on one keyboard Space jumps for Wren, also while a key to move is held', () => {
  const { keyboard, send } = setUp();
  for (const [code, way] of [['KeyA', Btn.Left], ['KeyD', Btn.Right]] as const) {
    send('keydown', code);
    keyboard.read(0);
    send('keydown', 'Space');
    expect([keyboard.read(0), keyboard.read(1)], code).toEqual([way | Btn.Jump, 0]);
    send('keyup', 'Space');
    expect(keyboard.read(0), code).toBe(way);
    send('keyup', code);
  }
});
