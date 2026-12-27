import { beforeAll, describe, expect, test } from 'vitest';
import { initSim } from '../../src/sim/world';
import { gaps } from './rooms/gaps';
import { beat, sloppy, steady, swingOver } from './swings';

beforeAll(initSim);

/** Every 10 cm from the very edge to 1.2 m behind it. */
const PLACES = Array.from({ length: 13 }, (_, i) => i / 10);
/** A try that takes longer than this many steps is no fun. */
const MOST = 720;

describe.each(gaps)('$name', (gap) => {
  test.each(gap.anchors)('wherever hero %i braces, who only pumps gets over', (anchor) => {
    const missed = [steady, sloppy(1), sloppy(2), sloppy(3), beat].flatMap((pump) =>
      PLACES.filter((back) => swingOver(gap, anchor, back, pump, MOST) === null).map((back) => `${pump.name} from ${back} m`),
    );
    expect(missed).toEqual([]);
  }, 60_000);
});
