/** All words that players see, except those drawn into the picture and those of the grey room. */

import { DEFAULT_KEYS, keyName, keyNames, type Action, type KeySet, type SetName } from '../input/keys';
import type { Tale } from '../app/story';
import type { Names } from '../net/names';
import type { Way } from '../sim/world';

type Hero = 0 | 1;

export const TITLE = 'Strange Turn Of Events';
/** How the style sheet knows the heroes, whatever the players call them. */
export const HEROES = ['wren', 'bodkin'] as const;

export const start = {
  about: 'Two heroes, one chain, and a tower that would rather lie down.',
  play: 'Play together',
  playAbout: 'With a friend, each on your own computer',
  needsKeys: 'You need a computer for this: it is played with a keyboard or a gamepad.',
  oneKeyboard: 'Play on one keyboard',
  oneKeyboardAbout: 'Side by side at this computer',
  making: 'Making a room…',
  tooMany: 'Too many rooms were made from here just now. Wait a minute, then try again.',
  noServer: 'The game’s server can’t be reached. Check your internet connection, then try again.',
};

/** The ways to play, and what makes each of them different. */
export const ways: Record<Way, { name: string; about: string }> = {
  lanterns: { name: 'With lanterns', about: 'You may light two lanterns on each climb, and start again from there.' },
  cursed: { name: 'Cursed', about: 'No lanterns. However far you fall, you climb that again.' },
  helping: { name: 'Helping hand', about: 'Hands hold on twice as long, and there are as many lanterns as you like.' },
};
export const wayTitle = 'How do you want to climb?';
/** For who comes by a link, where the way is chosen already. */
export const wayIs = (way: Way): string => `${ways[way].name}: ${ways[way].about}`;

export const settings = {
  title: 'Settings',
  music: 'Wind and music',
  effects: 'Sounds',
  muted: 'No sound at all',
  mutedAbout: 'The M key does the same while you play.',
  calm: 'Calm camera',
  calmAbout: 'No shaking, rolling or zooming.',
  keys: 'Change keys',
  done: 'Done',
  names: 'Names of the heroes',
  nameOf: (usual: string) => `Name of ${usual}`,
  namesAbout: 'Leave one empty to go back to the usual name. A friend sees them too.',
  hideAddress: 'Hide my address',
  hideAddressAbout:
    'Your friend’s computer can’t find out your internet address, but the game may be a little slower.',
};

export const join = {
  title: 'A friend wants to play with you',
  join: 'Join',
};

export const lobby = {
  noFriend: 'Waiting for your friend',
  friendDropped: 'Your friend’s connection broke. Waiting for them to come back',
  noServer: 'The game’s server can’t be reached. Trying again…',
  chooseHero: 'Your friend is here. Choose your hero',
  pressReady: 'Press Ready when you are',
  friendIsReady: 'Your friend is ready. Press Ready when you are',
  friendNotReady: 'You are ready. Waiting for your friend to be ready',
  notReadyYet: 'Your friend hasn’t pressed Ready yet. They may still be choosing, or in another game.',
  friendLeft: 'Your friend left the game.',
  friendLost: 'Your friend hasn’t come back yet',
  otherVersion: 'Your friend has a different version of the game. You both need to refresh the page.',
  link: 'Send your friend this link',
  copy: 'Copy link',
  copied: 'Copied',
  notCopied: (key: string) => `Your browser did not allow copying. The link is selected: press ${key} + C.`,
  heroes: 'Heroes',
  skills: [
    'Glow: her lantern makes ghost platforms solid.',
    'Heavy: he weighs four times as much, for as long as he likes.',
  ],
  free: 'Free',
  yours: 'You',
  friends: 'Your friend',
  ready: 'Ready',
  heroFirst: 'Choose a hero first',
  goesOn: 'The game goes on in the furthest room that you have both come to, unless one of you starts from the beginning.',
  anew: 'Start from the beginning',
  isAnew: 'You will both start from the beginning.',
};

export const joining = 'Joining…';
export const connecting = 'Connecting you to your friend…';
export const loading = 'Loading the game…';

export const back = 'Back to start';
export const tryAgain = 'Try again';
export const refresh = 'Refresh the page';

