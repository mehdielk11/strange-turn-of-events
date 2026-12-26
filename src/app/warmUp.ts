import { Btn, type Buttons } from '../sim/buttons';
import { greyRoom } from '../sim/levels/grey';
import type { Room } from '../sim/room';
import { EXIT_TICKS } from '../sim/tuning';
import { SimWorld } from '../sim/world';

/** All of it is exit, so whoever stands there for long enough is in the next room. */
const doorway: Room = { ...greyRoom, exit: { x: 0, y: 0, hw: 100, hh: 100 } };

/** Both run to the edge and one jumps, tugs and hangs, for this many steps each. */
const MOVES: [Buttons, Buttons, number][] = [
  // Out of the doorway: once they have come down on the floor.
  [0, 0, EXIT_TICKS + 20],
  [Btn.Right, Btn.Right | Btn.Jump, 60],
  [Btn.Right | Btn.Tug, Btn.Brace, 60],
  [Btn.Left | Btn.Jump, Btn.Skill, 60],
];

/**
 * Plays a little in a world that is thrown away. The browser compiles each part of the physics when it is first used:
 * about 50 ms for the first step and 20 ms for the first replay, which would hold up both windows in the middle of play.
 */
export function warmUp(): void {
  const world = new SimWorld([doorway, greyRoom]);
  for (const [wren, bodkin, steps] of MOVES) {
    for (let i = 0; i < steps; i++) world.step([wren, bodkin]);
    world.restore(world.save());
  }
  world.view();
  world.dispose();
}
