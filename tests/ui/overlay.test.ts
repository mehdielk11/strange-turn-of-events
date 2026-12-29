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

/** The words of the button that has the focus; null if the picture has it. */
function focused(overlay: Overlay): string | null {
  const { activeElement } = document;
  return activeElement === overlay.stage ? null : fake(activeElement).seen;
}

test('when the card changes, the focus stays on the same button or goes to the picture, never to another button', () => {
  const overlay = new Overlay(0, { again: () => {}, leave: () => {} });
  const focus = (words: string): void => fake(overlay.stage).buttons.get(words)!.focus();
  overlay.show({ kind: 'won', again: false });
  focus('Play again');
  overlay.show({ kind: 'won', again: true });
  expect(focused(overlay)).toBe('Play again');
  // The next Space would leave the room.
  overlay.show({ kind: 'paused', who: 'friend', left: null });
  expect(focused(overlay)).toBeNull();
  focus('Back to start');
  overlay.show(lost);
  expect(focused(overlay)).toBe('Back to start');
  overlay.show(null);
  expect(focused(overlay)).toBeNull();
});

test('the controls are shown while nothing else is to be said, and give way to a card', () => {
  const overlay = new Overlay(1, { again: () => {}, leave: () => {} });
  const seen = (): string => fake(overlay.stage).seen;
  overlay.showControls(true);
  expect(seen()).toContain('hold to be heavy');
  expect(seen()).toContain('Trigger');
  overlay.showControls(false);
  expect(seen()).toBe('');
  overlay.show({ kind: 'notFocused' });
  overlay.showControls(true);
  expect(seen()).toContain('point');
  // Tab is needed to get to its buttons.
  overlay.show({ kind: 'waiting' });
  expect(seen()).toBe('Waiting for your friend Back to start');
  overlay.showControls(true);
  expect(seen()).toBe('Waiting for your friend Back to start');
});

test('who is asked to start the room again reads what to do', () => {
  const overlay = new Overlay(1, { again: () => {}, leave: () => {} });
  overlay.show({ kind: 'asking', who: 'friend' });
  expect(fake(overlay.stage).seen).toBe('Your friend wants to start the room again. Hold Backspace too.');
  expect(told.at(-1)).toContain('Your friend wants');
  overlay.show({ kind: 'asking', who: 'me' });
  expect(fake(overlay.stage).seen).toContain('your friend has to hold Backspace too');
});

test('the heroes have the names that the players give them, also in an ending that is shown already', () => {
  const tale = { seconds: 61, falls: 2, dragged: [3, 9] as [number, number] };
  const overlay = new Overlay(1, { again: () => {}, leave: () => {} });
  expect(fake(overlay.root).seen).toContain('You are Bodkin');
  overlay.show({ kind: 'won', again: false, tale });
  overlay.setNames(['Mia', 'Clank']);
  overlay.show({ kind: 'won', again: false, tale });
  expect(fake(overlay.root).seen).toContain('You are Clank');
  expect(fake(overlay.stage).seen).toContain('Clank pulled Mia 3 metres. Mia pulled Clank 9 metres.');

  const both = new Overlay(null, { again: () => {}, leave: () => {} });
  both.setNames(['Mia', 'Bodkin']);
  expect(fake(both.root).seen).toMatch(/^Mia and Bodkin/);
  expect(fake(both.root).seen).not.toContain('Wren');
});

test('it tells of the height, the best mark, the lanterns and the bells, and how to light one until there is one', () => {
  const overlay = new Overlay(0, { again: () => {}, leave: () => {} });
  const climb = { height: 37, best: 84, top: 300, lanterns: 2, hasLit: false, bells: 3, allBells: 12 };
  overlay.showClimb(climb);
  const { seen } = fake(overlay.root);
  for (const words of ['37 m', 'Best 84 m', 'Lanterns: 2. To light one', 'Bells 3 of 12']) expect(seen).toContain(words);
  overlay.showClimb({ ...climb, lanterns: 1, hasLit: true });
  expect(fake(overlay.root).seen).not.toContain('To light one');
  // In a room that puts them back itself, and for the cursed.
  overlay.showClimb({ ...climb, lanterns: null });
  expect(fake(overlay.root).seen).not.toContain('Lanterns');
});

test('at the end it says how they climbed, their best time and what is still hidden', () => {
  const overlay = new Overlay(0, { again: () => {}, leave: () => {} });
  const climb = { way: 'cursed', best: 600, isRecord: false, bells: 3, allBells: 12 } as const;
  const tale = { seconds: 700, falls: 2, dragged: [1, 2] as [number, number] };
  overlay.show({ kind: 'won', again: false, tale, climb });
  for (const words of ['Cursed', '10:00', '3 of 12']) expect(fake(overlay.stage).seen).toContain(words);
  overlay.show(null);
  overlay.show({ kind: 'won', again: false, tale, climb: { ...climb, best: 700, isRecord: true } });
  expect(fake(overlay.stage).seen).toContain('This is your best time!');
});
