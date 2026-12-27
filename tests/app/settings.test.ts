import { afterEach, expect, test, vi } from 'vitest';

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

const USUAL = { hideAddress: false, music: 0.5, effects: 0.8, muted: false };

test('settings last from one page to the next', async () => {
  const kept = new Map<string, string>();
  const first = await load(kept);
  expect(first.loadSettings()).toEqual(USUAL);
  first.saveSettings({ hideAddress: true });
  first.saveSettings({ music: 0 });
  expect((await load(kept)).loadSettings()).toEqual({ ...USUAL, hideAddress: true, music: 0 });
});

test('damaged settings are as good as none', async () => {
  for (const junk of ['', '{', 'null', '7', '[]', '{"hideAddress":"yes"}', '{"hideAddress":null}', '{"music":2,"effects":"1","muted":1}']) {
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