/** What ends a visit to a room, by the reason that `RoomClient` gives. */
export const endings = {
  badLink: { title: 'This link isn’t right', about: 'Part of it may be missing. Copy the whole link again, or ask your friend for a new one.' },
  full: {
    title: 'This room is full',
    about: 'Two people are playing here already. If one of them was you, in another tab, try again in a minute.',
  },
  gone: { title: 'This link no longer works', about: 'A room closes ten minutes after everyone has left. Start a new one and send your friend its link.' },
  version: { title: 'Please refresh the page', about: 'You and your friend have different versions of the game. You both need to refresh.' },
  relay: {
    title: 'Your address can’t be hidden right now',
    about: 'So you were not connected. You can try again, or play without hiding it.',
    without: 'Play without hiding it',
  },
  server: { title: 'The game’s server can’t be reached', about: 'Check your internet connection, then try again.' },
  picture: {
    title: 'The picture can’t start',
    about: 'Your browser’s graphics seem to be turned off. In its settings, turn on graphics acceleration, start the browser again, and open this link once more.',
  },
  replaced: { title: 'You are playing in another tab', about: 'You can close this one.', here: 'Play here instead' },
  noWay: {
    title: 'Could not connect to your friend',
    about: 'Your two computers did not find a way to each other. Some networks, such as those at work or school, don’t allow it.',
  },
  problemHere: { title: 'The game had a problem and stopped', about: 'The room that you were in is kept. You can go on from there.', again: 'Go on' },
  notLoaded: { title: 'The game could not be loaded', about: 'Check your internet connection, then refresh the page.' },
  problem: { title: 'The game had a problem and stopped', about: 'Your friend was told that you left. You can go back to the room and start again.', again: 'Go back to the room' },
};

export const keys = {
  title: 'Change keys',
  about: 'Choose a key to change it, then press the new one.',
  sets: ([wren, bodkin]: Names) => ({ own: 'With a friend far away', wren: `One keyboard: ${wren}`, bodkin: `One keyboard: ${bodkin}` }) satisfies Record<SetName, string>,
  press: 'Press a key',
  pressing: 'Press the new key now, or Escape to leave it as it is.',
  notFree: (key: string) => `${key} is used for something else. Choose another key.`,
  taken: (key: string, who: string, action: string) => `${key} is already ${who}“${action}”. Choose another key, or change that one first.`,
  changed: (key: string, action: string) => `${key} is now “${action}”.`,
  reset: 'Reset to defaults',
  wasReset: 'All keys are as they were at first.',
};

export const oneKeyboard = {
  title: 'One keyboard, two heroes',
  about: 'Decide who sits on which side. You are chained together, so be nice.',
  sides: ['Left side', 'Right side'],
  both: 'Hold Backspace to start a room again. Escape opens the menu.',
  start: 'Start',
  goOn: 'Go on where you were',
  anew: 'Start from the beginning',
  back: 'Back',
};

export const menu = {
  title: 'Paused',
  titleOnline: 'Menu',
  online: 'The game goes on for your friend while this is open.',
  goOn: 'Continue',
  restart: 'Restart room',
  leave: 'Leave the game',
};

/** Seconds, as on a clock. */
export function clock(seconds: number): string {
  const [h, m, s] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, Math.floor(seconds) % 60];
  const two = (n: number): string => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}

/** The ending, told by what was counted. */
export function endingOf({ falls, dragged }: Tale, [first, second]: Names): { falls: string; dragged: string; verdict: string } {
  const [wren, bodkin] = dragged.map(Math.round);
  const metres = (n: number): string => (n === 1 ? '1 metre' : `${n} metres`);
  const isEven = Math.abs(wren - bodkin) <= 0.1 * Math.max(wren, bodkin);
  return {
    falls: falls === 0 ? 'None. The tower is offended.' : falls === 1 ? '1. Nobody saw it.' : falls < 15 ? `${falls}. All of them on purpose.` : `${falls}. The floor knows you by name.`,
    dragged: `${second} pulled ${first} ${metres(wren)}. ${first} pulled ${second} ${metres(bodkin)}.`,
    verdict: isEven
      ? 'So nobody dragged anybody. You were both just going the same way, loudly.'
      : wren > bodkin
        ? 'He calls it escorting a lady. She calls it being luggage.'
        : 'He weighs four times as much. He would like that not to be mentioned.',
  };
}

/** What is told of the climb while it goes on. */
export const climb = {
  metres: (n: number): string => `${n} m`,
  best: (n: number): string => `Best ${n} m`,
  lanterns: (n: number): string => (n > 99 ? 'Lanterns: as many as you like' : `Lanterns: ${n}`),
  toLight: 'To light one, stand side by side, one glowing and one heavy',
  bells: (n: number, all: number): string => `Bells ${n} of ${all}`,
};

