import { beforeAll, expect, test } from 'vitest';
import { Signals } from '../../src/app/signals';
import type { PlayerSignal } from '../../src/net/link';
import { Btn } from '../../src/sim/buttons';
import type { Room } from '../../src/sim/room';
import { RESET_TICKS } from '../../src/sim/tuning';
import { initSim, SimWorld, type WorldView } from '../../src/sim/world';
import { Bubbles } from '../../src/ui/bubbles';
import { FRAME_MS, start, straightRun, type Duel } from '../net/helpers';
import { block, roomOf } from '../sim/helpers';

beforeAll(initSim);

const floor = block(-20, 20, -1, 0);
const hall = (more: Partial<Room> = {}): Room => roomOf([floor], [{ x: -1, y: 0.5 }, { x: 1, y: 0.5 }], { exit: block(15, 18, 0, 1), ...more });

/** The signals of both windows of a duel. `each` sees them after every frame. */
function signalsOf(d: Duel) {
  return d.sides.map(({ session }, i) => {
    const signals = new Signals(i as 0 | 1, d.rooms, (s) => session.say(s), () => d.ms, {});
    d.sides[i].onSignal = (s) => signals.take(s);
    return signals;
  });
}

const see = (d: Duel, signals: Signals[], p: 0 | 1) => {
  const { world, session } = d.sides[p];
  return signals[p].see(world.view(), world.view(), session.certain);
};

test.each([0, 50, 150])('GO appears on the same tick for both at %i ms', (oneWayMs) => {
  const d = start({ oneWayMs }, 5, [hall()]);
  d.runUntilConfirmed(60);
  const signals = signalsOf(d);
  const words = [new Map<number, string | null>(), new Map<number, string | null>()];
  const watch = (p: 0 | 1): void => void words[p].set(d.sides[p].world.tick, see(d, signals, p).count);
  d.run(100, watch);
  signals[0].press('count');
  d.run(4000, watch);
  const [mine, theirs] = words.map((seen) => [...seen].find(([, word]) => word === 'GO!')![0]);
  expect(theirs).toBe(mine);
  for (const seen of words) expect([...new Set(seen.values())]).toEqual([null, '3', '2', '1', 'GO!']);
  // From when it has arrived, all of it is the same.
  for (const [tick, word] of words[1]) if (tick > mine - 100 && words[0].has(tick)) expect(words[0].get(tick), `tick ${tick}`).toBe(word);
});

test('two who press at the same moment get one count', () => {
  const d = start({ oneWayMs: 60 }, 5, [hall()]);
  d.runUntilConfirmed(60);
  const signals = signalsOf(d);
  const go: number[][] = [[], []];
  const watch = (p: 0 | 1): void => void (see(d, signals, p).count === 'GO!' && go[p].push(d.sides[p].world.tick));
  d.run(100, watch);
  signals[0].press('count');
  d.run(50, watch);
  signals[1].press('count');
  d.run(5000, watch);
  expect(go[0][0]).toBe(go[1][0]);
  expect(go[0].length).toBeLessThan(60);
});

test('a count that comes late shows what is left of it', () => {
  const d = start({}, 5, [hall()]);
  d.runUntilConfirmed(100);
  const signals = signalsOf(d);
  const now = (): string | null => see(d, signals, 0).count;
  now();
  const { tick } = d.sides[0].world;
  signals[0].take({ kind: 'count', at: tick + 50 });
  expect(now()).toBe('2');
  d.run(6 * FRAME_MS);
  expect(now()).toBe('1');
  // This one is over, and that one far too far ahead to be meant.
  const other = signalsOf(d);
  see(d, other, 0);
  for (const at of [tick - 100, tick + 10_000]) {
    other[0].take({ kind: 'count', at });
    expect(see(d, other, 0).count).toBeNull();
  }
});

test('signals do not change the fingerprint', () => {
  const d = start({ oneWayMs: 50, jitterMs: 20, loss: 0.02 }, 7, [hall()]);
  const signals = signalsOf(d);
  let frames = 0;
  d.runUntilConfirmed(600, (p) => {
    see(d, signals, p);
    const kinds = ['point', 'count', 'cheer', 'panic'] as const;
    if (frames++ % 25 === 0) signals[p].press(kinds[(frames / 25) & 3]);
  });
  const { used, prints } = d.sides[0].world;
  expect(prints.get(600)).toBe(straightRun(d.rooms, used, 600));
  expect(d.sides[1].world.prints.get(600)).toBe(prints.get(600));
  expect(d.sides.map((s) => s.session.stats.mismatches)).toEqual([0, 0]);
});

