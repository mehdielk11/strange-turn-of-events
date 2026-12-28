import type { Settings, SettingsStore } from '../app/settings';
import { ACTIONS, changeKey, DEFAULT_KEYS, isRefusal, keyName, keyNames, type Action, type SetName } from '../input/keys';
import { cleanName, MAX_NAME, shownNames, USUAL_NAMES, type Names } from '../net/names';
import { caps } from './controls';
import { announce, button, el, heading, setText } from './dom';
import type { Screen } from './lobby';
import * as words from './words';

/** Tells `use` of the settings now, and when they change, until this has left the page. */
function follow(store: SettingsStore, root: HTMLElement, use: (settings: Settings) => void): void {
  use(store.now());
  let isNow = true;
  const end = store.follow((settings) => {
    if (isNow) return;
    if (root.isConnected) use(settings);
    else end();
  });
  isNow = false;
}

/**
 * Everything that can be chosen. It takes effect at once, so there is nothing to confirm. `inRoom`: a friend is
 * connected already, and so may know the address. It can't be hidden any more, and is not offered.
 */
export function settingsScreen(store: SettingsStore, go: { keys: () => void; back: () => void }, inRoom = false): Screen {
  const text = words.settings;
  const title = heading(text.title);
  const { save } = store;
  const uses: ((settings: Settings) => void)[] = [];
  const volume = (name: 'music' | 'effects'): HTMLElement => {
    const input = el('input', { type: 'range', min: '0', max: '100', step: '5' });
    const shown = el('output');
    uses.push((settings) => {
      input.value = String(Math.round(settings[name] * 100));
      setText(shown, `${input.value}%`);
    });
    input.addEventListener('input', () => save({ [name]: Number(input.value) / 100 }));
    return el('label', { className: 'volume' }, el('span', {}, text[name]), input, shown);
  };
  const choice = (name: 'muted' | 'calm' | 'hideAddress'): HTMLElement => {
    const input = el('input', { type: 'checkbox' });
    uses.push((settings) => (input.checked = settings[name]));
    const about = el('p', { id: `${name}-about` }, text[`${name}About`]);
    input.setAttribute('aria-describedby', about.id);
    input.addEventListener('change', () => save({ [name]: input.checked }));
    return el('div', { className: 'choice' }, el('label', {}, input, text[name]), about);
  };
  const nameField = (hero: 0 | 1): HTMLElement => {
    const input = el('input', { type: 'text', maxLength: MAX_NAME, placeholder: USUAL_NAMES[hero], autocomplete: 'off', spellcheck: false });
    input.setAttribute('aria-describedby', 'names-about');
    // Not while it is typed in: a space at the end would be gone before the next letter comes.
    uses.push(({ names }) => document.activeElement !== input && (input.value = names[hero]));
    input.addEventListener('input', () => {
      const names: [string, string] = [...store.now().names];
      names[hero] = cleanName(input.value);
      save({ names });
    });
    input.addEventListener('change', () => (input.value = store.now().names[hero]));
    return el('label', { className: words.HEROES[hero] }, el('span', {}, text.nameOf(USUAL_NAMES[hero])), input);
  };
  const names = el('div', { className: 'names', role: 'group', ariaLabel: text.names }, nameField(0), nameField(1), el('p', { id: 'names-about' }, text.namesAbout));
  const root = el(
    'section',
    { className: 'panel settings' },
    title,
    names,
    volume('music'),
    volume('effects'),
    choice('muted'),
    choice('calm'),
    ...(inRoom ? [] : [choice('hideAddress')]),
    el('div', { className: 'row' }, button(text.done, go.back, 'main'), button(text.keys, go.keys)),
  );
  follow(store, root, (settings) => uses.forEach((use) => use(settings)));
  return { root, title, back: go.back };
}

const SETS: readonly SetName[] = ['own', 'wren', 'bodkin'];
const heroOf = (set: SetName): 0 | 1 | null => (set === 'own' ? null : set === 'wren' ? 0 : 1);

/** Where each action gets another key. */
export function keysScreen(store: SettingsStore, back: () => void): Screen {
  const text = words.keys;
  const title = heading(text.title);
  const said = el('p', { className: 'said' }, text.about);
  const say = (what: string): void => {
    setText(said, what);
    announce(what);
  };
  /** Ends the wait for a key. */
  let waiting: AbortController | null = null;

  const buttons = new Map<string, HTMLButtonElement>();
  const names = (): Names => shownNames(store.now().names);
  const show = (): void => {
    const { keys } = store.now();
    const sets = text.sets(names());
    for (const set of SETS) {
      for (const action of ACTIONS) {
        const names = keyNames(keys[set][action]);
        const b = buttons.get(`${set} ${action}`)!;
        b.replaceChildren(...caps(names));
        b.ariaLabel = `${sets[set]}, ${words.actionName(action, heroOf(set))}: ${names.join(', ')}`;
        b.classList.remove('waits');
      }
    }
  };
  const use = (set: SetName, action: Action, code: string): void => {
    const result = changeKey(store.now().keys, set, action, code);
    const name = keyName(code);
    if (!isRefusal(result)) {
      store.save({ keys: result });
      return say(text.changed(name, words.actionName(action, heroOf(set))));
    }
    if (result.why === 'notFree') return say(text.notFree(name));
    const whose = result.by === set ? '' : `${names()[heroOf(result.by)!]}’s `;
    say(text.taken(name, whose, words.actionName(result.action, heroOf(result.by))));
  };
  const wait = (set: SetName, action: Action): void => {
    waiting?.abort();
    const { signal } = (waiting = new AbortController());
    const b = buttons.get(`${set} ${action}`)!;
    show();
    b.replaceChildren(text.press);
    b.classList.add('waits');
    say(text.pressing);
    const end = (): void => {
      waiting!.abort();
      waiting = null;
      show();
    };
    // Before anybody else hears of it: this key is only named, not used.
    window.addEventListener(
      'keydown',
      (e) => {
        e.preventDefault();
        e.stopImmediatePropagation();
        // The one that pressed the button may still be down.
        if (e.repeat) return;
        end();
        if (e.code === 'Escape') say(text.about);
        else use(set, action, e.code);
        show();
        window.addEventListener('keyup', (up) => up.preventDefault(), { once: true, capture: true });
      },
      { signal, capture: true },
    );
    b.addEventListener('blur', () => { end(); say(text.about); }, { signal });
  };

  const column = (set: SetName): HTMLElement =>
    el(
      'div',
      { className: `keySet ${set}` },
      el('h2', {}, text.sets(names())[set]),
      ...ACTIONS.map((action) => {
        const b = button('', () => wait(set, action));
        buttons.set(`${set} ${action}`, b);
        return el('div', { className: 'keyRow' }, el('span', {}, words.actionName(action, heroOf(set))), b);
      }),
    );
  const root = el(
    'section',
    { className: 'panel changeKeys' },
    title,
    said,
    el('div', { className: 'keySets' }, ...SETS.map(column)),
    el(
      'div',
      { className: 'row' },
      button(words.settings.done, back, 'main'),
      button(text.reset, () => {
        store.save({ keys: DEFAULT_KEYS });
        say(text.wasReset);
      }),
    ),
  );
  // Not while a key is waited for: what stands there says so.
  follow(store, root, () => {
    if (!waiting) show();
  });
  return { root, title, back };
}
