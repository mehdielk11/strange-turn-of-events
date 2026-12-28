import { expect, test } from 'vitest';
import { decorOf } from '../../src/render/stone';
import { crookedSteeple } from '../../src/sim/levels';
import { quarterTurn, turned } from '../../src/sim/room';

const { rooms } = crookedSteeple;

test('as the tower falls, every lantern stays where it was in it, and so do its stones', () => {
  const lying = rooms.findIndex((_, n) => rooms[n - 1]?.topples);
  const [before, after] = [decorOf(rooms, lying - 1), decorOf(rooms, lying)];
  expect(before.places.length).toBeGreaterThan(3);
  expect(after.turns).toBe(1);
  expect(after.places).toEqual(before.places.map(turned));
  // The rest is made from these alone: ivy, stones and moss.
  expect(after.stood).toEqual(before.stood);
  expect(after.edges).toEqual(before.edges);
  expect(after.noise()).toBe(before.noise());
});

test('a room that no tower fell into has decorations of its own, however it is turned', () => {
  const [snap, steps] = rooms;
  expect(decorOf([snap, steps], 1).places).toEqual(decorOf([steps], 0).places);
  expect(decorOf([quarterTurn(steps)], 0).places).toEqual(decorOf([steps], 0).places.map(turned));
});
