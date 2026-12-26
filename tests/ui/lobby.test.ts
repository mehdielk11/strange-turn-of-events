import { expect, test } from 'vitest';
import type { Seat } from '../../server/protocol';
import { lobbyStatus } from '../../src/ui/lobby';
import { PausedBy } from '../../src/ui/overlay';

const seat = (more: Partial<Seat> = {}): Seat => ({ taken: true, online: true, hero: null, ready: false, ...more });
const free: Seat = { taken: false, online: false, hero: null, ready: false };
const chosen = seat({ hero: 0 });
const ready = seat({ hero: 0, ready: true });

test.each<[string, Seat, Seat]>([
  ['Waiting for your friend', seat(), free],
  // Also when all is done that can be done alone.
  ['Waiting for your friend', ready, free],
  ['Your friend’s connection broke. Waiting for them to come back', ready, seat({ online: false })],
  ['Your friend is here. Choose your hero', seat(), seat()],
  ['Your friend is here. Choose your hero', seat(), seat({ hero: 1, ready: true })],
  ['Press Ready when you are', chosen, seat({ hero: 1 })],
  ['Your friend is ready. Press Ready when you are', chosen, seat({ hero: 1, ready: true })],
  ['You are ready. Waiting for your friend to be ready', ready, seat({ hero: 1 })],
])('the lobby says "%s"', (words, me, friend) => {
  // From either seat.
  expect(lobbyStatus({ online: true, seat: 0, seats: [me, friend] })).toBe(words);
  expect(lobbyStatus({ online: true, seat: 1, seats: [friend, me] })).toBe(words);
});

test('without the server the lobby says that, whatever it knew', () => {
  expect(lobbyStatus({ online: false, seat: 0, seats: [chosen, free] })).toBe('The game’s server can’t be reached. Trying again…');
});

test('while it counts down, the pause is still put down to whoever was away last', () => {
  const by = new PausedBy();
  const both = { mine: false, theirs: false, left: 2000 };
  expect(by.see({ mine: true, theirs: false, left: null })).toBe('me');
  expect(by.see(both)).toBe('me');
  expect(by.see({ mine: false, theirs: true, left: null })).toBe('friend');
  expect(by.see(both)).toBe('friend');
  expect(by.see({ mine: true, theirs: true, left: null })).toBe('me');
  by.see(null);
  // One that was so short that nothing was heard of it: our own would be known.
  expect(by.see(both)).toBe('friend');
});
