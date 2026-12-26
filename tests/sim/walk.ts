import { Btn, type Buttons } from '../../src/sim/buttons';
import { crookedSteeple } from '../../src/sim/levels';
import type { Room } from '../../src/sim/room';
import { EXIT_TICKS } from '../../src/sim/tuning';
import { SimWorld, type WorldView } from '../../src/sim/world';
import { solutions } from './solutions';

/** How far ahead, in metres, a hero looks for a step or a pit. */
const AHEAD = 0.6;

/**
 * What a hero presses to get to the exit of a plain room, going by what the world looks like now: towards it, jumping
 * where there is a step up or no floor ahead, and still once there.
 */
export function towardsExit({ heroes, room }: WorldView, hero: 0 | 1, rooms: Room[]): Buttons {
  const { exit, boxes } = rooms[room];
  const { pos, grounded } = heroes[hero];
  const way = exit.x - pos.x;
  if (Math.abs(way) < exit.hw / 2) return 0;
  const feet = pos.y - 0.5;
  const ahead = pos.x + Math.sign(way) * AHEAD;
  const tops = boxes.filter((b) => Math.abs(b.x - ahead) < b.hw && b.y - b.hh < pos.y + 0.5).map((b) => b.y + b.hh - feet);
  const isFlat = Math.abs(Math.max(...tops)) < 0.1;
  return (way > 0 ? Btn.Right : Btn.Left) | (grounded && !isFlat ? Btn.Jump : 0);
}

/** Steps after which heroes who press nothing stand still. */
const SETTLED = 60;

/** The buttons, for each step, that take both from the start of room `from`, where they stand, into room `to`. */
export function walkThrough(rooms: Room[], from: number, to: number): [Buttons, Buttons][] {
  const world = new SimWorld(rooms, from);
  for (let i = 0; i < SETTLED; i++) world.step([0, 0]);
  const script: [Buttons, Buttons][] = [];
  while (world.view().room !== to) {
    if (script.length > 6000) throw new Error(`never came from room ${from} to room ${to}`);
    const view = world.view();
    script.push([towardsExit(view, 0, rooms), towardsExit(view, 1, rooms)]);
    world.step(script.at(-1)!);
  }
  world.dispose();
  return script;
}

/** From where both stand in the first room of the chapter to its end. */
export function throughChapter(): [Buttons, Buttons][] {
  const { rooms } = crookedSteeple;
  const stay = Array.from({ length: EXIT_TICKS }, (): [Buttons, Buttons] => [0, 0]);
  return [...walkThrough(rooms, 0, rooms.length - 1), ...solutions.crossGap, ...solutions.bellLift, ...stay];
}
