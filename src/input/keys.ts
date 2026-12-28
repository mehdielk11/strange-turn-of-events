import { Btn, type Buttons } from '../sim/buttons';

/** What a player can do with the keys, in the order in which it is shown. */
export const ACTIONS = ['left', 'right', 'jump', 'brace', 'tug', 'grab', 'skill'] as const;
export type Action = (typeof ACTIONS)[number];
/** The keys for each action, by their place on the keyboard: `KeyboardEvent.code`. Never none. */
export type KeySet = Readonly<Record<Action, readonly string[]>>;
/** `own`: the whole keyboard for one player. The other two are for one keyboard that both share. */
export type KeySets = Readonly<Record<'own' | 'wren' | 'bodkin', KeySet>>;
export type SetName = keyof KeySets;

export const DEFAULT_KEYS: KeySets = {
  own: {
    left: ['KeyA', 'ArrowLeft'],
    right: ['KeyD', 'ArrowRight'],
    jump: ['Space', 'KeyW', 'ArrowUp'],
    brace: ['KeyS'],
    tug: ['KeyE'],
    // Pressing Shift five times brings up a question of Windows, so there is another one.
    grab: ['KeyC', 'ShiftLeft', 'ShiftRight'],
    skill: ['KeyF'],
  },
  wren: { left: ['KeyA'], right: ['KeyD'], jump: ['KeyW', 'Space'], brace: ['KeyS'], tug: ['KeyE'], grab: ['KeyQ'], skill: ['KeyF'] },
  // Not Ctrl: with Wren's W it would close the tab. Nor the right Shift: Windows takes offence when that is held for long.
  bodkin: { left: ['ArrowLeft'], right: ['ArrowRight'], jump: ['ArrowUp'], brace: ['ArrowDown'], tug: ['Period'], grab: ['Comma'], skill: ['Slash'] },
};

/** Both hold it to start the room again. It can't be changed, so that it is the same for both. */
export const RESET_KEY = 'Backspace';

/** What can be chosen: no key that the browser, the computer or the menu takes for itself. */
const FREE = /^(Key[A-Z]|Digit\d|Arrow(Left|Right|Up|Down)|Numpad\w+|Space|Enter|Shift(Left|Right)|Comma|Period|Slash|Semicolon|Quote|Backquote|Bracket(Left|Right)|Backslash|Intl\w+|Minus|Equal)$/;
/** Alone at the keyboard, a player talks to the friend with these. */
const TALK = ['KeyQ', 'KeyR', 'Digit1', 'Digit2', 'Digit3', 'Digit4'];

const isUsable = (set: SetName, code: string): boolean => FREE.test(code) && !(set === 'own' && TALK.includes(code));
/** The sound is turned on and off with M, wherever this keyboard has it, and where it has other letters at that place. */
const isFree = (set: SetName, code: string): boolean => {
  const name = keyName(code);
  return isUsable(set, code) && name !== 'M' && !(code === 'KeyM' && name.charCodeAt(0) > 127);
};

/** The sets whose keys may not meet: those that are used at the same time. */
const together = (set: SetName): SetName[] => (set === 'own' ? ['own'] : ['wren', 'bodkin']);

/** Why a key can't be used. */
export type Refusal = { why: 'notFree' } | { why: 'taken'; by: SetName; action: Action };

/** The sets with this key, and no other, for an action; or why that can't be. */
export function changeKey(sets: KeySets, set: SetName, action: Action, code: string): KeySets | Refusal {
  if (!isFree(set, code)) return { why: 'notFree' };
  for (const by of together(set)) {
    const taken = ACTIONS.find((a) => sets[by][a].includes(code) && !(by === set && a === action));
    if (taken) return { why: 'taken', by, action: taken };
  }
  return { ...sets, [set]: { ...sets[set], [action]: [code] } };
}

export const isRefusal = (result: KeySets | Refusal): result is Refusal => 'why' in result;

/**
 * Sets that were kept somewhere. What is damaged there, or would leave a hero without a key, is as it was at first. What
 * is written on the keys does not matter here: that is not known at once, and changes with the layout.
 */
