/** All words that players see, except those drawn into the picture and those of the grey room. */

type Hero = 0 | 1;

export const TITLE = 'Strange Turn Of Events';
export const HEROES = ['Wren', 'Bodkin'] as const;

export const start = {
  about: 'Two heroes, one chain. Play with a friend, each on your own computer.',
  play: 'Play together',
  making: 'Making a room…',
  tooMany: 'Too many rooms were made from here just now. Wait a minute, then try again.',
  noServer: 'The game’s server can’t be reached. Check your internet connection, then try again.',
};

export const settings = {
  title: 'Settings',
  hideAddress: 'Hide my address',
  hideAddressAbout:
    'Your computer talks to your friend’s directly, so it could find out your internet address. With this on it can’t, but the game may be a little slower.',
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
  problem: { title: 'The game had a problem and stopped', about: 'Your friend was told that you left. You can go back to the room and start again.', again: 'Go back to the room' },
};

export const game = {
  you: (hero: Hero) => `You are ${HEROES[hero]}`,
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
  won: 'You made it!',
  again: 'Play again',
  againAbout: 'To play again, you both press the button.',
  againWaiting: 'Waiting for your friend to press it too.',
};

/** What the heroes say, by the keys that the rooms use. Under ten words each. */
export const bubbles: Readonly<Record<string, string>> = {
  liftOver: 'Who hangs people over walls like washing?',
  liftDown: 'I have been told I’m a heavy conversation partner.',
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
};

/** `pad` is what does the same on a gamepad, if there is anything. */
export type Control = { keys: string[]; pad?: string; does: string };

/** What each key does in play. Without a hero, for both. */
export function keysOf(hero: Hero | null): Control[] {
  return [
    { keys: ['A', 'D', '←', '→'], pad: 'Left stick', does: 'move' },
    { keys: ['Space', 'W', '↑'], pad: 'A', does: 'jump' },
    { keys: ['S'], pad: 'Left trigger', does: 'hold to brace' },
    { keys: ['E'], pad: 'X', does: 'tug, or hold to climb' },
    { keys: ['C', 'Shift'], pad: 'Right trigger', does: 'hold on to a wall' },
    { keys: ['F'], pad: 'B', does: hero === null ? 'hold to glow, or be heavy' : hero === 0 ? 'hold to glow' : 'hold to be heavy' },
    { keys: ['Backspace'], does: 'both hold to start again' },
  ];
}

/** What tells the friend something without a microphone. */
export const signalKeys: Control[] = [
  { keys: ['Q'], pad: 'Y', does: 'point, also with the mouse' },
  { keys: ['R'], pad: 'D-pad up', does: 'count: 3, 2, 1, GO!' },
  { keys: ['1'], does: 'cheer' },
  { keys: ['2'], does: 'sorry' },
  { keys: ['3'], does: 'laugh' },
  { keys: ['4'], does: 'panic' },
];
export const moreKeys: Control = { keys: ['Tab'], does: 'hold to see all keys' };

export const controls = {
  title: 'Controls',
  keyboard: 'Keyboard',
  gamepad: 'Gamepad',
  play: 'Move together',
  talk: 'Talk without a microphone',
};
