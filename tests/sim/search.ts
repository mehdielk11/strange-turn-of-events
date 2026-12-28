import { Btn, type Buttons } from '../../src/sim/buttons';
import type { Vec } from '../../src/sim/math';
import type { Room } from '../../src/sim/room';
import { SimWorld, type WorldView } from '../../src/sim/world';

/** What both press, step by step, from the start of a room. */
export type Script = [Buttons, Buttons][];

export type Search = {
  /** The same seed always gives the same search. */
  seed: number;
  /** How many steps to play in all. A search plays some 5,000 to 30,000 a second, fewer the busier the computer is. */
  steps: number;
  /**
   * Where to begin: what `script` leads to. So a long room can be searched part by part. It is in the script that is
   * returned. `ends` says where it leads, and the search throws if it does not: otherwise a script that no longer fits the
   * room would go unnoticed, and the search find nothing from wherever it ends.
   */
  after?: { script: Script; ends: (view: WorldView, room: Room) => boolean };
  /** The longest script to look for, without that, in steps: 60 are a second of play. */
  longest?: number;
  /** Buttons that nobody presses, such as `Btn.Skill`; or those that each hero does not. */
  never?: Buttons | [wren: Buttons, bodkin: Buttons];
  /** A hero who presses nothing at all. */
  idle?: 0 | 1;
  /** The one who has to get to the exit, and whose way there counts. By default whoever is nearer. */
  who?: 0 | 1;
  /**
   * When it is over. By default as soon as one hero, or `who`, stands in the exit, even if the other never could: a room that needs a
   * skill should not let anybody through without it.
   */
  reached?: (view: WorldView, room: Room) => boolean;
};

const { Left, Right, Jump, Brace, Tug, Skill, Grab } = Btn;

/** Parts of a script: what both hold, and for how many steps. */
type Part = { buttons: [Buttons, Buttons]; steps: number };
/** A state that is worth going on from, and how to get there. */
type Place = { save: Uint8Array; parts: Part[]; steps: number; visits: number; far: number };

/** What a hero can hold together, each as often as it is worth trying. */
const WAYS = [Right, Right, Right, Left, Left, Left, 0, 0];
const ACTS = [
  ...[0, 0, 0, Jump, Jump, Brace, Brace, Tug, Tug, Grab, Grab, Skill, Skill],
  ...[Jump | Tug, Skill | Jump, Brace | Skill, Grab | Jump, Grab | Tug],
];
/** The same for a hero who has hold of a wall: letting go is easy, and hopping off to hold on higher up is not. */
const ACTS_ON_WALL = [Grab, Grab, Grab, Grab | Jump, Grab | Jump, Grab | Jump, Jump, 0, Tug, Skill];
/** Changes of buttons between two returns to an earlier state. */
const PARTS = 5;
const LONGEST_PART = 62;
/** Speeds up or down that differ by less than this many m/s count as the same. */
const RISE = 4;
/** Places looked at when choosing where to go on from. */
const CHOICES = 12;
/** Half of the time these many are looked at only: the ones nearest to the exit. */
const NEAREST = 200;

export const stands = (at: Vec, { exit }: Room): boolean => Math.abs(at.x - exit.x) <= exit.hw && Math.abs(at.y - exit.y) <= exit.hh;
export const one = ({ heroes }: WorldView, room: Room): boolean => heroes.some((h) => h.grounded && stands(h.pos, room));
export const both = ({ heroes }: WorldView, room: Room): boolean => heroes.every((h) => h.grounded && stands(h.pos, room));

/**
 * Looks for a way to the exit by pressing buttons at random for both heroes, and returns the script that got there, or
 * null. It keeps one state of every new situation that it gets into and goes on from those, mostly from the ones that it
 * has tried least and that are nearest to the exit. That finds in a minute what random play alone would not in a year.
 *
 * That it finds nothing proves little by itself. Tests that there is no way use `expectNoWay`.
 */
