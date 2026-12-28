import { afterEach, expect, test, vi } from 'vitest';
import { DEFAULT_KEYS } from '../../src/input/keys';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

/** A page that is loaded now, in a browser that keeps this. */
async function load(kept: Map<string, string> | null) {
  vi.resetModules();
  const refuse = () => {
    throw new Error('blocked');
  };
  vi.stubGlobal('localStorage', {
    getItem: kept ? (key: string) => kept.get(key) ?? null : refuse,
    setItem: kept ? (key: string, value: string) => void kept.set(key, value) : refuse,
  });
  return import('../../src/app/settings');
}

const USUAL = { hideAddress: false, music: 0.5, effects: 0.8, muted: false, calm: false, keys: DEFAULT_KEYS, names: ['', ''] };

test('settings last from one page to the next', async () => {
  const kept = new Map<string, string>();
  const first = await load(kept);
  expect(first.loadSettings()).toEqual(USUAL);
  first.saveSettings({ hideAddress: true });
  first.saveSettings({ music: 0 });
  expect((await load(kept)).loadSettings()).toEqual({ ...USUAL, hideAddress: true, music: 0 });
});

test('damaged settings are as good as none', async () => {
  for (const junk of ['', '{', 'null', '7', '[]', '{"hideAddress":"yes"}', '{"hideAddress":null}', '{"music":2,"effects":"1","muted":1}', '{"names":["Mia"]}', '{"names":["Mia",7]}', '{"names":["  Mia",""]}', '{"names":["Far too long a name",""]}', '{"calm":1,"keys":{"own":{"jump":[]}}}']) {
    const kept = { get: () => junk, set: () => {} } as unknown as Map<string, string>;
    expect((await load(kept)).loadSettings(), junk).toEqual(USUAL);
  }
});

test('settings kept by an older version keep what they have', async () => {
  const { loadSettings } = await load(new Map([['strange-turn-settings', '{"hideAddress":true}']]));
  expect(loadSettings()).toEqual({ ...USUAL, hideAddress: true });
});

test('where the browser keeps nothing, they last as long as the page', async () => {
  const { loadSettings, saveSettings } = await load(null);
  saveSettings({ hideAddress: true });
  expect(loadSettings()).toEqual({ ...USUAL, hideAddress: true });
});

test('who follows the settings hears of them at once, and of each change until it ends that', async () => {
  const { followSettings, saveSettings } = await load(new Map());
  const heard: number[] = [];
  const end = followSettings(({ music }) => heard.push(music));
  saveSettings({ music: 0.2 });
  end();
  saveSettings({ music: 0.9 });
  expect(heard).toEqual([0.5, 0.2]);
});

test('changed keys last, and can be put back', async () => {
  const kept = new Map<string, string>();
  const keys = { ...DEFAULT_KEYS, own: { ...DEFAULT_KEYS.own, jump: ['KeyG'] } };
  (await load(kept)).saveSettings({ keys });
  const next = await load(kept);
  expect(next.loadSettings().keys).toEqual(keys);
  next.saveSettings({ keys: DEFAULT_KEYS });
  expect((await load(kept)).loadSettings()).toEqual(USUAL);
});

test('the camera is calm where the computer asks for it, until the player chooses', async () => {
  const kept = new Map<string, string>();
  let asks = true;
  vi.stubGlobal('matchMedia', () => ({ matches: asks }));
  const { loadSettings, saveSettings } = await load(kept);
  expect(loadSettings().calm).toBe(true);
  // Another setting is no choice of this one.
  saveSettings({ music: 0.1 });
  asks = false;
  expect(loadSettings().calm).toBe(false);
  saveSettings({ calm: true });
  expect((await load(kept)).loadSettings().calm).toBe(true);
});

test('where the browser is full, a choice lasts as long as the page, and older ones do not come back', async () => {
  const kept = new Map<string, string>();
  const { loadSettings, saveSettings } = await load(kept);
  saveSettings({ music: 0.2 });
  const { getItem } = localStorage;
  vi.stubGlobal('localStorage', { getItem, setItem: () => { throw new Error('full'); } });
  saveSettings({ hideAddress: true });
  saveSettings({ music: 0 });
  expect(loadSettings()).toMatchObject({ hideAddress: true, music: 0 });
  // There is room again.
  vi.stubGlobal('localStorage', { getItem, setItem: (k: string, v: string) => void kept.set(k, v) });
  saveSettings({ effects: 0.3 });
  expect((await load(kept)).loadSettings()).toMatchObject({ hideAddress: true, music: 0, effects: 0.3 });
});

test('what is chosen in another tab counts here too', async () => {
  const listeners: ((e: { key: string | null }) => void)[] = [];
  vi.stubGlobal('addEventListener', (what: string, cb: (typeof listeners)[0]) => what === 'storage' && listeners.push(cb));
  const kept = new Map<string, string>();
  const { followSettings, loadSettings } = await load(kept);
  const heard: boolean[] = [];
  followSettings(({ muted }) => heard.push(muted));
  kept.set('strange-turn-settings', JSON.stringify({ ...loadSettings(), muted: true }));
  for (const listen of listeners) listen({ key: 'something-else' });
  expect(heard).toEqual([false]);
  for (const listen of listeners) listen({ key: 'strange-turn-settings' });
  expect(heard).toEqual([false, true]);
});

test('names last', async () => {
  const kept = new Map<string, string>();
  (await load(kept)).saveSettings({ names: ['Mia', ''] });
  expect((await load(kept)).loadSettings()).toEqual({ ...USUAL, names: ['Mia', ''] });
});
