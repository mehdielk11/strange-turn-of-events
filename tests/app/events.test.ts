import { beforeAll, describe, expect, test } from 'vitest';
import { Events, type GameEvent } from '../../src/app/events';
import { Btn, type Buttons } from '../../src/sim/buttons';
import { crookedSteeple } from '../../src/sim/levels';
import { greyRoom } from '../../src/sim/levels/grey';
import type { Room } from '../../src/sim/room';
import { EXIT_TICKS, RESET_TICKS } from '../../src/sim/tuning';
import { initSim, SimWorld, type WorldView } from '../../src/sim/world';
import { start, type Duel } from '../net/helpers';
import { ALL, block, chainLength, randomButtons, roomOf } from '../sim/helpers';
import { practice } from '../sim/tryouts';

beforeAll(initSim);

const { Left, Right, Jump, Brace, Tug, Skill, Reset, Grab } = Btn;

/** An event, the tick that was certain and the one that the world was at as it was reported. */
type Heard = { e: GameEvent; sure: number; tick: number };

/** What a player's own hero does shows at once. */
const OWN = ['jump', 'brace', 'tug', 'grab', 'heavy', 'glow'];
const isOwn = (e: GameEvent, p: 0 | 1): boolean => 'who' in e && e.who === p && OWN.includes(e.t);
const kinds = (heard: Heard[]): string[] => heard.map(({ e }) => ('who' in e ? `${e.t} ${e.who}` : e.t));

/** Everything that player `p` is told of from now on. Once a frame, as the game asks for it. */
function listen(d: Duel, p: 0 | 1): { heard: Heard[]; look: () => void } {
  const { session, world } = d.sides[p];
  const events = new Events(p, d.rooms);
  const heard: Heard[] = [];
  d.sides[p].onCorrected = (was, is) => events.correct(was, is);
  const look = (): void => {
    const view = world.view();
    for (const sure of session.takeConfirmed()) {
      for (const e of events.update(view, sure, session.confirmedTick)) heard.push({ e, sure: sure.tick, tick: view.tick });
    }
  };
  return { heard, look };
}

/** Plays for `ms` and returns what each player was told of. */
function hear(d: Duel, ms: number): [Heard[], Heard[]] {
  const ears = [listen(d, 0), listen(d, 1)];
  d.run(ms, (p) => ears[p].look());
  return [ears[0].heard, ears[1].heard];
}

/** What player `p` is told of in a world without a partner to wait for, where nothing is ever guessed. */
function hearStraight(rooms: Room[], script: readonly (readonly [Buttons, Buttons])[], p: 0 | 1 = 0): Heard[] {
  const world = new SimWorld(rooms);
  const events = new Events(p, rooms);
  const heard: Heard[] = [];
  const look = (): void => {
    const view = world.view();
    for (const e of events.update(view, view, view.tick)) heard.push({ e, sure: view.tick, tick: view.tick });
  };
  look();
  for (const [wren, bodkin] of script) {
    world.step([wren, bodkin]);
    look();
  }
  world.dispose();
  return heard;
}

const hold = (ticks: number, wren: Buttons = 0, bodkin: Buttons = 0): [Buttons, Buttons][] => Array.from({ length: ticks }, () => [wren, bodkin]);

const floor = block(-20, 20, -1, 0);
const side = (x: number, y = 0.5) => ({ x, y });
const flat = roomOf([floor], [side(-1), side(1)], { name: 'Flat' });

/** Little to stand on and a long way down. */
const islands = roomOf([block(-4, 4, -1, 0), block(6, 9, -1, 0)], [side(-1), side(1)], { name: 'Islands', fallY: -8 });

