import { afterEach, expect, test, vi } from 'vitest';
import type { Seat } from '../../server/protocol';
import type { RoomState } from '../../src/net/roomClient';
import { Lobby, lobbyStatus } from '../../src/ui/lobby';
import { PausedBy } from '../../src/ui/overlay';
import { fake, openPage } from './fakePage';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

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
  expect(lobbyStatus({ online: true, seat: 0, seats: [me, friend] }, null)).toBe(words);
  expect(lobbyStatus({ online: true, seat: 1, seats: [friend, me] }, null)).toBe(words);
  // Whatever the server believes of a friend who was lost and not heard of since.
  expect(lobbyStatus({ online: true, seat: 0, seats: [me, friend] }, 'lost')).toBe('Your friend hasn’t come back yet');
});

test('without the server the lobby says that, whatever it knew', () => {
  for (const friend of [null, 'lost'] as const) {
    expect(lobbyStatus({ online: false, seat: 0, seats: [chosen, free] }, friend)).toBe('The game’s server can’t be reached. Trying again…');
  }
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

function openLobby(room = 0) {
  const told = openPage();
  const lobby = new Lobby('https://game.example/r/BCDFGH', { choose: () => {}, ready: () => {}, leave: () => {}, hasBegun: () => room > 0, anew: () => (room = 0) });
  const state: RoomState = { phase: 'lobby', started: false, online: true, heard: true, seat: 0, seats: [ready, seat({ hero: 1 })] };
  return { told, lobby, state, finish: () => (room = 0), seen: () => fake(lobby.root).seen };
}

test('the link stays in view until a lost friend is heard', () => {
  const { lobby, state, seen } = openLobby();
  lobby.update({ ...state, heard: false }, 'lost');
  expect(seen()).toContain('Your friend hasn’t come back yet');
  expect(seen()).toContain('Send your friend this link');
  lobby.update(state, null);
  expect(seen()).not.toContain('Send your friend this link');
});

test('who waits for a friend to press Ready is told what may be the reason, but not once the lobby is left', () => {
  vi.useFakeTimers();
  const { told, lobby, state, seen } = openLobby();
  const hint = 'Your friend hasn’t pressed Ready yet. They may still be choosing, or in another game.';
  lobby.update(state, null);
  vi.advanceTimersByTime(19_000);
  expect(seen()).not.toContain(hint);
  vi.advanceTimersByTime(2000);
  expect(seen()).toContain(hint);
  expect(told.at(-1)).toBe(hint);

  lobby.stop();
  lobby.update(state, null);
  vi.advanceTimersByTime(10_000);
  lobby.stop();
  told.length = 0;
  vi.advanceTimersByTime(60_000);
  expect(told).toEqual([]);
  expect(vi.getTimerCount()).toBe(0);
});

test('who has been here before can have both start from the beginning', () => {
  const { told, lobby, state, seen } = openLobby(3);
  const words = 'You will both start from the beginning.';
  lobby.update(state, null);
  expect(seen()).toContain('The game goes on in the furthest room that you have both come to, unless one of you starts from the beginning.');
  fake(lobby.root).press('Start from the beginning');
  expect(told.at(-1)).toBe(words);
  for (let i = 0; i < 2; i++) {
    expect(seen()).toContain(words);
    expect(fake(lobby.root).buttons.has('Start from the beginning')).toBe(false);
    lobby.update(state, null);
  }

  // Back in the same lobby after the last room, which forgets the place.
  const last = openLobby(8);
  last.lobby.update(last.state, null);
  expect(last.seen()).toContain('furthest');
  last.finish();
  last.lobby.update(last.state, null);
  expect(last.seen()).not.toContain('furthest');

  const first = openLobby();
  first.lobby.update(first.state, null);
  expect(first.seen()).not.toContain('Start from the beginning');
  expect(first.seen()).not.toContain('furthest');
});
