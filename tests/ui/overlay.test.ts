import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Overlay, type Notice } from '../../src/ui/overlay';
import { fake, openPage } from './fakePage';

let told: string[];
beforeEach(() => void (told = openPage()));
afterEach(() => void vi.unstubAllGlobals());

const lost = { kind: 'lost', left: 40_000, online: true, otherVersion: false } as const;

test.each<[string, Notice]>([
  ['a pause of the friend', { kind: 'paused', who: 'friend', left: null }],
  ['a pause of one’s own', { kind: 'paused', who: 'me', left: null }],
  ['a countdown', { kind: 'paused', who: 'friend', left: 2000 }],
  ['waiting', { kind: 'waiting' }],
  ['the win', { kind: 'won', again: false }],
  ['a lost friend', lost],
  ['a lost connection', { ...lost, online: false }],
  ['another version', { ...lost, otherVersion: true }],
])('there is a way out of %s', (_, notice) => {
  const leave = vi.fn();
  const overlay = new Overlay(0, { again: () => {}, leave });
  overlay.show(notice);
  fake(overlay.stage).press('Back to start');
  expect(leave).toHaveBeenCalledOnce();
});

test('whoever is offline is not told that the friend is gone', () => {
  const overlay = new Overlay(0, { again: () => {}, leave: () => {} });
  overlay.show(lost);
  expect(fake(overlay.stage).seen).toBe('Lost your friend Waiting for them to come back 40 seconds left Back to start');
  overlay.show({ ...lost, online: false });
  expect(fake(overlay.stage).seen).toBe('Your connection seems to be down Trying again… Back to start');
  expect(told.at(-1)).toBe('Your connection seems to be down. Trying again…');
});

test('screen readers hear of waiting, and hear the same words again when they are true again', () => {
  const overlay = new Overlay(1, { again: () => {}, leave: () => {} });
  for (let i = 0; i < 3; i++) {
    overlay.show({ kind: 'waiting' });
    overlay.show({ kind: 'waiting' });
    overlay.show(null);
  }
  expect(told.map((words) => words.trim())).toEqual(Array(3).fill('Waiting for your friend'));
});

test('a slow connection is told in words that can be seen', () => {
  const overlay = new Overlay(0, { again: () => {}, leave: () => {} });
  expect(fake(overlay.root).seen).not.toContain('Slow connection');
  overlay.showSlow(true);
  expect(fake(overlay.root).seen).toContain('Slow connection');
  expect(told).toEqual(['Slow connection']);
});
