import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Story } from '../../src/app/story';
import type { Tale } from '../../src/net/link';
import type { Chapter } from '../../src/sim/levels';
import type { WorldView } from '../../src/sim/world';

const chapter = { id: 'test', rooms: [] } as Chapter;
let kept: Map<string, string>;
beforeEach(() => {
  kept = new Map();
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
});
afterEach(() => void vi.unstubAllGlobals());

const hero = (x: number, vx: number) => ({ pos: { x, y: 0 }, vel: { x: vx, y: 0 } });
const view = (tick: number, more: Partial<WorldView> = {}, speed = 0): WorldView =>
  ({ tick, room: 0, since: tick, finished: false, chained: true, taut: speed !== 0, bends: [], heroes: [hero(0, speed), hero(6, speed)], ...more }) as WorldView;

test('who moves away from a tight chain drags the other, and each tick counts once', () => {
  const story = new Story(chapter);
  for (let t = 0; t <= 60; t++) for (let twice = 0; twice < 2; twice++) story.see(view(t, {}, 3));
  // Both go right: Bodkin is ahead there.
  expect(story.told.dragged[0]).toBeCloseTo(3, 1);
  expect(story.told.dragged[1]).toBe(0);
  for (let t = 61; t <= 120; t++) story.see(view(t, {}, -2));
  expect(story.told.dragged[1]).toBeCloseTo(2, 1);
  story.see(view(121, { taut: false }, 3));
  story.fell();
  expect(story.told).toMatchObject({ falls: 1 });
  expect(story.told.seconds).toBeCloseTo(121 / 60, 1);
});

test('it goes on after a reload in a later room, begins anew in the first, and stands still at the end', () => {
  const first = new Story(chapter);
  for (let t = 0; t <= 61; t++) first.see(view(t));
  first.fell();
  first.see(view(62, { room: 1, since: 0 }));
  const second = new Story(chapter);
  second.see(view(0, { room: 1 }));
  expect(second.told.falls).toBe(1);
  expect(second.told.seconds).toBeGreaterThan(1);
  const { seconds } = second.told;
  second.see(view(1, { room: 1, finished: true }));
  expect(second.told.seconds).toBe(seconds);
  // Play again.
  second.see(view(2, { since: 0 }));
  expect(second.told.falls).toBe(0);
  const third = new Story(chapter);
  third.see(view(0));
  expect(third.told.falls).toBe(0);
});

test('a damaged tale is none', () => {
  for (const junk of ['{', '7', '{"seconds":-1,"falls":0,"dragged":[0,0]}', '{"seconds":1,"falls":0,"dragged":[0]}']) {
    kept.set('strange-turn-tale-test', junk);
    const story = new Story(chapter);
    story.see(view(0, { room: 1 }));
    expect(story.told.falls).toBe(0);
    expect(story.told.seconds).toBeLessThan(0.1);
  }
});

test('one keyboard and a friend far away have a tale each', () => {
  const here = new Story(chapter, 'here');
  here.see(view(0, { room: 1 }));
  here.fell();
  here.save();
  expect(new Story(chapter).told.falls).toBe(0);
  expect(new Story(chapter, 'here').told.falls).toBe(1);
});

test('two who begin a run together tell the same: the tale with more time in it, or a new one in the first room', () => {
  const [mine, theirs]: Tale[] = [{ seconds: 10, falls: 2, dragged: [3, 4] }, { seconds: 25, falls: 1, dragged: [0, 9] }];
  for (const [room, start] of [[2, theirs], [0, { seconds: 0, falls: 0, dragged: [0, 0] }]] as const) {
    const stories = [mine, theirs].map((tale) => {
      kept.set('strange-turn-tale-test', JSON.stringify(tale));
      return new Story(chapter);
    });
    // One of them has seen the start of the run already, in the room where it would begin alone.
    stories[1].see(view(0, { room: 5 }));
    stories[0].agree(mine, theirs, room);
    stories[1].agree(theirs, mine, room);
    expect(stories[0].told).toEqual(start);
    for (let t = 0; t < 30; t++) for (const [i, story] of stories.entries()) if (t > 0 || i === 1) story.see(view(t, { room }, 3));
    expect(stories[0].told.seconds).toBeGreaterThan(start.seconds);
    expect(stories[0].told).toEqual(stories[1].told);
  }
  // As long as each other: still the same one for both.
  const other: Tale = { ...mine, falls: 7 };
  const [a, b] = [new Story(chapter), new Story(chapter)];
  a.agree(mine, other, 1);
  b.agree(other, mine, 1);
  expect(a.told).toEqual(b.told);
});
