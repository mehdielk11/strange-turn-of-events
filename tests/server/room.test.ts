import { expect, test } from 'vitest';
import type { Seat } from '../../server/protocol';
import { Seats } from '../../server/seats';

const FREE: Seat = { taken: false, online: false, hero: null, ready: false };
const MINUTE = 60_000;

/** A room at time 0 of a clock that only the test moves. */
function open() {
  const seats = Seats.empty(0);
  let tokens = 0;
  return {
    seats,
    /** Joins as a newcomer, or with a token. */
    join: (now: number, token?: string, version = '1') => seats.join(now, version, `token ${++tokens}`, token),
    seat: (n: 0 | 1) => seats.view().seats[n],
  };
}

/** Both players are in since time 0 and have chosen; seat 0 has hero 0. */
function pair() {
  const r = open();
  r.join(0);
  r.join(0);
  r.seats.chooseHero(0, 0);
  r.seats.chooseHero(1, 1);
  return r;
}

/** The same, playing. */
function playing() {
  const r = pair();
  r.seats.setReady(0, true);
  r.seats.setReady(1, true);
  expect(r.seats.view().started).toBe(true);
  return r;
}

test('two players get seats 0 and 1; a third is refused as full', () => {
  const r = open();
  expect(r.join(0)).toEqual({ seat: 0, token: 'token 1' });
  expect(r.join(0)).toEqual({ seat: 1, token: 'token 2' });
  expect(r.join(0)).toEqual({ refused: 'full' });
  // Whatever its version: refreshing the page would not help this visitor.
  expect(r.join(0, undefined, '2')).toEqual({ refused: 'full' });
});

test('a token reclaims its seat, with hero and ready as they were', () => {
  const r = pair();
  r.seats.setReady(0, true);
  r.seats.drop(0, 10_000);
  expect(r.seat(0)).toEqual({ taken: true, online: false, hero: 0, ready: true });
  expect(r.join(20_000, 'token 1')).toEqual({ seat: 0, token: 'token 1' });
  expect(r.seat(0)).toEqual({ taken: true, online: true, hero: 0, ready: true });
});

test('a token reclaims its seat while the old connection still seems alive', () => {
  const r = pair();
  expect(r.join(1000, 'token 2')).toEqual({ seat: 1, token: 'token 2' });
  expect(r.seat(1)).toEqual({ taken: true, online: true, hero: 1, ready: false });
});

test('a wrong token cannot take a reserved seat', () => {
  const r = pair();
  r.seats.drop(0, 10_000);
  for (const wrong of [undefined, '', 'token', 'token 2 ', 'token 9']) {
    expect(r.join(20_000, wrong)).toEqual({ refused: 'full' });
  }
  expect(r.seat(0)).toEqual({ taken: true, online: false, hero: 0, ready: false });
});

test('giving up a game puts both back in the lobby, with their heroes', () => {
  const r = playing();
  expect(r.seats.stop()).toBe(true);
  expect(r.seats.view().started).toBe(false);
  expect([r.seat(0), r.seat(1)]).toEqual([0, 1].map((hero) => ({ taken: true, online: true, hero, ready: false })));
  // There is no game any more, and choosing goes on as before one.
  expect(r.seats.stop()).toBe(false);
  expect(r.seats.setReady(0, true)).toBe(true);
  expect(r.seats.stop()).toBe(false);
  expect(r.seat(0).ready).toBe(true);
});

test('only somebody who has a seat and is there holds one', () => {
  const r = pair();
  expect(['token 1', 'token 2', 'token 3', ''].map((token) => r.seats.holds(token))).toEqual([true, true, false, false]);
  r.seats.drop(0, 10_000);
  expect(['token 1', 'token 2'].map((token) => r.seats.holds(token))).toEqual([false, true]);
});

test('a seat is kept for 60 s, then freed', () => {
  const r = pair();
  r.seats.drop(0, 10_000);
  expect(r.seats.nextDue).toBe(10_000 + MINUTE);
  expect(r.seats.expire(10_000 + MINUTE - 1)).toBe(false);
  expect(r.join(10_000 + MINUTE - 1)).toEqual({ refused: 'full' });
  expect(r.seats.expire(10_000 + MINUTE)).toBe(true);
  expect(r.seat(0)).toEqual(FREE);
  // The old token is worth nothing now: its holder is a newcomer like any other, and the hero is free.
  expect(r.join(80_000, 'token 1')).toEqual({ seat: 0, token: 'token 4' });
  r.seats.chooseHero(0, 0);
  expect(r.seat(0).hero).toBe(0);
});

