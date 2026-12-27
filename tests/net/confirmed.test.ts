import { beforeAll, expect, test } from 'vitest';
import type { Message } from '../../src/net/link';
import { Btn } from '../../src/sim/buttons';
import { greyRoom } from '../../src/sim/levels/grey';
import { fingerprint } from '../../src/sim/math';
import { SimWorld, initSim, type WorldView } from '../../src/sim/world';
import { junkSaves } from '../sim/helpers';
import { start, type Duel } from './helpers';

beforeAll(initSim);

/** Takes what each side is told to be certain, once a frame, for `ms`. */
function gather(d: Duel, ms: number, into: [WorldView[], WorldView[]] = [[], []]): [WorldView[], WorldView[]] {
  d.run(ms, (p) => {
    const { session, world } = d.sides[p];
    const views = session.takeConfirmed();
    expect(views.length).toBeGreaterThan(0);
    expect(views.at(-1)).toEqual(session.confirmed);
    expect(session.confirmed.tick).toBe(Math.max(0, session.confirmedTick));
    expect(session.confirmedTick).toBeLessThanOrEqual(world.tick);
    // With nothing new, the last one comes again.
    const last = into[p].at(-1);
    for (const v of views) if (v.tick !== last?.tick || v.room !== last.room) into[p].push(v);
  });
  return into;
}

/** What a world that never guessed is like after each of these ticks, with the buttons that player `p` knows of. */
function straightViews(d: Duel, p: number, ticks: number): WorldView[] {
  const world = new SimWorld(d.rooms);
  const views = [world.view()];
  for (const used of d.sides[p].world.used.slice(0, ticks)) {
    world.step(used);
    views.push(world.view());
  }
  world.dispose();
  return views;
}

test.each([
  [0, 0],
  [75, 0.1],
  [150, 0.1],
])('every tick is told once, in order, and as it is without lag (%i ms, loss %f)', (oneWayMs, loss) => {
  const d = start({ oneWayMs, loss, jitterMs: oneWayMs / 5 }, 51);
  const seen = gather(d, 15_000);
  for (const [p, views] of seen.entries()) {
    expect(views.length).toBeGreaterThan(600);
    expect(views).toEqual(straightViews(d, p, views.length - 1));
  }
}, 30_000);

test('it is never more ticks behind than may be guessed', () => {
  const d = start({ oneWayMs: 150, loss: 0.1 }, 52);
  d.run(1000);
  d.run(5000, (p) => {
    const { session, world } = d.sides[p];
    expect(world.tick - session.confirmedTick).toBeLessThanOrEqual(10);
  });
});

test('nothing is certain, not even the room, until the partner has said where to begin', () => {
  const d = start({ oneWayMs: 150 }, 53, [greyRoom, greyRoom], [1, 0]);
  d.run(100);
  expect(d.sides[0].session.confirmedTick).toBe(-1);
  const [views] = gather(d, 2000);
  const from = views.findIndex((v) => v.room === 0);
  expect(views.slice(from).map((v) => v.tick)).toEqual(views.slice(from).map((_, i) => i));
});

test('a run that starts over is told from its tick 0', () => {
  const d = start({ oneWayMs: 50 }, 54);
  gather(d, 3000);
  const [stayed] = d.sides;
  const before = stayed.session.confirmedTick;
  d.reload(1);
  const [views] = gather(d, 2000);
  const again = views.findIndex((v) => v.tick === 0);
  expect(before).toBeGreaterThan(100);
  expect(again).toBeGreaterThanOrEqual(0);
  expect(views.slice(again).map((v) => v.tick)).toEqual(views.slice(again).map((_, i) => i));
});

/** Player 0 sends this at its next comparison as the world that is right. */
function claim(d: Duel, data: Uint8Array): void {
  let done = false;
  d.tap = (m): Message[] => {
    if (done || m.t !== 'print' || m.tick <= d.sides[0].world.tick - 60 || d.sides[1].world.tick <= m.tick) return [m];
    done = true;
    return [{ ...m, value: fingerprint(data) }, { t: 'state', run: m.run, tick: m.tick, data }];
  };
}

test.each([false, true])('after a repair the last tick is told again, as it is now, and all that follow it (at once: %s)', (atOnce) => {
  const d = start({ oneWayMs: 60 }, 55);
  for (const s of d.sides) s.holds(() => 0);
  gather(d, 3000);
  const [{ session: right }, { session, world }] = d.sides;
  const elsewhere = new SimWorld(d.rooms);
  for (let i = 0; i < world.tick; i++) elsewhere.step([Btn.Right, 0]);
  world.restore(elsewhere.save());
  elsewhere.dispose();
  const at = world.tick;
  const views: WorldView[] = [];
  let stood = false;
  d.run(1000, (p) => {
    if (p === 0) return;
    views.push(...session.takeConfirmed());
    // No more frames once the worlds were compared, so that the repair begins at the very tick that was told last.
    if (atOnce && !stood && session.stats.mismatches === 0 && session.confirmedTick > at && session['run'].prints.has(session.confirmedTick)) {
      stood = d.sides[1].hidden = true;
    }
  });
  expect(stood).toBe(atOnce);
  d.sides[1].hidden = false;
  d.run(1500, (p) => void (p === 1 && views.push(...session.takeConfirmed())));
  expect(session.stats.mismatches).toBe(1);
  const heroes = JSON.stringify(right.confirmed.heroes);
  // What is not right comes first, then one tick a second time, and from there on all is right and none left out.
  const again = views.findIndex((v, i) => i > 0 && JSON.stringify(v.heroes) === heroes && JSON.stringify(views[i - 1].heroes) !== heroes);
  expect(again).toBeGreaterThan(0);
  expect(views[again].tick).toBe(views[again - 1].tick);
  for (const [i, v] of views.slice(again).entries()) {
    expect(JSON.stringify(v.heroes)).toBe(heroes);
    if (i > 0) expect(v.tick - views[again + i - 1].tick).toBeLessThanOrEqual(1);
  }
});

test('a world of the partner that cannot be used changes nothing of it', () => {
  const d = start({ oneWayMs: 50 }, 56);
  const seen = gather(d, 3000);
  const { world, session } = d.sides[1];
  const bad = junkSaves(world).find(({ name }) => name === 'a room that does not exist')!;
  // One that can be loaded but breaks as it is played on, after it has run through ticks that were not told yet.
  const other = new SimWorld(d.rooms);
  for (let i = 0; i < world.tick; i++) other.step([Btn.Right, Btn.Right]);
  const data = other.save();
  other.dispose();
  const { restore, step } = world;
  let breaksAt = Infinity;
  let broke = 0;
  let used = world.used;
  world.restore = (save) => {
    breaksAt = fingerprint(save) === fingerprint(data) ? session['run'].tick - 1 : Infinity;
    used = [...world.used];
    restore.call(world, save);
  };
  world.step = (buttons) => {
    if (session['run'].tick === breaksAt) {
      broke++;
      breaksAt = Infinity;
      world.used = used;
      throw new WebAssembly.RuntimeError('unreachable');
    }
    step.call(world, buttons);
  };
  for (const save of [bad.data, data, data]) {
    claim(d, save);
    gather(d, 1500, seen);
  }
  expect(broke).toBe(2);
  expect(seen[1]).toEqual(straightViews(d, 1, seen[1].length - 1));
});
