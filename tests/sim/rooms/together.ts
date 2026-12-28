import { expect } from 'vitest';
import { INPUT_DELAY } from '../../../src/net/tuning';
import type { Room } from '../../../src/sim/room';
import { expectSame, FRAME_MS, start, type Duel, type Lag } from '../../net/helpers';
import type { Script } from '../search';

/** Parts of a frame, each shorter than a tick: all ticks of one call get the same buttons, and a recording has its own for each. */
const PARTS = 4;

/**
 * Two windows on a bad line. Each player presses their own half of the recording, tick by tick. Both must see the end of it,
 * and the worlds be the same.
 */
export function playTogether(rooms: Room[], script: Script, lag: Lag, seed: number, onFrame: (d: Duel, player: 0 | 1) => void = () => {}): Duel {
  const d = start(lag, seed, rooms);
  d.sides.forEach(({ session, world }, player) => {
    const frame = session.frame.bind(session);
    session.frame = () => {
      for (let i = PARTS - 1; i >= 0; i--) frame(script[world.tick + INPUT_DELAY]?.[player] ?? 0, d.ms - (i * FRAME_MS) / PARTS);
    };
  });
  // As long as it takes, and some more for the rest to become certain.
  d.runUntilConfirmed(script.length, (p) => onFrame(d, p));
  for (const { world } of d.sides) {
    expect(world.used.slice(0, script.length)).toEqual(script);
    expect(world.view().finished).toBe(true);
  }
  expectSame(d, Math.ceil((script.length + 1) / 300) * 300);
  expect(d.sides.map((s) => s.session.stats.mismatches)).toEqual([0, 0]);
  return d;
}
