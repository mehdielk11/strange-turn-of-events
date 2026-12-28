import { DEFAULT_KEYS, type KeySets } from '../input/keys';
import type { Names } from '../net/names';
import { el } from './dom';
import * as words from './words';

export const caps = (keys: string[]): HTMLElement[] => keys.map((key) => el('kbd', {}, key));

function table(title: string, list: words.Control[], hasPad = true): HTMLElement {
  const names = [title, words.controls.keyboard, ...(hasPad ? [words.controls.gamepad] : [])];
  return el(
    'table',
    {},
    el('thead', {}, el('tr', {}, ...names.map((name) => el('th', { scope: 'col' }, name)))),
    el(
      'tbody',
      {},
      ...list.map(({ keys, pad, does }) =>
        el(
          'tr',
          {},
          el('th', { scope: 'row' }, does),
          el('td', {}, ...caps(keys)),
          ...(hasPad ? [el('td', {}, ...(pad ? [el('kbd', { className: 'pad' }, pad)] : []))] : []),
        ),
      ),
    ),
  );
}

/** What one hero's player presses on a keyboard that both share. */
export const sharedKeys = (hero: 0 | 1, keys: KeySets): words.Control[] =>
  words.keysOf(hero, hero === 0 ? keys.wren : keys.bodkin).filter((control) => control !== words.resetKey);

/** All that can be pressed, on the keyboard and on a gamepad: for one hero, or for both as long as none is chosen. */
export function controls(hero: 0 | 1 | null, keys: KeySets = DEFAULT_KEYS): HTMLElement {
  return el('div', { className: 'controls' }, table(words.controls.play, words.keysOf(hero, keys.own)), table(words.controls.talk, words.signalKeys()));
}

/** The same for two players at one keyboard. */
export function sharedControls(keys: KeySets, names: Names): HTMLElement {
  return el(
    'div',
    { className: 'controls' },
    table(names[0], [...sharedKeys(0, keys), words.resetTogether], false),
    table(names[1], sharedKeys(1, keys), false),
  );
}
