import { expect, test } from 'vitest';
import { Keyboard } from '../../src/input/keyboard';
import { Btn } from '../../src/sim/buttons';

function setUp() {
  const target = new EventTarget() as Window;
  const keyboard = new Keyboard(target);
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

test('key sets map to the right player and buttons', () => {
  const { send, read } = setUp();
  const keys: [string, number, number][] = [
    ['KeyA', Btn.Left, 0],
    ['KeyD', Btn.Right, 0],
    ['KeyW', Btn.Jump, 0],
    ['KeyS', Btn.Brace, 0],
    ['KeyE', Btn.Tug, 0],
    ['KeyF', Btn.Skill, 0],
    ['ArrowLeft', 0, Btn.Left],
    ['ArrowRight', 0, Btn.Right],
    ['ArrowUp', 0, Btn.Jump],
    ['ArrowDown', 0, Btn.Brace],
    ['Period', 0, Btn.Tug],
    ['Slash', 0, Btn.Skill],
    ['Backspace', Btn.Reset, Btn.Reset],
    ['KeyQ', 0, 0],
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
  expect(read()).toEqual([127, 127]);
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
