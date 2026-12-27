/** What a player has chosen. This browser keeps it; it is never sent anywhere. */
export type Settings = {
  hideAddress: boolean;
  /** How loud, from 0 to 1. */
  music: number;
  effects: number;
  /** No sound at all, whatever the volumes. */
  muted: boolean;
};

const KEY = 'strange-turn-settings';
/** For when the browser keeps nothing. */
let chosen: Settings = { hideAddress: false, music: 0.5, effects: 0.8, muted: false };
const followers = new Set<(settings: Settings) => void>();

const isVolume = (v: unknown): v is number => typeof v === 'number' && v >= 0 && v <= 1;

export function loadSettings(): Settings {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    const { hideAddress, music, effects, muted } = Object(kept) as Partial<Settings>;
    chosen = {
      hideAddress: typeof hideAddress === 'boolean' ? hideAddress : chosen.hideAddress,
      music: isVolume(music) ? music : chosen.music,
      effects: isVolume(effects) ? effects : chosen.effects,
      muted: typeof muted === 'boolean' ? muted : chosen.muted,
    };
  } catch {
    // Storage is blocked, or what it holds is damaged.
  }
  return chosen;
}

/** Keeps these, or only some of them, and uses them at once. */
export function saveSettings(changed: Partial<Settings>): void {
  chosen = { ...loadSettings(), ...changed };
  try {
    localStorage.setItem(KEY, JSON.stringify(chosen));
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