/** One player's signals alone, in a world that stands still unless told. */
function alone(rooms = [hall()], words = {}) {
  const sent: PlayerSignal[] = [];
  const clock = { ms: 0 };
  const world = new SimWorld(rooms);
  const signals = new Signals(0, rooms, (s) => sent.push(s), () => clock.ms, words);
  const now = (change: Partial<WorldView> = {}, certain = Infinity) => {
    const view = { ...world.view(), ...change };
    return signals.see(view, view, certain);
  };
  now();
  return { sent, clock, world, signals, now };
}

test('more than 3 signals a second are dropped', () => {
  const { sent, clock, signals, now } = alone();
  for (; clock.ms < 10_000; clock.ms += 50) signals.press('cheer');
  expect(sent.length).toBeGreaterThan(20);
  expect(sent.length).toBeLessThanOrEqual(30);

  // From a page that does not hold back.
  let shown = 0;
  for (; clock.ms < 20_000; clock.ms += 10) {
    signals.take({ kind: 'point', at: { room: 0, x: clock.ms, y: 0 } });
    if (now().marks.some((m) => m.who === 1 && m.x === clock.ms)) shown++;
  }
  expect(shown).toBeGreaterThan(20);
  expect(shown).toBeLessThanOrEqual(30);
});

test('a marker stands for 3 seconds where the hero was, or where the mouse points, and not in another room', () => {
  const { sent, clock, signals, now } = alone([hall(), hall()]);
  signals.press('point');
  const [at] = now().marks;
  expect(at).toMatchObject({ who: 0, x: -1 });
  expect(now({ tick: 179 }).marks).toEqual([at]);
  expect(now({ tick: 180 }).marks).toEqual([]);
  clock.ms = 5000;
  signals.press('point', { x: 7, y: 2 });
  expect(sent.at(-1)).toEqual({ kind: 'point', at: { room: 0, x: 7, y: 2 } });
  signals.take({ kind: 'point', at: { room: 0, x: 3, y: 1 } });
  expect(now({ tick: 181 }).marks).toEqual([{ who: 0, x: 7, y: 2 }, { who: 1, x: 3, y: 1 }]);
  expect(now({ tick: 182, room: 1 }).marks).toEqual([]);
});

test('an emote is over the hero who made it for 2 seconds', () => {
  const { signals, now } = alone();
  signals.press('laugh');
  signals.take({ kind: 'panic' });
  expect(now({ tick: 119 }).emotes).toEqual(['laugh', 'panic']);
  expect(now({ tick: 120 }).emotes).toEqual([null, null]);
});

test('the same emote again, while the first is still there, is another one', () => {
  const { signals, now } = alone();
  signals.press('laugh');
  const { made } = now();
  signals.press('laugh');
  signals.take({ kind: 'laugh' });
  expect(now()).toMatchObject({ emotes: ['laugh', 'laugh'], made: [made[0] + 1, made[1] + 1] });
});

test('a count of the partner that is over already does not end the own one', () => {
  const { signals, now } = alone();
  now({ tick: 1000 });
  signals.press('count');
  for (const at of [0, 990, 1000]) {
    signals.take({ kind: 'count', at });
    expect(now({ tick: 1000 }).count).toBe('3');
  }
});

test('what was said before the game began anew is over', () => {
  const { signals, now } = alone();
  now({ tick: 5000 });
  signals.press('point');
  signals.press('cheer');
  signals.press('count');
  expect(now({ tick: 5001 })).toMatchObject({ count: '3', emotes: ['cheer', null] });
  expect(now({ tick: 3 })).toMatchObject({ count: null, emotes: [null, null], marks: [] });
});

test('the crow appears after the fourth failure and is gone in the next room', () => {
  const pit = hall({ exit: block(-3, 3, 0, 1), chainFrom: undefined });
  const { world, now } = alone([{ ...pit, exit: block(4, 9, 0, 1) }, hall()]);
  const fail = (): void => {
    for (let i = 0; i < RESET_TICKS + 1; i++) world.step([Btn.Reset, Btn.Reset]);
    world.step([0, 0]);
  };
  for (let i = 0; i < 3; i++) fail();
  expect(now().crow).toBe(false);
  fail();
  const { failedAt } = world.view();
  // It may still turn out to have been a wrong guess.
  expect(now({}, failedAt! - 1).crow).toBe(false);
  expect(now({}, failedAt!).crow).toBe(true);
  // A fifth that is not certain takes nothing away.
  expect(now({ fails: 5, failedAt: failedAt! + 100 }, failedAt!).crow).toBe(true);
  for (let i = 0; i < 600 && world.view().room === 0; i++) world.step([Btn.Right, Btn.Right]);
  expect(world.view()).toMatchObject({ room: 1, fails: 0, failedAt: null });
  expect(now().crow).toBe(false);
});