describe('two sessions', () => {
  const lags = [
    { oneWayMs: 0, loss: 0 },
    { oneWayMs: 75, loss: 0.1, jitterMs: 15 },
    { oneWayMs: 150, loss: 0.1, jitterMs: 30 },
  ];

  // Compared with a run without lag.
  test.each(lags)('each event is reported once, at $oneWayMs ms with $loss loss', (lag) => {
    const seen = new Set<string>();
    let own = 0;
    let more = 0;
    for (const [seed, rooms] of [[greyRoom], crookedSteeple.rooms, practice.slice(1), practice.slice(2), [flat], [islands]].entries()) {
      const d = start(lag, 60 + seed, rooms);
      // Over the edges, or anything.
      const from = rooms[0] === islands ? Right | Jump | Tug | Skill : ALL & ~Reset;
      const random = [randomButtons(seed, from), randomButtons(seed + 50, from)];
      d.sides.forEach((s, p) => s.holds(() => random[p]()[p]));
      const heard = hear(d, 20_000);
      for (const p of [0, 1] as const) {
        const until = d.sides[p].session.confirmedTick;
        const truth = hearStraight(rooms, d.sides[p].world.used.slice(0, until), p);
        const others = (list: Heard[]) => list.filter(({ e }) => !isOwn(e, p)).map(({ e, sure }) => [sure, e]);
        expect(others(heard[p])).toEqual(others(truth));
        for (const k of kinds(truth)) seen.add(k);

        // Those of the own hero: each comes, near its time. More only where the own hero was not where it seemed to be.
        const left = heard[p].filter(({ e, tick }) => isOwn(e, p) && tick <= until);
        for (const { e, tick } of truth.filter((t) => isOwn(t.e, p) && t.tick <= until - 15)) {
          own++;
          const at = left.findIndex((h) => h.e.t === e.t && Math.abs(h.tick - tick) <= 15);
          expect(at, `${e.t} at ${tick}`).toBeGreaterThanOrEqual(0);
          left.splice(at, 1);
        }
        more += left.filter(({ tick }) => tick <= until - 15).length;
      }
    }
    for (const k of ['jump', 'land', 'brace', 'tug', 'grab', 'fall', 'return']) for (const who of [0, 1]) expect(seen).toContain(`${k} ${who}`);
    for (const k of ['heavy 1', 'glow 0', 'chainTight', 'chainSlack', 'ghostSolid']) expect(seen).toContain(k);
    expect(own).toBeGreaterThan(200);
    expect(more / own).toBeLessThan(lag.oneWayMs === 0 ? 0.001 : 0.02);
  }, 60_000);

  test.each([0, 75, 150])('your own jump is reported within 2 ticks at any lag (%i ms)', (oneWayMs) => {
    for (const p of [0, 1] as const) {
      const d = start({ oneWayMs, loss: oneWayMs / 1500 }, 70, [flat]);
      const pressedAt = [60, 130, 200, 270];
      for (const s of d.sides) s.holds(() => 0);
      d.sides[p].holds((tick) => (pressedAt.some((at) => tick >= at && tick < at + 5) ? Jump : 0));
      const heard = hear(d, 6000)[p].filter(({ e }) => isOwn(e, p));
      expect(kinds(heard)).toEqual(pressedAt.map(() => `jump ${p}`));
      // Buttons act 2 ticks after the one that the world is at, and what they did is seen one later.
      heard.forEach(({ tick }, i) => expect(tick - (pressedAt[i] + 3)).toBeLessThanOrEqual(2));
      heard.forEach(({ tick }, i) => expect(tick).toBeGreaterThanOrEqual(pressedAt[i] + 3));
    }
  });

  test('a guess that turns out wrong never reports a partner event', () => {
    // The partner holds Brace in the air and lets go just before he lands: on a guess, he lands and is braced.
    let guessed = 0;
    for (let letGoAt = 130; letGoAt < 150; letGoAt++) {
      const d = start({ oneWayMs: 150 }, 71, [flat]);
      const [a, b] = d.sides;
      a.holds(() => 0);
      b.holds((tick) => (tick >= 100 && tick < 105 ? Jump : tick >= 115 && tick < letGoAt ? Brace : 0));
      const ear = listen(d, 0);
      let braced = false;
      d.run(4000, (p) => {
        if (p === 1) return;
        braced ||= a.world.view().heroes[1].bracing;
        ear.look();
      });
      const truth = kinds(hearStraight(d.rooms, a.world.used.slice(0, a.session.confirmedTick)));
      expect(kinds(ear.heard)).toEqual(truth);
      if (braced && !truth.includes('brace 1')) guessed++;
    }
    expect(guessed).toBeGreaterThan(3);
  }, 30_000);

  test('nothing is missed when many ticks become certain in one frame', () => {
    const d = start({ oneWayMs: 50 }, 72, [flat]);
    // Two short braces, a jump and Heavy while nothing of it arrives.
    const script = (tick: number): Buttons => (tick === 100 || tick === 103 ? Brace : tick === 105 ? Jump : tick > 106 && tick < 109 ? Skill : 0);
    d.sides[0].holds(() => 0);
    d.sides[1].holds(script);
    d.tap = (m, from) => (from === 1 && m.t === 'inputs' && m.last >= 101 && m.last < 111 ? [] : [m]);
    const ear = listen(d, 0);
    let most = 0;
    d.run(4000, (p) => {
      if (p === 1) return;
      const { length } = ear.heard;
      ear.look();
      most = Math.max(most, ear.heard.length - length);
    });
    expect(kinds(ear.heard)).toEqual(['brace 1', 'brace 1', 'jump 1', 'heavy 1', 'land 1']);
    expect(most).toBe(4);
  });

  test('two quick taps of your own both come at once, however late the partner is', () => {
    for (const oneWayMs of [0, 150]) {
      const d = start({ oneWayMs }, 73, [flat]);
      for (const s of d.sides) s.holds(() => 0);
      d.sides[0].holds((tick) => ([100, 101, 104, 105, 108, 109].includes(tick) ? Brace | Skill : 0));
      const [heard] = hear(d, 4000);
      expect(heard.map(({ e, tick }) => [e.t, tick])).toEqual([103, 107, 111].flatMap((tick) => [['brace', tick], ['glow', tick]]));
    }
  });

  test('what your own hero did after all, against your own prediction, still comes once', () => {
    // The partner on the ledge tugs you off your feet just as you brace or jump: guessed on the ground, done elsewhere or never.
    const ledge = roomOf([floor, block(1, 20, 0, 3)], [side(0), side(1.6, 3.5)]);
    let never = 0;
    for (const button of [Brace, Jump, Brace | Jump]) {
      for (let pressAt = 95; pressAt < 112; pressAt++) {
        const d = start({ oneWayMs: 150 }, 74, [ledge]);
        d.sides[0].holds((tick) => (tick >= pressAt && tick < pressAt + 40 ? button : 0));
        d.sides[1].holds((tick) => (tick >= 100 && tick < 105 ? Tug : 0));
        const [heard] = hear(d, 4000);
        const { world, session } = d.sides[0];
        const truth = hearStraight(d.rooms, world.used.slice(0, session.confirmedTick));
        const own = (list: Heard[]) => kinds(list.filter(({ e }) => isOwn(e, 0))).sort();
        // At most the one that was guessed and never was. Nothing comes twice.
        const count = own(heard).length - own(truth).length;
        expect(count, `${button} at ${pressAt}`).toBeGreaterThanOrEqual(0);
        expect(count, `${button} at ${pressAt}`).toBeLessThanOrEqual(1);
        never += count;
      }
    }
    // Otherwise the tug never came in between.
    expect(never).toBeGreaterThan(3);
  }, 60_000);

  test('a repair does not set off a burst of old events', () => {
    const next = { ...flat, name: 'Next', spawns: [side(5, 3), side(7, 3)] as Room['spawns'] };
    for (const p of [0, 1] as const) {
      const d = start({ oneWayMs: 50 }, 75, [flat, next]);
      for (const s of d.sides) s.holds(() => 0);
      d.run(3000);
      const { world, session } = d.sides[p];
      const elsewhere = new SimWorld(d.rooms, 1);
      for (let i = 0; i < world.tick; i++) elsewhere.step([Right | Skill, i > world.tick - 9 ? Jump : Skill | Left]);
      world.restore(elsewhere.save());
      elsewhere.dispose();
      const ears = [listen(d, 0), listen(d, 1)];
      const { replayed } = d.sides[1].session.stats;
      let from = Infinity;
      d.run(3000, (q) => {
        // Only the second player's world is put right, by that of the first.
        if (q === 1 && d.sides[1].session.stats.replayed > replayed) from = Math.min(from, ears[1].heard.length);
        ears[q].look();
      });
      expect(session.stats.mismatches).toBe(1);
      expect(from).toBeLessThan(Infinity);
      const after = ears[1].heard.slice(from);
      // What goes on in the first player's world goes on in both.
      const { heard } = ears[0];
      expect(kinds(after).filter((k) => !kinds(heard).includes(k))).toEqual([]);
      if (p === 1) expect(after).toEqual([]);
    }
  });

  test('a run that starts over tells nothing of the old one, and then goes on', () => {
    for (const gone of [0, 1] as const) {
      const d = start({ oneWayMs: 75 }, 76, [{ ...flat, exit: block(-3, 3, 0, 1) }, flat]);
      const stays = gone === 0 ? 1 : 0;
      // In the second room, glowing, braced and Heavy.
      d.sides[0].holds(() => Skill);
      d.sides[1].holds(() => Skill);
      const ear = listen(d, stays);
      d.run(3000, (p) => p === stays && ear.look());
      expect(kinds(ear.heard)).toContain('room');
      const before = ear.heard.length;
      const after = d.reload(gone);
      for (const s of [d.sides[stays], after]) s.holds((tick) => (tick >= 100 && tick < 105 ? Jump : 0));
      d.run(4000, (p) => p === stays && ear.look());
      expect(d.sides[stays].world.restoredTo).toContain(0);
      const seen = ear.heard.slice(before);
      // They begin in the exit of the first room, so that ends as it did before.
      expect(seen[0]).toMatchObject({ e: { t: 'room', room: 1 }, sure: EXIT_TICKS });
      expect(kinds(seen.slice(1)).sort()).toEqual(['jump 0', 'jump 1', 'land 0', 'land 1']);
    }
  });

  test('a pause sets off nothing', () => {
    const d = start({ oneWayMs: 75, loss: 0.05 }, 77, [flat]);
    d.sides[0].holds(() => Brace);
    d.sides[1].holds(() => Skill);
    const ears = [listen(d, 0), listen(d, 1)];
    const run = (ms: number): void => d.run(ms, (p) => ears[p].look());
    run(3000);
    for (const { heard } of ears) expect(kinds(heard).sort()).toEqual(['brace 0', 'heavy 1']);
    d.sides[1].hide();
    run(4000);
    d.sides[1].hide(false);
    run(6000);
    expect(d.sides.map((s) => s.session.status)).toEqual(['playing', 'playing']);
    for (const { heard } of ears) expect(heard).toHaveLength(2);
  });
});

