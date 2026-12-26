import { beforeAll, expect, test } from 'vitest';
import { Btn, type Buttons } from '../../src/sim/buttons';
import { flatRoom } from '../../src/sim/room';
import { initSim } from '../../src/sim/world';
import { expectSame, FRAME_MS, start } from './helpers';

beforeAll(initSim);

const mean = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length;

test.each([
  [0, 0],
  [50, 0],
  [50, 0.02],
  [75, 0.05],
  [150, 0.1],
])('one-way %ims, loss %f: final worlds match, 0 mismatches', (oneWayMs, loss) => {
  const d = start({ oneWayMs, loss, jitterMs: oneWayMs / 5 });
  expectSame(d, 3600);
  for (const { world, session, replays } of d.sides) {
    expect(session.stats.mismatches).toBe(0);
    if (oneWayMs > 0) {
      // Otherwise this would prove nothing: guesses were wrong, and ticks were run again.
      expect(world.corrected).toBeGreaterThan(300);
      expect(replays.length).toBeGreaterThan(100);
      expect(Math.max(...replays)).toBeLessThanOrEqual(10);
    }
  }
  // Every button was pressed by both.
  for (const player of [0, 1] as const) {
    expect(d.sides[0].world.used.reduce((all, u) => all | u[player], 0)).toBe(127);
  }
}, 30_000);

test.each([0, 50, 150])('own buttons take effect after exactly 2 ticks at any lag (%i ms)', (oneWayMs) => {
  const d = start({ oneWayMs, loss: oneWayMs / 1500 }, 2, [flatRoom]);
  const pressedAt = [60, 67];
  const speeds: [number[], number[]] = [[], []];
  for (const p of [0, 1] as const) d.sides[p].holds((tick) => (tick >= pressedAt[p] ? Btn.Right : 0));
  d.run(3000, (p) => {
    const { world } = d.sides[p];
    speeds[p][world.tick] ??= world.view().heroes[p].vel.x;
  });
  for (const p of [0, 1] as const) {
    const { used } = d.sides[p].world;
    expect(used[pressedAt[p] + 1][p]).toBe(0);
    expect(used[pressedAt[p] + 2][p]).toBe(Btn.Right);
    // What step T + 2 did is seen at tick T + 3.
    expect(speeds[p][pressedAt[p] + 2]).toBe(0);
    expect(speeds[p][pressedAt[p] + 3]).toBeGreaterThan(0.5);
  }
});

test('presses act on time in frames that run no tick or several, and short ones are not lost', () => {
  const d = start({ oneWayMs: 50 });
  d.run(1000);
  const [a] = d.sides;
  const expected = new Map<number, Buttons>();
  const lengths = [3, 7, 5, 25, 16, 45, 2, 33, 9];
  let waiting = 0;
  let empty = 0;
  let several = 0;
  for (let i = 0; i < 600; i++) {
    const buttons = [Btn.Jump, 0, 0, Btn.Skill, Btn.Left | Btn.Tug, 0, Btn.Right][i % 7];
    a.holds(() => buttons);
    a.nextFrameAt = d.ms + lengths[i % lengths.length];
    const from = a.world.tick;
    d.run(lengths[i % lengths.length]);
    const ran = a.world.tick - from;
    waiting |= buttons;
    if (ran === 0) empty++;
    if (ran > 1) several++;
    for (let n = 0; n < ran; n++) expected.set(from + n + 2, n === 0 ? waiting : buttons);
    if (ran > 0) waiting = 0;
  }
  expect(empty).toBeGreaterThan(50);
  expect(several).toBeGreaterThan(50);
  d.run(500);
  const ticks = [...expected.keys()];
  expect(ticks.map((t) => a.world.used[t][0])).toEqual([...expected.values()]);
  // The partner saw the same presses.
  expect(ticks.map((t) => d.sides[1].world.used[t][0])).toEqual([...expected.values()]);
});

