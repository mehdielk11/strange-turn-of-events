import type { KeySets } from '../input/keys';
import type { Names } from '../net/names';
import type { Way } from '../sim/world';
import { caps, sharedKeys } from './controls';
import { button, el, heading } from './dom';
import { heroPicture } from './heroPicture';
import type { Screen } from './lobby';
import * as words from './words';

/** Both players' keys, before they start. `anew` is there if they have been further than the first room. */
export function oneKeyboardScreen(keys: KeySets, names: Names, go: { start: () => void; anew: (() => void) | null; keys: () => void; back: () => void; way: Way }): Screen {
  const text = words.oneKeyboard;
  const title = heading(text.title);
  const card = (hero: 0 | 1): HTMLElement =>
    el(
      'section',
      { className: `player ${words.HEROES[hero]}` },
      el('header', {}, heroPicture(hero), el('div', {}, el('h2', {}, names[hero]), el('p', {}, text.sides[hero]))),
      el('dl', {}, ...sharedKeys(hero, keys).map(({ keys, does }) => el('div', {}, el('dt', {}, does), el('dd', {}, ...caps(keys))))),
    );
  const root = el(
    'section',
    { className: 'panel oneKeyboard' },
    title,
    el('p', {}, text.about),
    el('p', { className: 'hint' }, words.wayIs(go.way)),
    el('div', { className: 'players' }, card(0), card(1)),
    el('p', {}, text.both),
    el(
      'div',
      { className: 'row' },
      button(go.anew ? text.goOn : text.start, go.start, 'main'),
      ...(go.anew ? [button(text.anew, go.anew)] : []),
      button(words.settings.keys, go.keys),
      button(text.back, go.back),
    ),
  );
  return { root, title, back: go.back };
}