export const game = {
  you: (name: string) => `You are ${name}`,
  paused: { me: 'Paused: you switched tab', friend: 'Paused: your friend switched tab' },
  goingOn: 'Going on in 3, 2, 1',
  lost: 'Lost your friend',
  lostAbout: 'Waiting for them to come back',
  seconds: 'seconds left',
  offline: 'Your connection seems to be down',
  offlineAbout: 'Trying again…',
  waiting: 'Waiting for your friend',
  slow: 'Slow connection',
  notFocused: 'Click here to play',
  menu: 'Menu',
  both: ([wren, bodkin]: Names) => `${wren} and ${bodkin}`,
  asking: {
    me: 'Starting the room again: your friend has to hold Backspace too.',
    friend: 'Your friend wants to start the room again. Hold Backspace too.',
  },
  won: 'You made it!',
  time: 'Time',
  falls: 'Falls',
  drags: 'Dragging',
  way: 'Climbed',
  best: 'Best time',
  isRecord: 'This is your best time!',
  bells: 'Bells',
  allBells: (all: number) => `All ${all} of them. The tower hums.`,
  someBells: (n: number, all: number) => `${n} of ${all}. The others are still hiding.`,
  again: 'Play again',
  againAbout: 'To play again, you both press the button.',
  againWaiting: 'Waiting for your friend to press it too.',
};

/** What Wren and Bodkin say after a long fall, by turns. */
export const afterFall: readonly [string[], string[]] = [
  [
    'I liked it up there.',
    'We have met this floor before.',
    'You let go. Or I did. Let’s say the wind.',
    'Nobody saw that. Nobody!',
    'Again. But with less down in it.',
    'My stomach is still up there.',
    'That was a shortcut. In the wrong direction.',
  ],
  [
    'Going down is my strong side.',
    'I broke your fall, miss. And some floor.',
    'Everything went past so quickly.',
    'Shall we call that a practice one?',
    'Gravity again. It never tires.',
    'I counted the floors. All of them.',
    'I have a dent. It is a good dent.',
  ],
];

/** What the heroes say, by the keys that the rooms use. Under ten words each. */
export const bubbles: Readonly<Record<string, string>> = {
  liftOver: 'Who hangs people over walls like washing?',
  liftDown: 'I have been told I’m a heavy conversation partner.',
  liftEdge: 'The edge! One hop, if he stays down there.',
  liftClimb: 'I have you! Step off and climb.',
  liftLight: 'Again? This tower has no manners.',
  liftUp: 'Next time I shall ask for the stairs.',
  bellSign: 'The sign says “Do not swing”. In capitals.',
  bellJump: 'It’s only a very large spoon.',
  bellFell: 'I meant to do that. Mostly.',
  toppleDone: 'That was like that when we came.',
  toppleSorry: 'I shall write them a letter of apology.',
  snapStart: 'One tiny summoning. What could go wrong?',
  snapGallery: 'Miss? I believe your soup is glowing.',
  snapChained: 'I ordered a familiar, not a wardrobe.',
  snapStairs: 'Pleased to meet you. We appear to be attached.',
  climbStart: 'All the way up? With these knees?',
  climbFling: 'One holds, one swings. Let go going up!',
  climbAgain: 'Whoever lands first holds on. Agreed?',
  climbTop: 'Do not look down. Do NOT look down.',
  climbMiddle: 'Halfway! Well. Halfway up the cellar.',
  rottenStart: 'More old wood. I shall breathe in.',
  rottenDoor: 'The way on is under this floor. Bodkin?',
  rottenThrough: 'A door is only a floor with manners.',
  rottenHigh: 'It creaks. Do not be heavy. Please.',
  rottenTop: 'Not one plank was harmed. Hardly one.',
  ghostlyStart: 'Stay close. The stairs are shy.',
  ghostlySlab: 'I am standing on nothing. It is very polite.',
  ghostlyLanding: 'Light on, then fly. No light, no floor.',
  ghostlyAgain: 'My knees would like a real stair.',
  ghostlyTop: 'Good night, ghosts. Lovely stairs.',
  loftStart: 'Somebody hoisted bells up here. By hand.',
  loftFloor: 'One on each side, miss. Then I stamp.',
  loftWall: 'You make a splendid counterweight.',
  loftAgain: 'Same trick. I have been practising being heavy.',
  loftTop: 'I can hear something very large not ringing.',
  fallenStart: 'So the tower is a corridor now.',
  fallenHall: 'It is wide. We need more than one swing.',
  fallenGhost: 'That one is not there. Mind it.',
  fallenWood: 'Old wood in mid-air. Tread like a duchess.',
  fallenTop: 'I miss the days when walls were walls.',
  stormStart: 'My hat! Oh. I have no hat.',
  stormWait: 'It blows, it stops. Wait for the stop.',
  stormWith: 'Too far to swing. Let the wind push!',
  stormHold: 'Hold on to something! Not my nose!',
  stormPeak: 'I can see the sea. And lunch.',
  stormTop: 'So this is up. I had imagined more chairs.',
  stepsStart: 'After you. No, really. I insist.',
  stepsBlock: 'I shall simply not look down. Oh. I looked.',
  stepsIsland: 'Again! Again!',
  stepsEnd: 'Whoever built this owes us some stairs.',
  floorsStart: 'We want to go up, yes?',
  floorsCellar: 'Down is just up with less effort.',
  floorsBlock: 'I have been on a diet of rust, honestly.',
  floorsShaft: 'Even further down. You must be so proud.',
  ghostsStart: 'These stairs are only pretending to be here.',
  ghostsLanding: 'Is it rude to step on a ghost?',
  ghostsDoor: 'Haunted door. Very shy. Bless it.',
  sidewaysStart: 'They have put the stairs on the wall.',
  sidewaysChandelier: 'I dusted this once. From below.',
  sidewaysWindow: 'Who puts a window in a floor?',
  sidewaysEnd: 'I liked it better upright. Slightly.',
  beamStart: 'I smell grass. And a bit of soup.',
  beamLedge: 'You weigh nothing, miss. I mean it kindly.',
  beamSecond: 'Up I go! Mind your knees!',
  beamOutside: 'So. Same time tomorrow?',
  liftWrongSide: 'Wrong side. Shall I break this one too?',
};