test('the crow points further on once a hero has been there, and back again after a failure', () => {
  const [first, second, third] = [{ x: 0, y: 1 }, { x: 5, y: 1 }, { x: 9, y: 1 }];
  const { world, now } = alone([hall({ hint: first, hints: [{ inside: block(3, 6, 0, 2), at: second }, { inside: block(8, 10, 0, 2), at: third }] })]);
  const goTo = (x: number): void => {
    for (let i = 0; i < 600 && Math.abs(world.view().heroes[1].pos.x - x) > 0.3; i++) {
      const way = world.view().heroes[1].pos.x < x ? Btn.Right : Btn.Left;
      world.step([way, way]);
      now();
    }
  };
  expect(now().hint).toEqual(first);
  goTo(4.5);
  expect(now().hint).toEqual(second);
  goTo(9);
  expect(now().hint).toEqual(third);
  goTo(1);
  expect(now().hint).toEqual(third);
  for (let i = 0; i < RESET_TICKS + 1; i++) world.step([Btn.Reset, Btn.Reset]);
  expect(now().hint).toEqual(first);
});

test('falls count like resets', () => {
  const cliff = roomOf([block(-4, 1, -1, 0)], [{ x: -1, y: 0.5 }, { x: 0, y: 0.5 }]);
  const world = new SimWorld([cliff]);
  for (let i = 0; i < 60; i++) world.step([0, 0]);
  for (let i = 0; i < 600 && world.view().fails === 0; i++) world.step([Btn.Right, Btn.Right]);
  expect(world.view().fails).toBe(1);
  expect(world.view().failedAt).toBe(world.view().tick);
});

test('bubbles come once in a visit, one after the other, and the one of a place when its hero gets there', () => {
  const words = { hello: 'Where are we?', yes: 'In a hall.', look: 'A flag!' };
  const inside = block(5, 7, 0, 2);
  const room = hall({ bubbles: [{ who: 0, words: 'hello', when: 'start' }, { who: 1, words: 'yes', when: 'start' }, { who: 1, words: 'look', when: { inside } }] });
  const world = new SimWorld([room]);
  const bubbles = new Bubbles([room], words);
  const [wren, bodkin] = world.view().heroes;
  const at = (tick: number, x = 1, since = tick) =>
    bubbles.see({ ...world.view(), tick, since, heroes: [{ ...wren, pos: { x: 6, y: 0.5 } }, { ...bodkin, pos: { x, y: 0.5 } }] });
  const all: (string | undefined)[] = [];
  for (let tick = 0; tick < 1500; tick++) {
    const said = at(tick, tick > 100 && tick < 150 ? 6 : 1);
    if (said) expect(said.who).toBe(said.words === 'Where are we?' ? 0 : 1);
    if (all.at(-1) !== said?.words) all.push(said?.words);
  }
  // What was to be said while another spoke is not forgotten.
  expect(all).toEqual(['Where are we?', 'In a hall.', 'A flag!', undefined]);
  // They come again.
  expect(at(1501, 1, 1)).toEqual({ who: 0, words: 'Where are we?' });
});

test('when the game begins anew in the same room, its bubbles do too, and none stays from before', () => {
  const words = { hello: 'Where are we?', look: 'A flag!' };
  const room = hall({ bubbles: [{ who: 0, words: 'hello', when: 'start' }, { who: 0, words: 'look', when: { inside: block(5, 7, 0, 2) } }] });
  const { now, world } = alone([room], words);
  const [wren, bodkin] = world.view().heroes;
  const there: Partial<WorldView> = { heroes: [{ ...wren, pos: { x: 6, y: 0.5 } }, bodkin] };
  expect(now({ tick: 4000, since: 4000 }).bubble).toBeNull();
  expect(now({ tick: 5000, since: 5000, ...there }).bubble?.words).toBe('A flag!');
  expect(now({ tick: 3, since: 3 }).bubble?.words).toBe('Where are we?');
  expect(now({ tick: 300, since: 300 }).bubble).toBeNull();
});
