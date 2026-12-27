import { el } from './dom';
import * as words from './words';

/** All that can be pressed, on the keyboard and on a gamepad: for one hero, or for both as long as none is chosen. */
export function controls(hero: 0 | 1 | null): HTMLElement {
  const table = (title: string, list: words.Control[]): HTMLElement =>
    el(
      'table',
      {},
      el('thead', {}, el('tr', {}, ...[title, words.controls.keyboard, words.controls.gamepad].map((name) => el('th', { scope: 'col' }, name)))),
      el(
        'tbody',
        {},
        ...list.map(({ keys, pad, does }) =>
          el(
            'tr',
            {},
            el('th', { scope: 'row' }, does),
            el('td', {}, ...keys.map((key) => el('kbd', {}, key))),
            el('td', {}, ...(pad ? [el('kbd', { className: 'pad' }, pad)] : [])),
          ),
        ),
      ),
    );
  return el('div', { className: 'controls' }, table(words.controls.play, words.keysOf(hero)), table(words.controls.talk, words.signalKeys));
}
