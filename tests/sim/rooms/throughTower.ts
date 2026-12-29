import { crookedSteeple, tower } from '../../../src/sim/levels';
import { climbs } from '../../../src/sim/levels/climbs';
import { box, type Room } from '../../../src/sim/room';
import { SimWorld } from '../../../src/sim/world';
import type { Script } from '../search';
import { throughRoom } from '../walk';
import { goAllTheWay } from './climbing';

const known = new Map<number, Script>();

/** What takes both through room `n` of the tower: an old room by its recording, a climb as the pair in the tests goes up it. */
export function throughPart(n: number): Script {
  const { name } = tower.rooms[n];
  const climb = climbs.find(({ room }) => room.name === name);
  const script = known.get(n) ?? (climb ? goAllTheWay(climb).script : throughRoom(crookedSteeple.rooms.findIndex((r) => r.name === name)));
  known.set(n, script);
  return script;
}

/** Steps after which the last room's way up begins, for who does not come into it from another room: the wind blows by the clock. */
export const WAITED = 1800;
export const throughStorm = (): Script => goAllTheWay(climbs[climbs.length - 1], WAITED).script.slice(WAITED);

/** From the cellar to the peak. */
export const throughTower = (): Script => tower.rooms.flatMap((_, n) => throughPart(n));

/** The tower with a way out of each climb right where it begins: so that all of its rooms are seen in minutes. */
export const quickRooms: Room[] = tower.rooms.map((room) => {
  const { x, y } = room.spawns[0];
  return room.tall ? { ...room, exit: box(x - 3, x + 3, y - 0.5, y + 1.5) } : room;
});

/** What takes both through those. */
export function throughQuickRooms(): Script {
  const world = new SimWorld(quickRooms);
  const script: Script[number][] = [];
  quickRooms.forEach((room, n) => {
    const part = room.tall ? [] : throughPart(n);
    for (let t = 0; world.view().room === n && !world.view().finished; t++) {
      if (t > 6000) throw new Error(`never came out of ${room.name}`);
      // A moment in each, so that its first pictures are seen.
      script.push(part[t] ?? [0, 0]);
      world.step(script.at(-1)!);
    }
  });
  world.dispose();
  return script;
}
