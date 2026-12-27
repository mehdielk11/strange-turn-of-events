import { beforeAll, expect, test } from 'vitest';
import { LocalSession } from '../../src/app/localSession';
import { Btn } from '../../src/sim/buttons';
import { greyRoom } from '../../src/sim/levels/grey';
import { DT } from '../../src/sim/tuning';
import { initSim, SimWorld } from '../../src/sim/world';

beforeAll(initSim);
const FRAME = DT * 1000;

function setUp() {
  let at = 1000;
  const world = new SimWorld([greyRoom]);
  const session = new LocalSession(world, () => at);
  const run = (frames: number, wren = 0, bodkin = 0): void => {
    for (let i = 0; i < frames; i++) session.frame([wren, bodkin], (at += FRAME));
  };
  run(60);
  return { world, session, run, pass: (ms: number) => void (at += ms) };
}

test('both heroes move at the same time, and every tick is told once', () => {
  const { world, session, run } = setUp();
  session.takeConfirmed();
  const before = world.view();
  run(30, Btn.Right, Btn.Left);
  const after = world.view();
  expect(after.heroes[0].pos.x).toBeGreaterThan(before.heroes[0].pos.x + 0.5);
  expect(after.heroes[1].pos.x).toBeLessThan(before.heroes[1].pos.x - 0.5);
  const ticks = session.takeConfirmed().map((v) => v.tick);
  expect(ticks).toEqual(Array.from({ length: after.tick - before.tick }, (_, i) => before.tick + 1 + i));
  expect(session.takeConfirmed()).toHaveLength(1);
});

test('nothing moves while the menu is open; a hidden tab counts down before it goes on', () => {
  const { world, session, run, pass } = setUp();
  const { tick } = world.view();
  session.setStopped(true);
  run(100, Btn.Right);
  expect(world.view().tick).toBe(tick);
  expect([session.status, session.pause]).toEqual(['paused', null]);
  session.setStopped(false);
  run(10);
  // The time that passed is not made up for.
  expect(world.view().tick - tick).toBeLessThanOrEqual(11);

  session.setAway(true);
  expect(session.pause).toEqual({ mine: true, theirs: false, left: null });
  session.setAway(false);
  expect(session.pause!.left).toBeGreaterThan(2000);
  pass(3100);
  expect(session.status).toBe('playing');
});