/** `pad` is what does the same on a gamepad, if there is anything; `short` is for the line below the picture. */
export type Control = { keys: string[]; pad?: string; does: string; short: string };

/** What each key does in play. Without a hero, for both. */
export function keysOf(hero: Hero | null, set: KeySet = DEFAULT_KEYS.own): Control[] {
  const [left, right] = [keyNames(set.left), keyNames(set.right)];
  // Those that belong together stand together.
  const ways = Array.from({ length: Math.max(left.length, right.length) }, (_, i) => [left[i], right[i]]).flat().filter((key) => key !== undefined);
  const skill = hero === null ? 'hold to glow, or be heavy' : hero === 0 ? 'hold to glow' : 'hold to be heavy';
  return [
    { keys: ways, pad: 'Left stick', does: 'move', short: 'move' },
    { keys: keyNames(set.jump), pad: 'A', does: 'jump', short: 'jump' },
    { keys: keyNames(set.hold), pad: 'Trigger', does: 'hold on: to the floor, or to a wall', short: 'hold on' },
    { keys: keyNames(set.tug), pad: 'X', does: 'tug, or hold to climb', short: 'tug, climb' },
    { keys: keyNames(set.skill), pad: 'B', does: skill, short: hero === null ? 'skill' : hero === 0 ? 'glow' : 'be heavy' },
    resetKey,
  ];
}
export const resetKey: Control = { keys: ['Backspace'], does: 'both hold to start again', short: 'both: start again' };
/** On one keyboard one key does it for both. */
export const resetTogether: Control = { keys: ['Backspace'], does: 'hold to start the room again', short: 'start again' };

/** What an action is called where its key can be changed. Without a hero, for both. */
export const actionName = (action: Action, hero: Hero | null): string =>
  ({
    left: 'go left',
    right: 'go right',
    jump: 'jump',
    hold: 'hold on',
    tug: 'tug, climb',
    skill: hero === null ? 'glow, or be heavy' : hero === 0 ? 'glow' : 'be heavy',
  })[action];

/** What tells the friend something without a microphone. */
export const signalKeys = (): Control[] => [
  { keys: [keyName('KeyQ')], pad: 'Y', does: 'point, also with the mouse', short: 'point' },
  { keys: [keyName('KeyR')], pad: 'D-pad up', does: 'count: 3, 2, 1, GO!', short: 'count' },
  { keys: ['1'], does: 'cheer', short: 'cheer' },
  { keys: ['2'], does: 'sorry', short: 'sorry' },
  { keys: ['3'], does: 'laugh', short: 'laugh' },
  { keys: ['4'], does: 'panic', short: 'panic' },
];
export const moreKeys: Control = { keys: ['Tab'], does: 'hold to see all keys', short: 'all keys' };

export const controls = {
  title: 'Controls',
  keyboard: 'Keyboard',
  gamepad: 'Gamepad',
  play: 'Move together',
  talk: 'Talk without a microphone',
};
