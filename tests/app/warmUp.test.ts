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
  const play = (): number => {
    const saves: Uint8Array[] = [];
    let slowest = 0;
    for (let i = 0; i < 40; i++) {
      slowest = Math.max(slowest, time(() => saves.push(world.save())), time(() => world.step(buttons)));
    }
    return Math.max(slowest, time(() => world.restore(saves[30])));
  };
  const first = play();
  world.dispose();
  // Cold, the first step takes 50 ms and the first replay 20. Compared with the warm-up, as a busy computer slows both.
  expect(first).toBeLessThan(warming / 10);
});
