/** What a player has chosen. This browser keeps it; it is never sent anywhere. */
export type Settings = { hideAddress: boolean };

const KEY = 'strange-turn-settings';
/** For when the browser keeps nothing. */
let chosen: Settings = { hideAddress: false };

export function loadSettings(): Settings {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    const { hideAddress } = Object(kept) as Partial<Settings>;
    if (typeof hideAddress === 'boolean') chosen = { hideAddress };
  } catch {
    // Storage is blocked, or what it holds is damaged.
  }
  return chosen;
}

export function saveSettings(settings: Settings): void {
  chosen = settings;
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Then they last as long as this page.
  }
}