export function search(room: Room, { seed, steps: budget, after, longest = 1800, never = 0, idle, who, reached = one }: Search): Script | null {
  const random = randomNumbers(seed);
  const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)];
  const banned = (typeof never === 'number' ? [never, never] : [...never]) as [Buttons, Buttons];
  if (idle !== undefined) banned[idle] = ~0;
  const may = (list: Buttons[], hero: 0 | 1): Buttons[] => list.filter((b) => (b & banned[hero]) === 0);
  const ways = ([0, 1] as const).map((hero) => may(WAYS, hero));
  const acts = ([0, 1] as const).map((hero) => may(ACTS, hero));
  const actsOnWall = ([0, 1] as const).map((hero) => may(ACTS_ON_WALL, hero));

  // One room and no other: it stays in it, however long somebody stands in the exit.
  const world = new SimWorld([room]);
  const press = (hero: 0 | 1): Buttons => {
    const list = world.view().heroes[hero].grabbing ? actsOnWall : acts;
    return pick(ways[hero]) | pick(list[hero]);
  };
  const known = new Set<string>();
  const places: Place[] = [];
  const nearest: Place[] = [];
  const remember = (parts: Part[], steps: number): void => {
    const view = world.view();
    const situation = situationOf(view);
    if (known.has(situation)) return;
    known.add(situation);
    const far = Math.min(...view.heroes.filter((_, i) => who === undefined || i === who).map(({ pos }) => Math.hypot(pos.x - room.exit.x, pos.y - room.exit.y)));
    const place = { save: world.save(), parts, steps, visits: 0, far };
    places.push(place);
    if (nearest.length < NEAREST || far < nearest.at(-1)!.far) {
      const i = nearest.findIndex((p) => far < p.far);
      nearest.splice(i < 0 ? nearest.length : i, 0, place);
      nearest.length = Math.min(nearest.length, NEAREST);
    }
  };

  try {
    for (const buttons of after?.script ?? []) world.step(buttons);
    if (after && !after.ends(world.view(), room)) throw new Error('The script to begin with does not lead to where it should.');
    remember([], 0);
    for (let played = 0; played < budget; ) {
      let from = places[0];
      let best = -1;
      const among = random() < 0.5 ? nearest : places;
      for (let i = 0; i < CHOICES; i++) {
        const place = pick(among);
        const score = (0.5 + random()) / ((2 + place.far) * Math.sqrt(1 + place.visits));
        if (score > best) [from, best] = [place, score];
      }
      from.visits++;
      world.restore(from.save);
      let { parts, steps } = from;
      for (let i = 0; i < PARTS && steps < longest; i++) {
        const buttons: [Buttons, Buttons] = [press(0), press(1)];
        // Often one of the two goes on with what they were doing.
        const before = parts.at(-1);
        if (before && random() < 0.6) {
          const hero = pick([0, 1] as const);
          buttons[hero] = before.buttons[hero];
        }
        const part: Part = { buttons, steps: Math.min(longest - steps, 2 + Math.floor(random() * random() * (LONGEST_PART - 2))) };
        parts = [...parts, part];
        for (let step = 1; step <= part.steps; step++) {
          world.step(buttons);
          played++;
          if (reached(world.view(), room)) return [...(after?.script ?? []), ...scriptOf([...parts.slice(0, -1), { buttons, steps: step }])];
        }
        steps += part.steps;
        remember(parts, steps);
      }
    }
    return null;
  } finally {
    world.dispose();
  }
}

/**
 * Searches for a way that must not be there, once for each seed, and throws if there is one. It also throws if any of these
 * searches, with the same effort, misses a way that is there once `control` is changed: another room, or skills that may be
 * used. That way should be about as hard to find as the one that is feared.
 */
export function expectNoWay(
  room: Room,
  { seeds, ...options }: Omit<Search, 'seed'> & { seeds: number[] },
  control: { room?: Room } & Partial<Omit<Search, 'seed' | 'steps'>>,
): void {
  if (seeds.length === 0) throw new Error('There are no seeds to search with.');
  const { room: open = room, ...changes } = control;
  for (const seed of seeds) {
    if (search(open, { ...options, ...changes, seed }) === null) {
      throw new Error(`The search proves nothing about ${room.name}: with seed ${seed} it misses the way of the control too.`);
    }
    const way = search(room, { ...options, seed });
    if (way) throw new Error(`There is a way into the exit of ${room.name} (seed ${seed}, ${way.length} steps): ${inShort(way)}`);
  }
}

/** Such as `16x2,0 4x2,4`: for how many steps, and what Wren and Bodkin press. */
function inShort(script: Script): string {
  const runs: { steps: number; pressed: string }[] = [];
  for (const [wren, bodkin] of script) {
    const pressed = `${wren},${bodkin}`;
    if (runs.at(-1)?.pressed === pressed) runs.at(-1)!.steps++;
    else runs.push({ steps: 1, pressed });
  }
  return runs.map(({ steps, pressed }) => `${steps}x${pressed}`).join(' ');
}

const scriptOf = (parts: Part[]): Script => parts.flatMap(({ buttons, steps }) => Array.from({ length: steps }, () => buttons));

/** What tells one situation from another: roughly where both are and what they do, how the chain runs, and the props. */
function situationOf({ heroes, taut, bends, ghosts, cracked, bell }: WorldView): string {
  const at = heroes.map(({ pos, vel, grounded, bracing, heavy, grabbing, grip }) => {
    const does = `${grounded ? 'g' : ''}${bracing ? 'b' : ''}${heavy ? 'w' : ''}${grabbing ? 'h' : ''}`;
    const rises = Math.floor((vel.y + RISE / 2) / RISE);
    // From a wall every bit of height counts.
    const height = Math.floor(pos.y * (grabbing ? 10 : 2));
    return `${Math.floor(pos.x * 2)},${height}${does},${rises},${Math.ceil(grip * 3)}`;
  });
  return `${at.join('|')}${taut ? 't' : ''}#${bends.length}#${ghosts.map(Number).join('')}#${cracked.map(Math.floor).join('')}#${bell?.rung ?? ''}`;
}

/** Numbers from 0 to 1. */
function randomNumbers(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}
