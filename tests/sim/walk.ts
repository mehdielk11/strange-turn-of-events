import { Btn, type Buttons } from '../../src/sim/buttons';
import { crookedSteeple } from '../../src/sim/levels';
import { solidBoxes, solidIn } from '../../src/sim/props';
import type { Room } from '../../src/sim/room';
import { SimWorld, type WorldView } from '../../src/sim/world';
import { solved, type Solution } from './rooms/solutions';
import { follow, record } from './steps';

/** How far ahead, in metres, a hero looks for a step or a pit. */
const AHEAD = 0.6;

/** The highest step that a hero can jump onto, with some to spare. */
const JUMPS = 1.4;

/**
 * What a hero presses to get to the exit of one of the first rooms, going by what the world looks like now: towards it,
 * jumping where there is a step up or no floor ahead, and still once there. Wren holds up her lantern near ghost
 * platforms, both hold on to a ledge that is too high to jump on and hop up, and Bodkin breaks a floor if the exit is
 * below.
 */
export function towardsExit(view: WorldView, hero: 0 | 1, rooms: Room[]): Buttons {
  const room = rooms[view.room];
  const { exit } = room;
  const { pos, vel, grounded, grabbing } = view.heroes[hero];
  const feet = pos.y - 0.5;
  const boxes = solidBoxes(room, solidIn(room, view));
  if (hero === 1 && exit.y < pos.y - 1.5 && room.cracked.some((b) => boxes.includes(b) && Math.abs(b.x - pos.x) < b.hw)) return Btn.Skill;
  const skill = hero === 0 && room.ghosts.some((b) => Math.abs(b.x - pos.x) < 5) ? Btn.Skill : 0;

  const way = exit.x - pos.x;
  if (Math.abs(way) < exit.hw / 2) return skill;
  const ahead = pos.x + Math.sign(way) * AHEAD;
  const tops = boxes.filter((b) => Math.abs(b.x - ahead) < b.hw && b.y - b.hh < pos.y + 0.5).map((b) => b.y + b.hh - feet);
  const rise = Math.max(...tops);
  const direction = way > 0 ? Btn.Right : Btn.Left;
  if (grabbing) return skill | direction | Btn.Jump;
  if (!grounded && rise > 0.1 && rise < 1 && vel.y < 1) return skill | direction | Btn.Grab;
  const jumps = grounded && Math.abs(rise) >= 0.1 && (rise < JUMPS || Math.abs(vel.x) > 3);
  return skill | direction | (jumps ? Btn.Jump : 0);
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

/** The buttons that take both from the start of this room of the chapter into the next, or to the end. */
export function throughRoom(room: number): [Buttons, Buttons][] {
  const { rooms } = crookedSteeple;
  const solutionOf = (n: number): Solution => Object.values(solved).find((s: Solution) => s.room === rooms[n])!;
  const { legs } = solutionOf(room);
  if (!rooms[room - 1]?.topples) return record(rooms[room], legs()).script;
  // They come into it as they left the one before.
  const world = new SimWorld(rooms.slice(room - 1, room + 1));
  for (const buttons of throughRoom(room - 1)) world.step(buttons);
  const { script } = follow(world, legs());
  world.dispose();
  return script;
}

/** From where both stand in the first room of the chapter to its end. */
export const throughChapter = (): [Buttons, Buttons][] => crookedSteeple.rooms.flatMap((_, room) => throughRoom(room));
