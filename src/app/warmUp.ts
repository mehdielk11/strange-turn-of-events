import { Btn, type Buttons } from '../sim/buttons';
import { greyRoom } from '../sim/room';
import { SimWorld } from '../sim/world';

/** Both run to the edge and one jumps, tugs and hangs, for this many steps each. */
const MOVES: [Buttons, Buttons, number][] = [
  [0, 0, 20],
  [Btn.Right, Btn.Right | Btn.Jump, 60],
  [Btn.Right | Btn.Tug, Btn.Brace, 60],
  [Btn.Left | Btn.Jump, Btn.Skill, 60],
];

/**
 * Plays a little in a world that is thrown away. The browser compiles each part of the physics when it is first used:
 * about 50 ms for the first step and 20 ms for the first replay, which would hold up both windows in the middle of play.
 */
export function warmUp(): void {
  const world = new SimWorld(greyRoom);
  for (const [wren, bodkin, steps] of MOVES) {
    for (let i = 0; i < steps; i++) world.step([wren, bodkin]);
    world.restore(world.save());
  }
  world.view();
  world.dispose();
}