test('a short press while stalled acts on the next tick to run; one while the partner is away does not', () => {
  const d = start({}, 5, [flatRoom]);
  for (const s of d.sides) s.holds(() => 0);
  d.run(1000);
  const [a, b] = d.sides;
  const pressFor = (ms: number, button: Buttons) => {
    a.holds(() => button);
    d.run(ms);
    a.holds(() => 0);
  };
  b.paused = true;
  d.run(400);
  expect(a.session.status).toBe('stalled');
  const stalledAt = a.world.tick;
  pressFor(17, Btn.Skill);
  d.run(100);
  b.paused = false;
  d.run(300);
  expect(a.world.used[stalledAt + 1][0]).toBe(0);
  expect(a.world.used[stalledAt + 2][0]).toBe(Btn.Skill);
  expect(a.world.used[stalledAt + 3][0]).toBe(0);

  b.paused = true;
  d.run(1500);
  expect(a.session.status).toBe('waiting');
  const waitingAt = a.world.tick;
  pressFor(17, Btn.Jump);
  d.run(100);
  b.paused = false;
  d.run(500);
  expect(a.world.tick).toBeGreaterThan(waitingAt + 10);
  expect(a.world.used.slice(waitingAt).every((u) => u[0] === 0)).toBe(true);
});

// How far apart the two windows' frames are decides how long a message waits for the next one.
test.each([0, 1, 4, 8, 12, 16])('at 50 ms one way, average replay is at most 3 ticks (frames %i ms apart)', (apart) => {
  const d = start({ oneWayMs: 50 }, 3);
  d.sides[1].nextFrameAt = d.sides[0].nextFrameAt + apart;
  d.runUntilConfirmed(1800);
  for (const { replays } of d.sides) {
    expect(replays.length).toBeGreaterThan(100);
    expect(mean(replays)).toBeLessThanOrEqual(3);
  }
}, 30_000);

test.each([
  [50, 0],
  [150, 0.1],
])('neither side runs more than 2 ticks ahead on average (%i ms, loss %f)', (oneWayMs, loss) => {
  for (const late of [0, 1] as const) {
    const d = start({ oneWayMs, loss, jitterMs: 20 }, 4 + late);
    const ahead: number[] = [];
    d.run(1000);
    // Left alone, the side that stood still would stay 8 ticks behind for good.
    d.sides[late].nextFrameAt += 8 * FRAME_MS;
    d.runUntilConfirmed(3600, () => ahead.push(d.sides[0].world.tick - d.sides[1].world.tick));
    expect(Math.abs(mean(ahead))).toBeLessThanOrEqual(2);
    // It is not only the average: later on it is level for good.
    const settled = ahead.slice(ahead.length / 2);
    expect(Math.abs(mean(settled))).toBeLessThanOrEqual(1.5);
  }
}, 30_000);

test('partner silent: stalls at 10 ticks, then waiting', () => {
  const d = start({}, 6);
  d.run(2000);
  const [a, b] = d.sides;
  expect(a.session.status).toBe('playing');
  b.paused = true;
  b.link.pump();
  // The partner's last buttons are for 2 ticks after the last one it ran.
  const confirmed = b.world.tick + 1;
  const { stalls } = a.session.stats;
  d.run(500);
  expect(a.session.status).toBe('stalled');
  expect(a.world.tick - 1 - confirmed).toBe(10);
  d.run(400);
  expect(a.session.status).toBe('stalled');
  d.run(200);
  expect(a.session.status).toBe('waiting');
  expect(a.world.tick - 1 - confirmed).toBe(10);
  expect(a.session.stats.stalls).toBe(stalls + 1);
});

test.each([0, 1] as const)('5 second pause of player %i, then return: at most 3 ticks per frame, worlds match', (p) => {
  const d = start({ oneWayMs: 50, loss: 0.02 }, 7);
  d.run(5000);
  const [side, partner] = [d.sides[p], d.sides[1 - p]];
  const before = side.world.tick;
  side.paused = true;
  d.run(5000);
  expect(partner.session.status).toBe('waiting');
  expect(partner.world.tick).toBeLessThan(before + 20);
  side.paused = false;
  d.run(500);
  expect(d.sides.map((s) => s.session.status)).toEqual(['playing', 'playing']);
  // On from where it stood, not from the start and not in a rush.
  expect(side.world.tick).toBeGreaterThan(before + 10);
  expect(side.world.tick).toBeLessThan(before + 45);
  expectSame(d, 900);
  for (const s of d.sides) {
    expect(s.mostTicksInFrame).toBeLessThanOrEqual(3);
    expect(s.session.stats.mismatches).toBe(0);
  }
});