test('coming back in time ends the countdown', () => {
  const r = pair();
  r.seats.drop(0, 10_000);
  r.join(20_000, 'token 1');
  expect(r.seats.nextDue).toBeNull();
  expect(r.seats.expire(10 * MINUTE)).toBe(false);
  expect(r.seat(0).online).toBe(true);
});

test('leaving on purpose frees the seat and the hero at once', () => {
  const r = pair();
  r.seats.leave(0, 10_000);
  expect(r.seat(0)).toEqual(FREE);
  r.seats.chooseHero(1, 0);
  expect(r.seat(1).hero).toBe(0);
  expect(r.join(10_000)).toEqual({ seat: 0, token: 'token 3' });
});

test('a player who refreshes before hearing of the seat leaves no ghost in it', () => {
  const r = open();
  r.join(0);
  // The page was gone before the token reached it, so it comes back without one.
  r.seats.drop(0, 300);
  expect(r.join(1000)).toEqual({ seat: 0, token: 'token 2' });
  expect(r.join(1000)).toEqual({ seat: 1, token: 'token 3' });
});

test('one player refreshes while the other joins: two seats, two players', () => {
  const r = open();
  r.join(0);
  r.seats.drop(0, 20_000);
  expect(r.join(20_100)).toEqual({ seat: 1, token: 'token 2' });
  expect(r.join(20_200, 'token 1')).toEqual({ seat: 0, token: 'token 1' });
  expect(r.join(20_300)).toEqual({ refused: 'full' });
});

test('hero already taken: choice unchanged', () => {
  const r = open();
  r.join(0);
  r.join(0);
  expect(r.seats.chooseHero(0, 0)).toBe(true);
  expect(r.seats.chooseHero(1, 0)).toBe(false);
  expect(r.seat(1).hero).toBeNull();
  r.seats.chooseHero(1, 1);
  expect(r.seats.chooseHero(1, 0)).toBe(false);
  expect([r.seat(0).hero, r.seat(1).hero]).toEqual([0, 1]);
});

test('a hero can be exchanged for the free one', () => {
  const r = open();
  r.join(0);
  r.join(0);
  r.seats.chooseHero(0, 0);
  r.seats.chooseHero(0, 1);
  r.seats.chooseHero(1, 0);
  expect([r.seat(0).hero, r.seat(1).hero]).toEqual([1, 0]);
});

test('two players can swap heroes: one lets go first, and is no longer ready', () => {
  const r = pair();
  r.seats.setReady(0, true);
  expect(r.seats.chooseHero(0, null)).toBe(true);
  expect(r.seat(0)).toEqual({ taken: true, online: true, hero: null, ready: false });
  expect(r.seats.chooseHero(0, null)).toBe(false);
  expect(r.seats.chooseHero(1, 0)).toBe(true);
  expect(r.seats.chooseHero(0, 1)).toBe(true);
  r.seats.setReady(1, true);
  expect(r.seats.view().started).toBe(false);
  r.seats.setReady(0, true);
  expect(r.seats.view()).toMatchObject({ seats: [{ hero: 1 }, { hero: 0 }], started: true });
  // Too late now.
  expect(r.seats.chooseHero(0, null)).toBe(false);
  expect(r.seat(0)).toMatchObject({ hero: 1, ready: true });
});

test('the hero of a player who dropped out is kept for as long as the seat', () => {
  const r = pair();
  r.seats.drop(0, 10_000);
  expect(r.seats.chooseHero(1, 0)).toBe(false);
  r.seats.expire(10_000 + MINUTE);
  expect(r.seats.chooseHero(1, 0)).toBe(true);
});