describe('what the events say', () => {
  const only = (heard: Heard[], ...t: GameEvent['t'][]): GameEvent[] => heard.map(({ e }) => e).filter((e) => t.includes(e.t));

  test('one jump is a jump and a landing, and a longer fall lands harder', () => {
    const heard = hearStraight([flat], [...hold(10), ...hold(5, Jump), ...hold(60)]);
    expect(kinds(heard)).toEqual(['jump 0', 'land 0']);
    const [jump, land] = heard.map(({ e }) => e as Extract<GameEvent, { who: 0 | 1 }>);
    expect(jump.strength).toBeCloseTo(1, 2);
    expect(jump.at.x).toBeCloseTo(-1, 1);
    expect(land.at.y).toBeGreaterThan(0.45);
    expect(land.at.y).toBeLessThan(0.6);
    const [high] = only(hearStraight([roomOf([floor], [side(-1, 4), side(1)])], hold(90)), 'land') as (typeof land)[];
    expect(high.strength).toBeGreaterThan(land.strength + 0.2);
    expect(high.strength).toBeLessThanOrEqual(1);
    expect(land.strength).toBeGreaterThan(0.3);
  });

  test('two who come down a long way in a climb have one long fall, and a short one is none', () => {
    const hall = (y: number): Room => ({ ...roomOf([floor, block(-3, 3, y - 0.3, y)], [side(-1, y + 0.5), side(1, y + 0.5)], { name: 'Hall' }), tall: true });
    const down = [...hold(10), ...hold(90, Right, Right), ...hold(150)];
    const [plunge, ...more] = only(hearStraight([hall(10)], down), 'plunge') as Extract<GameEvent, { t: 'plunge' }>[];
    expect(more).toEqual([]);
    expect(plunge.metres).toBeCloseTo(10, 0);
    expect(plunge.at.y).toBeLessThan(1);
    expect(only(hearStraight([hall(4)], down), 'plunge')).toEqual([]);
    expect(only(hearStraight([{ ...hall(10), tall: undefined }], down), 'plunge')).toEqual([]);
  });

  test('a lantern that is lit and a hidden bell that is touched are told once each', () => {
    const room: Room = { ...roomOf([floor], [side(-0.5), side(0.5)], { name: 'Hall' }), tall: true, chimes: [{ x: 6, y: 0.5 }] };
    const heard = hearStraight([room], [...hold(10), ...hold(140, Skill, Skill), ...hold(120, Right, Right)]);
    expect(only(heard, 'lantern')).toHaveLength(1);
    expect(only(heard, 'chime')).toEqual([expect.objectContaining({ room: 0, n: 0 })]);
  });

  test('a hop off a wall is a weaker jump, and hands that give out slip once', () => {
    const wall = roomOf([floor, block(0, 1, 0, 9)], [side(-0.3), side(-1)]);
    const up = [...hold(10), ...hold(12, Jump | Right), ...hold(20, Grab)];
    const heard = hearStraight([wall], [...up, ...hold(5, Jump), ...hold(60)]);
    expect(kinds(heard)).toEqual(['jump 0', 'grab 0', 'jump 0', 'land 0']);
    const [first, second] = only(heard, 'jump') as { strength: number }[];
    expect(second.strength).toBeGreaterThan(0.5);
    expect(second.strength).toBeLessThan(first.strength - 0.2);
    expect(kinds(hearStraight([wall], [...up, ...hold(400, Grab)]))).toEqual(['jump 0', 'grab 0', 'slip 0', 'land 0']);
  });

  test('a tug counts by the pull that came through: nothing against a braced partner', () => {
    const tug = (partner: Buttons): number => {
      const heard = hearStraight([flat], [...hold(20, 0, partner), ...hold(5, Tug, partner), ...hold(30, 0, partner)]);
      const tugs = only(heard, 'tug') as { who: number; strength: number }[];
      expect(tugs).toHaveLength(1);
      expect(tugs[0].who).toBe(0);
      return tugs[0].strength;
    };
    expect(tug(0)).toBeGreaterThan(0.3);
    expect(tug(Brace)).toBe(0);
    // Held, it is one tug.
    expect(kinds(hearStraight([flat], [...hold(20), ...hold(200, Tug)]))).toEqual(['tug 0']);
  });

  test('the chain: a hard catch counts more than a soft one, and hanging still is quiet', () => {
    const tower = (y: number) => roomOf([block(-20, 0, -1, 0)], [side(-0.3), side(0.6, y)]);
    // Bodkin drops from the height of Wren's feet, or has the chain nearly straight already.
    const [hard, soft] = [0.5, -4].map((y) => hearStraight([tower(y)], hold(300, Brace)));
    for (const heard of [hard, soft]) expect(only(heard, 'chainTight').length).toBeGreaterThan(0);
    const first = (heard: Heard[]): number => (only(heard, 'chainTight')[0] as { strength: number }).strength;
    expect(first(hard)).toBeGreaterThan(first(soft) + 0.2);
    expect(first(hard)).toBeLessThanOrEqual(1);
    for (const heard of [hard, soft]) expect(heard.filter(({ sure }) => sure > 150)).toEqual([]);
    // By turns tight and slack.
    const turns = only(hard, 'chainTight', 'chainSlack').map((e) => e.t);
    turns.forEach((t, i) => expect(t).toBe(i % 2 === 0 ? 'chainTight' : 'chainSlack'));
  });

  test('between two catches the chain has really been slack', () => {
    const world = new SimWorld([greyRoom]);
    const events = new Events(0, [greyRoom]);
    const random = randomButtons(4, ALL & ~Reset);
    let shortest = 0;
    let catches = 0;
    for (let i = 0; i < 21_600; i++) {
      world.step(random());
      const view = world.view();
      shortest = Math.min(shortest, chainLength(world));
      for (const { t } of events.update(view, view, view.tick)) {
        if (t !== 'chainTight') continue;
        if (catches++ > 0) expect(shortest).toBeLessThan(4.9);
        shortest = Infinity;
      }
    }
    world.dispose();
    expect(catches).toBeGreaterThan(20);
  });

  test('changing the room yields the room once, and nothing of being put there', () => {
    const rooms = [{ ...flat, exit: block(-3, 3, 0, 1) }, { ...flat, name: 'Far', spawns: [side(8, 0.54), side(9, 0.54)] as Room['spawns'] }];
    expect(kinds(hearStraight(rooms, hold(200)))).toEqual(['room']);
    expect(only(hearStraight(rooms, hold(200)), 'room')).toEqual([{ t: 'room', room: 1 }]);
    // What is held all through goes on.
    const level = [rooms[0], { ...rooms[1], spawns: [side(8), side(9)] as Room['spawns'] }];
    expect(kinds(hearStraight(level, hold(200, Skill, Brace))).sort()).toEqual(['brace 1', 'glow 0', 'room']);
  });

  test('who falls out of the room falls, and both return', () => {
    const edge = roomOf([block(-20, 0, -1, 0)], [side(-1), side(-2)], { fallY: -3, chainFrom: block(50, 51, 0, 1) });
    const heard = hearStraight([edge], [...hold(30), ...hold(60, Right)]);
    expect(kinds(heard)).toEqual(['fall 0', 'return 0', 'return 1']);
    expect((heard[0].e as { at: { y: number } }).at.y).toBeLessThan(-3);
    for (const { e } of heard.slice(1)) expect((e as { at: { y: number } }).at.y).toBeCloseTo(0.5, 1);
  });

  test('starting the room again with Reset is a return without a fall', () => {
    const heard = hearStraight([flat], [...hold(20, Left, Left), ...hold(RESET_TICKS * 3, Reset, Reset)]);
    expect(kinds(heard)).toEqual(['return 0', 'return 1']);
  });

  test('a ghost platform, a cracked floor, the bell and the end each come once', () => {
    const ghost = block(-2, 0, 3, 3.3);
    expect(hearStraight([{ ...flat, ghosts: [ghost] }], hold(60, Skill)).map(({ e }) => e)).toEqual([
      expect.objectContaining({ t: 'glow', who: 0, strength: 1 }),
      { t: 'ghostSolid', at: { x: ghost.x, y: ghost.y } },
    ]);
    const cracked = block(0, 3, -0.4, 0);
    const cellar = roomOf([block(-20, 0, -1, 0), block(-20, 20, -4, -3)], [side(-1), side(1)], { cracked: [cracked] });
    const heard = hearStraight([cellar], hold(120, 0, Skill));
    expect(only(heard, 'crack')).toEqual([{ t: 'crack', at: { x: cracked.x, y: cracked.y } }]);
    expect(kinds(heard).filter((k) => k !== 'chainTight' && k !== 'chainSlack')).toEqual(['heavy 1', 'crack', 'land 1']);

    const end = [{ ...flat, exit: block(-3, 3, 0, 1) }];
    expect(kinds(hearStraight(end, hold(200)))).toEqual(['finished']);
    expect(kinds(hearStraight(end, [...hold(60), ...hold(50, Reset, Reset)]))).toEqual(['finished', 'room']);
  });

  test('the chain snaps on once, in the first room of the story', () => {
    const heard = hearStraight(crookedSteeple.rooms, [...hold(150, Right, Right), ...hold(60)]);
    const snaps = only(heard, 'snap');
    expect(snaps).toHaveLength(1);
    expect(snaps[0]).toMatchObject({ at: { x: expect.any(Number), y: expect.any(Number) } });
    expect(only(hearStraight([flat], hold(60)), 'snap')).toEqual([]);
  });

  test('a push on the clapper that counts is told once, with whether it is in time', () => {
    const bell = { at: { x: 0, y: 8 }, clapper: block(-0.15, 0.15, 5, 5.5), swings: 2 };
    const room = roomOf([block(-9, 9, -3, -2), block(-9, -8, -2, 9), block(8, 9, -2, 9)], [side(-0.1, 6), side(0.1, 6)], { bell });
    const pushes = (wren: Buttons, bodkin: Buttons): GameEvent[] =>
      only(hearStraight([room], [...hold(12, Left, Right), ...hold(240), ...hold(30, wren, bodkin), ...hold(30)]), 'push');
    expect(pushes(Right, Right)).toEqual([{ t: 'push', at: { x: bell.clapper.x, y: bell.clapper.y }, strength: 1 }]);
    expect(pushes(Right, Left)).toEqual([]);
    expect(pushes(Right, 0)).toEqual([]);
  });

  test('each stroke of the bell rings once, also when it has rung in full', () => {
    const bell = { at: { x: 0, y: 8 }, clapper: block(-0.15, 0.15, 5, 5.5), swings: 2 };
    const room = roomOf([block(-9, 9, -3, -2), block(-9, -8, -2, 9), block(8, 9, -2, 9)], [side(-0.1, 6), side(0.1, 6)], { bell });
    const world = new SimWorld([room]);
    const events = new Events(1, [room]);
    const rings: GameEvent[] = [];
    let last = 0;
    let strokes = 0;
    for (let i = 0; i < 1800; i++) {
      const { angle } = world.view().bell!;
      const push = angle > last ? Right : angle < last ? Left : Right;
      last = angle;
      world.step(i < 12 ? [Left, Right] : i < 250 ? [0, 0] : [push, push]);
      const view = world.view();
      if (Math.abs(view.bell!.angle) === 0.3) strokes++;
      rings.push(...events.update(view, view, view.tick).filter((e) => e.t === 'ring'));
    }
    expect(world.view().bell!.rung).toBe(2);
    world.dispose();
    expect(strokes).toBeGreaterThan(4);
    expect(rings).toEqual(Array(strokes).fill({ t: 'ring', at: bell.at }));
  });
});

