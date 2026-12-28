import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Settings } from '../../src/app/settings';
import { DEFAULT_KEYS } from '../../src/input/keys';
import { NOT_NAMED } from '../../src/net/names';
import { Menu } from '../../src/ui/menu';
import { keysScreen, settingsScreen } from '../../src/ui/settings';
import { fake, openPage } from './fakePage';

beforeEach(() => void openPage());
afterEach(() => void vi.unstubAllGlobals());

function openMenu(online: boolean, canRestart = true) {
  let settings: Settings = { hideAddress: false, music: 0.5, effects: 0.8, muted: false, calm: false, keys: DEFAULT_KEYS, names: NOT_NAMED };
  const followers = new Set<(s: Settings) => void>();
  const source = {
    now: () => settings,
    save: (changed: Partial<Settings>) => {
      settings = { ...settings, ...changed };
      for (const follow of followers) follow(settings);
    },
    follow: (cb: (s: Settings) => void) => {
      followers.add(cb);
      cb(settings);
      return () => void followers.delete(cb);
    },
  };
  const menu = new Menu([], online, {
    opened: () => {},
    canRestart: () => canRestart,
    restart: () => {},
    leave: () => {},
    settings: (back, keys) => settingsScreen(source, { back, keys }, online),
    keys: (back) => keysScreen(source, back),
  });
  menu.open();
  const root = fake(menu.root);
  return { menu, root, source, followers, focused: () => fake(document.activeElement).seen };
}

test('where there is nothing to restart, the menu does not offer it', () => {
  expect(openMenu(true).root.seen).toContain('Restart room');
  expect(openMenu(true, false).root.seen).not.toContain('Restart room');
});

test('a game with a friend does not offer to hide an address that the friend may have already', () => {
  for (const online of [true, false]) {
    const { root } = openMenu(online);
    root.press('Settings');
    expect(root.seen).toContain('Calm camera');
    expect(root.seen.includes('Hide my address')).toBe(!online);
  }
});

test('going back leads to the button that one came by', () => {
  const { menu, root, focused } = openMenu(false);
  expect(focused()).toBe('Continue');
  root.press('Settings');
  root.press('Change keys');
  menu.back();
  expect(focused()).toBe('Change keys');
  menu.back();
  expect(focused()).toBe('Settings');
});

test('the settings show what is changed elsewhere meanwhile, and hear of nothing once they are left', () => {
  const { root, source, followers, menu } = openMenu(false);
  root.press('Settings');
  const [muted] = root.all('input').filter((e) => 'checked' in e) as unknown as HTMLInputElement[];
  const [music] = root.all('input').filter((e) => 'type' in e && e.type === 'range') as unknown as HTMLInputElement[];
  source.save({ muted: true, music: 0.25 });
  expect(muted.checked).toBe(true);
  expect(music.value).toBe('25');
  const page = root.all('section')[0];
  menu.back();
  page.isConnected = false;
  source.save({ muted: false });
  expect(followers.size).toBe(0);
});

test('changing one key keeps those that another tab has changed meanwhile', () => {
  const listeners: ((e: unknown) => void)[] = [];
  vi.stubGlobal('window', { addEventListener: (what: string, cb: (e: unknown) => void) => what === 'keydown' && listeners.push(cb) });
  const { root, source } = openMenu(false);
  root.press('Settings');
  root.press('Change keys');
  source.save({ keys: { ...DEFAULT_KEYS, wren: { ...DEFAULT_KEYS.wren, jump: ['KeyT'] } } });
  expect(root.seen).toContain('T');
  root.all('button').find((b) => (b as unknown as HTMLElement).ariaLabel?.startsWith('One keyboard: Bodkin, jump'))!.onclick!();
  listeners.at(-1)!({ code: 'KeyI', repeat: false, preventDefault() {}, stopImmediatePropagation() {} });
  expect(source.now().keys.bodkin.jump).toEqual(['KeyI']);
  expect(source.now().keys.wren.jump).toEqual(['KeyT']);
});

test('the settings show the names that were given, and the keys are listed under them', () => {
  const { root, source } = openMenu(false);
  root.press('Settings');
  const [wren, bodkin] = root.all('input') as unknown as HTMLInputElement[];
  expect([wren.value, wren.placeholder, bodkin.value, bodkin.placeholder]).toEqual(['', 'Wren', '', 'Bodkin']);
  source.save({ names: ['', 'Sir Clank'] });
  expect([wren.value, bodkin.value]).toEqual(['', 'Sir Clank']);
  root.press('Change keys');
  expect(root.seen).toContain('One keyboard: Wren');
  expect(root.seen).toContain('One keyboard: Sir Clank');
});