test('starts only when both are online, ready and different', () => {
  const started = (r: ReturnType<typeof open>) => r.seats.view().started;
  const alone = open();
  alone.join(0);
  alone.seats.chooseHero(0, 0);
  alone.seats.setReady(0, true);
  expect(started(alone)).toBe(false);

  const undecided = open();
  undecided.join(0);
  undecided.join(0);
  undecided.seats.setReady(0, true);
  undecided.seats.setReady(1, true);
  expect(started(undecided)).toBe(false);
  undecided.seats.chooseHero(0, 0);
  expect(started(undecided)).toBe(false);
  undecided.seats.chooseHero(1, 0);
  expect(started(undecided)).toBe(false);
  undecided.seats.chooseHero(1, 1);
  expect(started(undecided)).toBe(true);

  const changedMind = pair();
  changedMind.seats.setReady(0, true);
  changedMind.seats.setReady(0, false);
  changedMind.seats.setReady(1, true);
  expect(started(changedMind)).toBe(false);

  const away = pair();
  away.seats.setReady(0, true);
  away.seats.drop(0, 10_000);
  away.seats.setReady(1, true);
  expect(started(away)).toBe(false);
  away.join(20_000, 'token 1');
  expect(started(away)).toBe(true);
});

test('a started game stays started for a rejoin', () => {
  const r = playing();
  // Nothing in the lobby matters any more.
  expect(r.seats.setReady(1, false)).toBe(false);
  r.seats.drop(0, 10_000);
  expect(r.seats.view().started).toBe(true);
  r.seats.drop(1, 11_000);
  r.join(20_000, 'token 1');
  r.join(20_000, 'token 2');
  expect(r.seats.view()).toEqual({
    t: 'room',
    seats: [
      { taken: true, online: true, hero: 0, ready: true },
      { taken: true, online: true, hero: 1, ready: true },
    ],
    started: true,
  });
});

test.each([
  ['a player leaves', (s: Seats) => s.leave(0, 10_000)],
  ['a seat is freed', (s: Seats) => (s.drop(0, 10_000), s.expire(10_000 + MINUTE))],
])('the game is over when %s: the other is back in the lobby, not ready', (_name, end) => {
  const r = playing();
  end(r.seats);
  expect(r.seats.view()).toEqual({
    t: 'room',
    seats: [FREE, { taken: true, online: true, hero: 1, ready: false }],
    started: false,
  });
});

test('before the game starts, one player leaving does not change the other', () => {
  const r = pair();
  r.seats.setReady(1, true);
  r.seats.leave(0, 10_000);
  expect(r.seat(1)).toEqual({ taken: true, online: true, hero: 1, ready: true });
});

test('the room is over 10 minutes after the last player was there', () => {
  const r = pair();
  r.seats.drop(0, 1 * MINUTE);
  r.seats.leave(1, 2 * MINUTE);
  // Seat 0 is freed on the way, which is not when its player left.
  expect(r.seats.nextDue).toBe(2 * MINUTE);
  r.seats.expire(2 * MINUTE);
  expect(r.seats.nextDue).toBe(12 * MINUTE);
  expect(r.seats.isOver(12 * MINUTE - 1)).toBe(false);
  expect(r.seats.isOver(12 * MINUTE)).toBe(true);
});

test('a room nobody joins is over after 10 minutes; one with a player in it never is', () => {
  const r = open();
  expect(r.seats.nextDue).toBe(10 * MINUTE);
  expect(r.seats.isOver(10 * MINUTE)).toBe(true);
  r.join(9 * MINUTE);
  expect(r.seats.nextDue).toBeNull();
  expect(r.seats.isOver(1000 * MINUTE)).toBe(false);
  // The ten minutes start anew.
  r.seats.leave(0, 1000 * MINUTE);
  expect(r.seats.isOver(1010 * MINUTE - 1)).toBe(false);
  expect(r.seats.isOver(1010 * MINUTE)).toBe(true);
});

test('different versions are refused', () => {
  const r = open();
  r.join(0, undefined, '1');
  expect(r.join(0, undefined, '2')).toEqual({ refused: 'version' });
  expect(r.seat(1)).toEqual(FREE);
  expect(r.join(0, undefined, '1')).toEqual({ seat: 1, token: 'token 3' });
  // Also for a player who comes back with a newer page.
  expect(r.join(0, 'token 1', '2')).toEqual({ refused: 'version' });
});

test('after an update, two players who both refresh find each other again', () => {
  const r = pair();
  r.seats.drop(0, 10_000);
  expect(r.join(11_000, 'token 1', '2')).toEqual({ refused: 'version' });
  r.seats.drop(1, 15_000);
  // Seat 0 is still kept, by a page of the old version that is gone.
  expect(r.join(16_000, 'token 2', '2')).toEqual({ seat: 1, token: 'token 2' });
  expect(r.join(17_000, 'token 1', '2')).toEqual({ seat: 0, token: 'token 1' });
});
