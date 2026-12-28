import { checkedKeys, DEFAULT_KEYS, type KeySets } from '../input/keys';

/** What a player has chosen. This browser keeps it; it is never sent anywhere. */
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
};

const KEY = 'strange-turn-settings';
/** Whether the player has told the computer to show less movement. */
const wantsCalm = (): boolean => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
/** What the player chose for `calm`. */
let calmChosen: boolean | undefined;
/** For when the browser keeps nothing. */
let chosen: Settings = { hideAddress: false, music: 0.5, effects: 0.8, muted: false, calm: wantsCalm(), keys: DEFAULT_KEYS };
const followers = new Set<(settings: Settings) => void>();

const isVolume = (v: unknown): v is number => typeof v === 'number' && v >= 0 && v <= 1;

export function loadSettings(): Settings {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    const { hideAddress, music, effects, muted, calm, keys } = Object(kept) as Partial<Settings>;
    if (typeof calm === 'boolean') calmChosen = calm;
    chosen = {
      hideAddress: typeof hideAddress === 'boolean' ? hideAddress : chosen.hideAddress,
      music: isVolume(music) ? music : chosen.music,
      effects: isVolume(effects) ? effects : chosen.effects,
      muted: typeof muted === 'boolean' ? muted : chosen.muted,
      calm: calmChosen ?? wantsCalm(),
      keys: keys === undefined ? chosen.keys : checkedKeys(keys),
    };
  } catch {
    // Storage is blocked, or what it holds is damaged.
  }
  return chosen;
}

/** Keeps these, or only some of them, and uses them at once. */
export function saveSettings(changed: Partial<Settings>): void {
  chosen = { ...loadSettings(), ...changed };
  calmChosen = changed.calm ?? calmChosen;
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...chosen, calm: calmChosen }));
  } catch {
    // Then they last as long as this page.
  }
  for (const follow of followers) follow(chosen);
}

/** Tells of the settings now and whenever they are changed on this page. Returns what ends that. */
export function followSettings(follow: (settings: Settings) => void): () => void {
  followers.add(follow);
  follow(loadSettings());
  return () => void followers.delete(follow);
}