/** Views made by hand, for what play seldom brings about. */
describe('your own hero, guessed and corrected', () => {
  let blank: WorldView;
  beforeAll(() => {
    const world = new SimWorld([flat]);
    blank = world.view();
    world.dispose();
  });
  const at = (tick: number, wren: Partial<WorldView['heroes'][0]> = {}): WorldView => ({
    ...blank,
    tick,
    since: tick,
    heroes: [{ ...blank.heroes[0], ...wren }, blank.heroes[1]],
  });
  const told = (events: GameEvent[]): string[] => events.map((e) => e.t);

  test('a brace that comes a little later than guessed is the same one', () => {
    const events = new Events(0, [flat]);
    events.update(at(10), at(5), 5);
    expect(told(events.update(at(11, { bracing: true }), at(5), 5))).toEqual(['brace']);
    events.correct(at(11, { bracing: true }), at(11));
    expect(told(events.update(at(12), at(6), 6))).toEqual([]);
    expect(told(events.update(at(13, { bracing: true }), at(7), 7))).toEqual([]);
    for (let t = 8; t < 13; t++) expect(told(events.update(at(t + 6, { bracing: true }), at(t), t))).toEqual([]);
    for (let t = 13; t < 40; t++) expect(told(events.update(at(t + 6, { bracing: true }), at(t, { bracing: true }), t))).toEqual([]);
  });

  test('one that you let go of and press again is another', () => {
    const events = new Events(0, [flat]);
    events.update(at(10), at(5), 5);
    expect(told(events.update(at(11, { bracing: true }), at(5), 5))).toEqual(['brace']);
    expect(told(events.update(at(12), at(5), 5))).toEqual([]);
    expect(told(events.update(at(13, { bracing: true }), at(5), 5))).toEqual(['brace']);
    // Both turn out to be so.
    const truth = (t: number) => at(t, { bracing: t === 11 || t >= 13 });
    for (let t = 6; t < 40; t++) expect(told(events.update(truth(t + 8), truth(t), t))).toEqual([]);
  });

  test('one that was never guessed comes once it is certain', () => {
    const events = new Events(0, [flat]);
    events.update(at(10), at(5), 5);
    // The correction brought it, in the middle of what was past already.
    events.correct(at(10), at(10, { sinceJump: 2 }));
    const truth = (t: number) => at(t, t >= 8 ? { sinceJump: t - 8 } : {});
    const heard: [number, string[]][] = [];
    for (let t = 6; t < 30; t++) heard.push([t, told(events.update(truth(t + 5), truth(t), t))]);
    expect(heard.filter(([, e]) => e.length > 0)).toEqual([[8, ['jump']]]);
  });

  test('a jump that was guessed and never was does not hide the next', () => {
    const events = new Events(0, [flat]);
    events.update(at(10), at(5), 5);
    expect(told(events.update(at(11, { sinceJump: 0 }), at(5), 5))).toEqual(['jump']);
    events.correct(at(11, { sinceJump: 0 }), at(11));
    for (let t = 6; t < 40; t++) expect(told(events.update(at(t + 6), at(t), t))).toEqual([]);
    expect(told(events.update(at(46, { sinceJump: 0 }), at(40), 40))).toEqual(['jump']);
  });

  test('a jump that comes a little later than guessed, once it was taken back, is the same one', () => {
    const events = new Events(0, [flat]);
    events.update(at(10), at(5), 5);
    expect(told(events.update(at(11, { sinceJump: 0 }), at(5), 5))).toEqual(['jump']);
    events.correct(at(11, { sinceJump: 0 }), at(11));
    expect(told(events.update(at(12), at(6), 6))).toEqual([]);
    expect(told(events.update(at(13, { sinceJump: 0 }), at(7), 7))).toEqual([]);
  });

  test('a jump that moves by a tick or two does not hide the hop after it', () => {
    const events = new Events(0, [flat]);
    events.update(at(10), at(5), 5);
    expect(told(events.update(at(11, { sinceJump: 0 }), at(5), 5))).toEqual(['jump']);
    events.correct(at(13, { sinceJump: 2 }), at(13, { sinceJump: 1 }));
    expect(told(events.update(at(14, { sinceJump: 2 }), at(6), 6))).toEqual([]);
    expect(told(events.update(at(18, { sinceJump: 0 }), at(7), 7))).toEqual(['jump']);
  });

  test('a hop that is taken back, but not the jump before it, is told no more when it comes after all', () => {
    const events = new Events(0, [flat]);
    events.update(at(10), at(5), 5);
    expect(told(events.update(at(11, { sinceJump: 0 }), at(5), 5))).toEqual(['jump']);
    expect(told(events.update(at(17, { sinceJump: 0 }), at(6), 6))).toEqual(['jump']);
    events.correct(at(17, { sinceJump: 0 }), at(17, { sinceJump: 6 }));
    expect(told(events.update(at(19, { sinceJump: 0 }), at(7), 7))).toEqual([]);
  });

  test('one that was guessed and never was, in a run that is over, does not hide one in the next run', () => {
    const events = new Events(0, [flat]);
    events.update(at(100), at(95), 95);
    expect(told(events.update(at(101, { sinceJump: 0 }), at(95), 95))).toEqual(['jump']);
    events.correct(at(101, { sinceJump: 0 }), at(101));
    expect(told(events.update(at(0), at(0), 0))).toEqual([]);
    expect(told(events.update(at(5, { sinceJump: 0 }), at(1), 1))).toEqual(['jump']);
  });

  test('nothing is taken for certain before the partner has said where to begin', () => {
    const events = new Events(1, [flat, flat]);
    expect(events.update({ ...at(0), room: 1 }, { ...at(0), room: 1 }, -1)).toEqual([]);
    expect(events.update(at(3), at(1), 2)).toEqual([]);
  });
});
