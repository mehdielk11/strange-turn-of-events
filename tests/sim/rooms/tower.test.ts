import { beforeAll, expect, test } from 'vitest';
import { crookedSteeple, tower } from '../../../src/sim/levels';
import { climbs } from '../../../src/sim/levels/climbs';
import { initSim, SimWorld } from '../../../src/sim/world';
import type { Script } from '../search';
import { throughRoom } from '../walk';
import { goAllTheWay } from './climbing';
import { playTogether } from './together';

const inFull = import.meta.env.MODE === 'rooms';

beforeAll(initSim);

/** From the cellar to the peak: each room by its recording, each climb as the pair in the tests goes up. */
function throughTower(): Script {
  return tower.rooms.flatMap(({ name }) => {
    const climb = climbs.find(({ room }) => room.name === name);
    return climb ? goAllTheWay(climb).script : throughRoom(crookedSteeple.rooms.findIndex((r) => r.name === name));
  });
}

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
