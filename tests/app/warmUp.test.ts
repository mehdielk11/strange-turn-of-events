import { expect, test } from 'vitest';
import { warmUp } from '../../src/app/warmUp';
import { Btn, type Buttons } from '../../src/sim/buttons';
import { greyRoom } from '../../src/sim/levels/grey';
import { initSim, SimWorld } from '../../src/sim/world';

const time = (work: () => void): number => {
  const from = performance.now();
  work();
  return performance.now() - from;
};

// Alone in its file, as anything that has used the physics before would hide a missing warm-up.
test('after the warm-up, the first steps and the first replay of a game take no longer than later ones', async () => {
  await initSim();
  const warming = time(() => warmUp());

  const world = new SimWorld([greyRoom]);
  const buttons: [Buttons, Buttons] = [Btn.Right | Btn.Jump, Btn.Left];
  // What costs time when cold, and once only: each such thing is timed the first time it is done. Timing more than that
  // would only add moments at which another program can come between.
  const slowest: number[] = [];
  const saves: Uint8Array[] = [];
  slowest.push(time(() => saves.push(world.save())), time(() => world.step(buttons)));
  for (let i = 1; i < 40; i++) {
    saves.push(world.save());
    world.step(buttons);
  }
  slowest.push(time(() => world.restore(saves[30])), time(() => world.step(buttons)));
  const first = Math.max(...slowest);
  world.dispose();
  // Cold, the first step takes 50 ms and the first replay 20. Compared with the warm-up, as a busy computer slows both.
  expect(first).toBeLessThan(warming / 10);
});
