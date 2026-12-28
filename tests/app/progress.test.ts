import { afterEach, expect, test, vi } from 'vitest';
import { greyRoom } from '../../src/sim/levels/grey';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

const chapter = { id: 'tower', rooms: [greyRoom, greyRoom, greyRoom, greyRoom] };

/** A page that is loaded now, in a browser that keeps this. */
async function load(kept: Map<string, string> | null) {
  vi.resetModules();
  const refuse = () => {
    throw new Error('blocked');
  };
  vi.stubGlobal('localStorage', {
    getItem: kept ? (key: string) => kept.get(key) ?? null : refuse,
    setItem: kept ? (key: string, value: string) => void kept.set(key, value) : refuse,
  });
  return import('../../src/app/progress');
}

test('the furthest room lasts from one page to the next, for each chapter on its own', async () => {
  const kept = new Map<string, string>();
  const first = await load(kept);
  expect(first.savedRoom(chapter)).toBe(0);
  first.saveRoom(chapter, 1);
  first.saveRoom(chapter, 2);
  const second = await load(kept);
  expect(second.savedRoom(chapter)).toBe(2);
  expect(second.savedRoom({ ...chapter, id: 'river' })).toBe(0);
  expect([...kept.keys()]).toEqual([expect.stringContaining('tower')]);
});

test('playing an earlier room with a friend who is not so far takes nothing away, but starting over does', async () => {
  const { savedRoom, saveRoom } = await load(new Map());
  saveRoom(chapter, 3);
  saveRoom(chapter, 1);
  expect(savedRoom(chapter)).toBe(3);
  saveRoom(chapter, 0);
  expect(savedRoom(chapter)).toBe(0);
});

test('anything damaged counts as the first room, and can be written over', async () => {
  for (const junk of ['', ' ', '{', 'null', '-1', '1.5', '4', '1e99', 'NaN', '"2"', '[2]', '2 rooms', 'true']) {
    const kept = new Map<string, string>();
    (await load(kept)).saveRoom(chapter, 1);
    const [key] = kept.keys();
    kept.set(key, junk);
    const { savedRoom, saveRoom } = await load(kept);
    expect(savedRoom(chapter), junk).toBe(0);
    saveRoom(chapter, 1);
    expect(savedRoom(chapter), junk).toBe(1);
  }
});

test('where the browser keeps nothing, it lasts as long as the page', async () => {
  const { savedRoom, saveRoom } = await load(null);
  expect(savedRoom(chapter)).toBe(0);
  saveRoom(chapter, 2);
  expect(savedRoom(chapter)).toBe(2);
});

test('nobody begins in the middle of a fall: what is kept is the room with the bell, until the one after', async () => {
  const { savedRoom, saveRoom } = await load(new Map());
  const falling = { id: 'tower', rooms: [greyRoom, { ...greyRoom, topples: true as const }, greyRoom, greyRoom] };
  saveRoom(falling, 1);
  saveRoom(falling, 2);
  expect(savedRoom(falling)).toBe(1);
  saveRoom(falling, 3);
  expect(savedRoom(falling)).toBe(3);
});

test('one keyboard has its own progress, beside that with a friend far away', async () => {
  const kept = new Map<string, string>();
  const { savedRoom, saveRoom } = await load(kept);
  saveRoom(chapter, 3);
  expect(savedRoom(chapter, 'here')).toBe(0);
  saveRoom(chapter, 1, 'here');
  saveRoom(chapter, 0, 'here');
  expect(savedRoom(chapter)).toBe(3);
  saveRoom(chapter, 2, 'here');
  saveRoom(chapter, 0);
  expect((await load(kept)).savedRoom(chapter, 'here')).toBe(2);
});

test('where the browser is full, what it holds from before does not come back', async () => {
  const { savedRoom, saveRoom } = await load(new Map());
  saveRoom(chapter, 1);
  vi.stubGlobal('localStorage', { getItem: () => '1', setItem: () => { throw new Error('full'); } });
  saveRoom(chapter, 3);
  expect(savedRoom(chapter)).toBe(3);
});
