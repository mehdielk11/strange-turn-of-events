import { afterEach, expect, test, vi } from 'vitest';
import { ACTIONS, changeKey, checkedKeys, DEFAULT_KEYS, isRefusal, keyName, learnKeyboard, ownMap, sharedMap, type KeySets } from '../../src/input/keys';
import { Btn } from '../../src/sim/buttons';

const changed = (...args: Parameters<typeof changeKey>): KeySets => {
  const result = changeKey(...args);
  if (isRefusal(result)) throw new Error(result.why);
  return result;
};

test('two actions cannot share a key, nor can two players at one keyboard', () => {
  expect(changeKey(DEFAULT_KEYS, 'own', 'tug', 'KeyF')).toEqual({ why: 'taken', by: 'own', action: 'skill' });
  expect(changeKey(DEFAULT_KEYS, 'own', 'tug', 'ArrowUp')).toEqual({ why: 'taken', by: 'own', action: 'jump' });
  expect(changeKey(DEFAULT_KEYS, 'wren', 'tug', 'ArrowUp')).toEqual({ why: 'taken', by: 'bodkin', action: 'jump' });
  // Alone and together are never at the same time.
  expect(changed(DEFAULT_KEYS, 'wren', 'tug', 'KeyC').wren.tug).toEqual(['KeyC']);
  // The same key again changes nothing.
  expect(changed(DEFAULT_KEYS, 'wren', 'tug', 'KeyE')).toEqual(DEFAULT_KEYS);
});

test('a key that is changed is used in place of the old ones', () => {
  const keys = changed(DEFAULT_KEYS, 'own', 'jump', 'KeyG');
  expect(ownMap(keys).KeyG).toEqual([Btn.Jump, Btn.Jump]);
  expect(ownMap(keys).Space).toBeUndefined();
  expect(sharedMap(changed(DEFAULT_KEYS, 'bodkin', 'skill', 'KeyL')).KeyL).toEqual([0, Btn.Skill]);
  // And what was free by that can be taken.
  expect(changed(keys, 'own', 'tug', 'Space').own.tug).toEqual(['Space']);
});

test('keys that the browser, the menu, the sound or the signals need are refused', () => {
  for (const code of ['Escape', 'Tab', 'F5', 'ControlRight', 'AltLeft', 'MetaLeft', 'Backspace', 'KeyM', 'CapsLock', '']) {
    for (const set of ['own', 'wren', 'bodkin'] as const) expect(changeKey(DEFAULT_KEYS, set, 'jump', code), code).toEqual({ why: 'notFree' });
  }
  expect(changeKey(DEFAULT_KEYS, 'own', 'jump', 'KeyR')).toEqual({ why: 'notFree' });
  expect(changed(DEFAULT_KEYS, 'wren', 'jump', 'KeyR').wren.jump).toEqual(['KeyR']);
});

test('kept keys that are damaged, missing or meet each other are those from the start', () => {
  const mine = changed(changed(DEFAULT_KEYS, 'own', 'jump', 'KeyG'), 'bodkin', 'jump', 'KeyP');
  expect(checkedKeys(JSON.parse(JSON.stringify(mine)))).toEqual(mine);
  const own = DEFAULT_KEYS.own;
  for (const junk of [null, 7, 'x', [], {}, { own: 1 }, { own: { ...own, jump: [] } }, { own: { ...own, jump: ['KeyF'] } }, { own: { ...own, jump: ['Escape'] } }]) {
    expect(checkedKeys(junk), JSON.stringify(junk)).toEqual(DEFAULT_KEYS);
  }
  // Only what is damaged is lost.
  expect(checkedKeys({ ...mine, wren: null })).toEqual({ ...DEFAULT_KEYS, own: mine.own });
  expect(checkedKeys({ ...mine, wren: { ...DEFAULT_KEYS.wren, tug: ['KeyP'] } })).toEqual({ ...DEFAULT_KEYS, own: mine.own });
});

test('every key from the start may be chosen, and has a short name', () => {
  for (const set of ['own', 'wren', 'bodkin'] as const) {
    for (const action of ACTIONS) {
      for (const code of DEFAULT_KEYS[set][action]) {
        expect(isRefusal(changeKey(DEFAULT_KEYS, set, action, code)), code).toBe(false);
        expect(keyName(code)).not.toMatch(/Key|Arrow|Digit/);
      }
    }
  }
});

afterEach(() => void vi.unstubAllGlobals());

test('on a French keyboard keys are named as they are there, and the one with M is not free', async () => {
  const french = new Map([['KeyW', 'z'], ['KeyA', 'q'], ['Semicolon', 'm'], ['Digit1', '&']]);
  vi.stubGlobal('navigator', { keyboard: { getLayoutMap: async () => french } });
  await learnKeyboard();
  expect(['KeyW', 'KeyA', 'KeyD', 'Digit1', 'ArrowUp'].map(keyName)).toEqual(['Z', 'Q', 'D', '1', '↑']);
  expect(changeKey(DEFAULT_KEYS, 'bodkin', 'jump', 'Semicolon')).toEqual({ why: 'notFree' });
  vi.stubGlobal('navigator', {});
  await learnKeyboard();
  expect(keyName('KeyW')).toBe('W');
});

test('chosen keys outlast another layout, and only the key with M on it is the sound’s', async () => {
  const on = async (layout: [string, string][]): Promise<void> => {
    vi.stubGlobal('navigator', { keyboard: { getLayoutMap: async () => new Map(layout) } });
    await learnKeyboard();
  };
  await on([['Semicolon', ';'], ['KeyM', 'm']]);
  const mine = changed(DEFAULT_KEYS, 'bodkin', 'tug', 'Semicolon');
  await on([['Semicolon', 'm'], ['KeyM', ',']]);
  expect(checkedKeys(mine)).toEqual(mine);
  const comma = changed(DEFAULT_KEYS, 'own', 'tug', 'KeyM');
  expect(checkedKeys(comma)).toEqual(comma);
  vi.stubGlobal('navigator', {});
  await learnKeyboard();
  expect(changeKey(DEFAULT_KEYS, 'own', 'tug', 'KeyM')).toEqual({ why: 'notFree' });
  // A keyboard with other letters: the key at that place turns the sound off.
  await on([['KeyM', 'ь']]);
  expect(changeKey(DEFAULT_KEYS, 'own', 'tug', 'KeyM')).toEqual({ why: 'notFree' });
});

test('whoever had changed the key to brace holds on with it now, as there is none to grab any more', () => {
  const { hold: _, ...rest } = DEFAULT_KEYS.own;
  const old = { ...DEFAULT_KEYS, own: { ...rest, brace: ['KeyX'], grab: ['KeyC'] } };
  expect(checkedKeys(old).own).toEqual({ ...rest, hold: ['KeyX'] });
});
