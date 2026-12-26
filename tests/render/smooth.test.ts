import { beforeAll, expect, test } from 'vitest';
import { Motion } from '../../src/render/motion';
import { Btn } from '../../src/sim/buttons';
import { flatRoom } from '../../src/sim/room';
import { initSim } from '../../src/sim/world';
import { start } from '../net/helpers';

beforeAll(initSim);

test.each([60, 144, 240])('on a %i Hz screen a hero runs evenly and jumps in a smooth curve', (hz) => {
  const d = start({}, 1, flatRoom);
  for (const side of d.sides) side.holds(() => 0);
  d.run(500);
  const [a, b] = d.sides;
  const motion = new Motion(flatRoom.boxes, 1);
  const frames = (count: number) =>
    Array.from({ length: count }, () => {
      d.ms += 1000 / hz;
      b.frame();
      a.frame();
      return motion.draw(a.world.view(), a.session.ahead, false, 1 / hz).heroes[0].pos;
    });

  a.holds(() => Btn.Right);
  frames(Math.ceil(hz * 0.3));
  // Not so far that the chain tightens.
  const run = frames(hz / 2);
  // 5 m/s, in equal steps (within the 0.001 mm that positions are rounded to), although most frames run no tick at all.
  run.slice(1).forEach((p, i) => expect(p.x - run[i].x).toBeCloseTo(5 / hz, 5));

  a.holds(() => Btn.Right | Btn.Jump);
  const jump = frames(Math.ceil(hz * 0.6)).filter((p) => p.y > 0.7);
  expect(jump.length).toBeGreaterThan(hz * 0.4);
  // Gravity takes 0.42 m/s a tick. From frame to frame the speed changes by no more than that.
  const rise = jump.slice(1).map((p, i) => (p.y - jump[i].y) * hz);
  rise.slice(1).forEach((v, i) => expect(Math.abs(v - rise[i])).toBeLessThan(0.43));
});
