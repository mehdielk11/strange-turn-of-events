import { checkedKeys, DEFAULT_KEYS, type KeySets } from '../input/keys';
import { isNames, NOT_NAMED, type Names } from '../net/names';
import { keep, kept } from './keep';

/** What a player has chosen. This browser keeps it. Only the names are ever sent: to the friend's browser, while they play. */
export type Settings = {
  hideAddress: boolean;
  /** How loud, from 0 to 1. */
  music: number;
  effects: number;
  /** No sound at all, whatever the volumes. */
  muted: boolean;
  /** Less movement of the camera. As the computer has it, until the player chooses. */
  calm: boolean;
  keys: KeySets;
  names: Names;
};

const KEY = 'strange-turn-settings';
/** Whether the player has told the computer to show less movement. */
const wantsCalm = (): boolean => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
/** What the player chose for `calm`. */
let calmChosen: boolean | undefined;
/** For when the browser keeps nothing. */
let chosen: Settings = { hideAddress: false, music: 0.5, effects: 0.8, muted: false, calm: wantsCalm(), keys: DEFAULT_KEYS, names: NOT_NAMED };
const followers = new Set<(settings: Settings) => void>();

const isVolume = (v: unknown): v is number => typeof v === 'number' && v >= 0 && v <= 1;

export function loadSettings(): Settings {
  try {
    const found: unknown = JSON.parse(kept(KEY) ?? 'null');
    const { hideAddress, music, effects, muted, calm, keys, names } = Object(found) as Partial<Settings>;
    if (typeof calm === 'boolean') calmChosen = calm;
    chosen = {
      hideAddress: typeof hideAddress === 'boolean' ? hideAddress : chosen.hideAddress,
      music: isVolume(music) ? music : chosen.music,
      effects: isVolume(effects) ? effects : chosen.effects,
      muted: typeof muted === 'boolean' ? muted : chosen.muted,
      calm: calmChosen ?? wantsCalm(),
      keys: keys === undefined ? chosen.keys : checkedKeys(keys),
      names: isNames(names) ? names : chosen.names,
    };
  } catch {
    // What the browser holds is damaged.
  }
  return chosen;
}

/** Keeps these, or only some of them, and uses them at once. */
export function saveSettings(changed: Partial<Settings>): void {
  chosen = { ...loadSettings(), ...changed };
  calmChosen = changed.calm ?? calmChosen;
  keep(KEY, JSON.stringify({ ...chosen, calm: calmChosen }));
  for (const follow of followers) follow(chosen);
}

// Another tab has changed them, or has cleared all that is kept.
globalThis.addEventListener?.('storage', ({ key }) => {
  if (key !== KEY && key !== null) return;
  const now = loadSettings();
  for (const follow of followers) follow(now);
});

/** Tells of the settings now and whenever they are changed, here or in another tab. Returns what ends that. */
export function followSettings(follow: (settings: Settings) => void): () => void {
  followers.add(follow);
  follow(loadSettings());
  return () => void followers.delete(follow);
}

/** All of this, for the screens on which the settings are changed. */
export const settingsStore = { now: loadSettings, save: saveSettings, follow: followSettings };
export type SettingsStore = typeof settingsStore;
