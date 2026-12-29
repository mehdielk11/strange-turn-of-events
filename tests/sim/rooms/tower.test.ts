import { beforeAll, expect, test } from 'vitest';
import { tower } from '../../../src/sim/levels';
import { initSim, SimWorld } from '../../../src/sim/world';
import { throughTower } from './throughTower';
import { playTogether } from './together';

const inFull = import.meta.env.MODE === 'rooms';

beforeAll(initSim);

test.runIf(inFull)('the whole tower can be climbed, also by two far apart on a bad line, and both see the same', () => {
  const script = throughTower();
  const world = new SimWorld(tower.rooms);
  const seen = new Set<number>();
  for (const buttons of script) {
    seen.add(world.view().room);
    world.step(buttons);
  }
  expect([...seen]).toEqual(tower.rooms.map((_, i) => i));
  expect(world.view().finished).toBe(true);
  world.dispose();
  playTogether(tower.rooms, script, { oneWayMs: 50, loss: 0.02 }, 1);
}, 900_000);