export function checkedKeys(kept: unknown): KeySets {
  const found = Object(kept) as Partial<Record<SetName, unknown>>;
  const read = (set: SetName): KeySet | null => {
    const keys = Object(found[set]) as Record<Action, unknown>;
    const isGood = ACTIONS.every((a) => Array.isArray(keys[a]) && keys[a].length > 0 && keys[a].every((code) => typeof code === 'string' && isUsable(set, code)));
    return isGood ? (Object.fromEntries(ACTIONS.map((a) => [a, [...(keys[a] as string[])]])) as unknown as KeySet) : null;
  };
  const isClear = (...sets: KeySet[]): boolean => {
    const codes = sets.flatMap((keys) => ACTIONS.flatMap((a) => keys[a]));
    return new Set(codes).size === codes.length;
  };
  const [own, wren, bodkin] = [read('own'), read('wren'), read('bodkin')];
  const shared = wren && bodkin && isClear(wren, bodkin) ? { wren, bodkin } : { wren: DEFAULT_KEYS.wren, bodkin: DEFAULT_KEYS.bodkin };
  return { own: own && isClear(own) ? own : DEFAULT_KEYS.own, ...shared };
}

/** What each key presses, for Wren and for Bodkin. */
export type KeyMap = Readonly<Record<string, readonly [wren: Buttons, bodkin: Buttons]>>;

const BUTTON: Record<Action, Buttons> = {
  left: Btn.Left,
  right: Btn.Right,
  jump: Btn.Jump,
  brace: Btn.Brace,
  tug: Btn.Tug,
  grab: Btn.Grab,
  skill: Btn.Skill,
};

const mapOf = (set: KeySet, press: (button: Buttons) => [Buttons, Buttons]): [string, [Buttons, Buttons]][] =>
  ACTIONS.flatMap((action) => set[action].map((code): [string, [Buttons, Buttons]] => [code, press(BUTTON[action])]));
const RESET: [string, [Buttons, Buttons]] = [RESET_KEY, [Btn.Reset, Btn.Reset]];

/** The whole keyboard for one player, whichever hero that is. */
export const ownMap = ({ own }: KeySets): KeyMap => Object.fromEntries([...mapOf(own, (b) => [b, b]), RESET]);
/** Both players on one keyboard. */
export const sharedMap = ({ wren, bodkin }: KeySets): KeyMap =>
  Object.fromEntries([...mapOf(wren, (b) => [b, 0]), ...mapOf(bodkin, (b) => [0, b]), RESET]);

const NAMES: Record<string, string> = {
  ArrowLeft: '←',
  ArrowRight: '→',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ShiftLeft: 'Shift',
  ShiftRight: 'Right Shift',
  Comma: ',',
  Period: '.',
  Slash: '/',
  Semicolon: ';',
  Quote: '’',
  Backquote: '`',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Minus: '-',
  Equal: '=',
};

/** What is written on the keys of this keyboard, where the browser tells. */
let written: { get(code: string): string | undefined } | null = null;

/** Asks the browser what is written on the keys: a French keyboard has Z where others have W. */
export async function learnKeyboard(): Promise<void> {
  const { keyboard } = navigator as { keyboard?: { getLayoutMap?(): Promise<NonNullable<typeof written>> } };
  try {
    written = (await keyboard?.getLayoutMap?.()) ?? null;
  } catch {
    // Then the names are those of an English keyboard.
  }
}

/** A key's name, as on the keyboard. */
export function keyName(code: string): string {
  // A French keyboard has them with Shift.
  if (code.startsWith('Digit')) return code.slice(5);
  const here = written?.get(code);
  if (here?.trim()) return here.toUpperCase();
  return NAMES[code] ?? code.replace(/^Key/, '').replace(/^Numpad/, 'Num ');
}

/** The names of keys that do the same. Both Shift keys are one name then. */
export const keyNames = (codes: readonly string[]): string[] =>
  [...new Set(codes.map((code) => (code.startsWith('Shift') && codes.length > 1 ? 'Shift' : keyName(code))))];