test.each([0, 1] as const)('partner reloads: both restart from tick 0 and match (player %i reloads)', (p) => {
  const d = start({ oneWayMs: 50, loss: 0.02 }, 8);
  d.run(5000);
  const stayed = d.sides[1 - p];
  expect(stayed.world.tick).toBeGreaterThan(200);
  d.reload(p);
  d.run(1000);
  expect(stayed.world.restoredTo).toContain(0);
  expect(stayed.world.tick).toBeLessThan(60);
  expectSame(d, 600);
  expect(d.sides.map((s) => s.session.stats.mismatches)).toEqual([0, 0]);
});

test.each([0, 1] as const)('a corrupted world is repaired within 60 ticks (player %i)', (p) => {
  const d = start({ oneWayMs: 50 }, 9);
  // Nobody presses anything new, so no wrong guess puts the world back before the damage.
  for (const s of d.sides) s.holds(() => 0);
  d.run(3000);
  const { world } = d.sides[p];
  const other = d.sides[1 - p].world;
  const damaged = start();
  for (let i = 0; i < world.tick; i++) damaged.sides[0].world.step([Btn.Right, Btn.Right]);
  world.restore(damaged.sides[0].world.save());
  const at = world.tick;
  const x = (w: typeof world) => w.view().heroes.map((h) => h.pos.x);
  expect(x(world)).not.toEqual(x(other));
  d.run(1000);
  expect(world.tick).toBeLessThanOrEqual(at + 60);
  expect(d.sides[0].session.stats.mismatches).toBeGreaterThan(0);
  // Standing still, so both show the same place whatever tick they are at.
  expect(x(world)).toEqual(x(other));
  expect(d.sides.map((s) => s.session.stats.mismatches)).toEqual([1, 1]);
  const next = Math.ceil((at + 60) / 300) * 300;
  for (const [i, s] of d.sides.entries()) s.holds(() => (i === 0 ? Btn.Left : Btn.Jump));
  d.runUntilConfirmed(next);
  expect(d.sides[0].world.prints.get(next)).toBe(d.sides[1].world.prints.get(next));
});


test('ahead tells how far between two ticks a frame falls, and stays at a full tick while stalled', () => {
  const d = start({}, 3, [flatRoom]);
  d.run(500);
  const [a, b] = d.sides;
  const shown = () => a.world.tick + a.session.ahead;
  a.frame();
  let before = shown();
  for (const ms of [7, 7, 5, 25, 3, 7]) {
    d.ms += ms;
    b.frame();
    a.frame();
    expect(shown() - before).toBeCloseTo(ms / FRAME_MS);
    expect(a.session.ahead).toBeGreaterThanOrEqual(0);
    expect(a.session.ahead).toBeLessThan(1);
    before = shown();
  }

  b.paused = true;
  d.run(500);
  expect(a.session.status).toBe('stalled');
  expect(a.session.ahead).toBe(1);
});

test('ticks go by the time a frame is for, however late it comes', () => {
  const d = start({ oneWayMs: 50 }, 4, [flatRoom]);
  const [a] = d.sides;
  // This side's frames come up to 12 ms late, by a different time each. It is told when they were due.
  let late = 0;
  a.frame = () => {
    const due = d.ms;
    late = (late + 5) % 13;
    d.ms = due + late;
    a.link.pump();
    a.session.frame(0, due);
    d.ms = due;
  };
  const shown: number[] = [];
  d.run(3000, (p) => {
    if (p === 0) shown.push(a.world.tick + a.session.ahead);
  });
  const steps = shown.slice(60).map((s, i) => s - shown[i + 59]);
  for (const step of steps) expect(step).toBeCloseTo(1, 6);
});

test('ping counts from when a message is sent, not from the time its frame is for', () => {
  const pings = [0, 12].map((late) => {
    const d = start({ oneWayMs: 50 }, 4, [flatRoom]);
    const [a] = d.sides;
    a.frame = () => {
      a.link.pump();
      a.session.frame(0, d.ms - late);
    };
    d.run(3000);
    return a.session.stats.pingMs;
  });
  expect(pings[1]).toBe(pings[0]);
});
