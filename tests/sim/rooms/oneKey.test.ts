import { beforeAll, expect, test } from 'vitest';
import { Btn, type Buttons } from '../../../src/sim/buttons';
import { initSim, SimWorld, type HeroView } from '../../../src/sim/world';
import { follow } from '../steps';
import { solved } from './solutions';

beforeAll(initSim);

const HOLD = Btn.Brace | Btn.Grab;
/**
 * As the keys do it: there is only one to hold on, which braces and grabs. Whoever climbs with it stands fast once the feet are
 * on the ledge, sees that, and lets go to walk on.
 */
const asPressed = (buttons: Buttons, { bracing }: HeroView): Buttons => {
  if ((buttons & HOLD) === 0) return buttons;
  return bracing && (buttons & HOLD) === Btn.Grab ? buttons & ~HOLD : buttons | HOLD;
};

test.each(Object.entries(solved))('%s can be finished with one key to hold on', (_, { room, legs }) => {
  const world = new SimWorld([room]);
  for (let i = 0; i < 20; i++) world.step([0, 0]);
  expect(follow(world, legs(), asPressed).script.length).toBeGreaterThan(60);
  world.dispose();
});
