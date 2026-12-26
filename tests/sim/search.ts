import { Btn, type Buttons } from '../../src/sim/buttons';
import type { Vec } from '../../src/sim/math';
import type { Room } from '../../src/sim/room';
import { SimWorld, type WorldView } from '../../src/sim/world';

/** What both press, step by step, from the start of a room. */
export type Script = [Buttons, Buttons][];

export type Search = {
  /** The same seed always gives the same search. */
  seed: number;
  /** How many steps to play in all. A search plays some 15,000 to 30,000 a second. */
  steps: number;
  /** Where to begin: what this leads to. So a long room can be searched part by part. It is in the script that is returned. */
  after?: Script;
  /** The longest script to look for, without that, in steps: 60 are a second of play. */
  longest?: number;
  /** Buttons that nobody presses, such as `Btn.Skill`; or those that each hero does not. */
  never?: Buttons | [wren: Buttons, bodkin: Buttons];
  /** A hero who presses nothing at all. */
  idle?: 0 | 1;
  /**
   * When it is over. By default as soon as one hero stands in the exit, even if the other never could: a room that needs a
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
const ACTS = [0, 0, 0, Jump, Jump, Brace, Brace, Tug, Tug, Jump | Tug, Grab, Grab, Skill, Skill, Skill | Jump];
/** Changes of buttons between two returns to an earlier state. */
const PARTS = 5;
const LONGEST_PART = 62;
/** Places looked at when choosing where to go on from. */
const CHOICES = 12;

export const stands = (at: Vec, { exit }: Room): boolean => Math.abs(at.x - exit.x) <= exit.hw && Math.abs(at.y - exit.y) <= exit.hh;
export const one = ({ heroes }: WorldView, room: Room): boolean => heroes.some((h) => h.grounded && stands(h.pos, room));
export const both = ({ heroes }: WorldView, room: Room): boolean => heroes.every((h) => h.grounded && stands(h.pos, room));

/**
 * Looks for a way to the exit by pressing buttons at random for both heroes, and returns the script that got there, or
 * null. It keeps one state of every new situation that it gets into and goes on from those, mostly from the ones that it
 * has tried least and that are nearest to the exit. That finds in a minute what random play alone would not in a year.
 *
 * That it finds nothing proves little by itself: a test that relies on it should also let it find a way that is there.
 */
export function search(room: Room, { seed, steps: budget, after = [], longest = 1800, never = 0, idle, reached = one }: Search): Script | null {
  const random = randomNumbers(seed);
  const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)];
  const banned = (typeof never === 'number' ? [never, never] : [...never]) as [Buttons, Buttons];
  if (idle !== undefined) banned[idle] = ~0;
  const may = (list: Buttons[], hero: 0 | 1): Buttons[] => list.filter((b) => (b & banned[hero]) === 0);
  const ways = ([0, 1] as const).map((hero) => may(WAYS, hero));
  const acts = ([0, 1] as const).map((hero) => may(ACTS, hero));
  const press = (hero: 0 | 1): Buttons => pick(ways[hero]) | pick(acts[hero]);

  // One room and no other: it stays in it, however long somebody stands in the exit.
  const world = new SimWorld([room]);
  for (const buttons of after) world.step(buttons);
  const known = new Set<string>();
  const places: Place[] = [];
  const remember = (parts: Part[], steps: number): void => {
    const view = world.view();
    const situation = situationOf(view);
    if (known.has(situation)) return;
    known.add(situation);
    const far = Math.min(...view.heroes.map(({ pos }) => Math.hypot(pos.x - room.exit.x, pos.y - room.exit.y)));
    places.push({ save: world.save(), parts, steps, visits: 0, far });
  };

  try {
    remember([], 0);
    for (let played = 0; played < budget; ) {
      let from = places[0];
      let best = -1;
      for (let i = 0; i < CHOICES; i++) {
        const place = pick(places);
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
        if (before && random() < 0.4) {
          const hero = pick([0, 1] as const);
          buttons[hero] = before.buttons[hero];
        }
        const part: Part = { buttons, steps: Math.min(longest - steps, 2 + Math.floor(random() * random() * (LONGEST_PART - 2))) };
        parts = [...parts, part];
        for (let step = 1; step <= part.steps; step++) {
          world.step(buttons);
          played++;
          if (reached(world.view(), room)) return [...after, ...scriptOf([...parts.slice(0, -1), { buttons, steps: step }])];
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

const scriptOf = (parts: Part[]): Script => parts.flatMap(({ buttons, steps }) => Array.from({ length: steps }, () => buttons));

/** What tells one situation from another: roughly where both are and what they do, how the chain runs, and the props. */
function situationOf({ heroes, bends, ghosts, cracked, bell }: WorldView): string {
  const at = heroes.map(({ pos, grounded, bracing, grabbing }) => {
    const does = `${grounded ? 'g' : ''}${bracing ? 'b' : ''}${grabbing ? 'h' : ''}`;
    return `${Math.floor(pos.x * 2)},${Math.floor(pos.y * 2)}${does}`;
  });
  return `${at.join('|')}#${bends.length}#${ghosts.map(Number).join('')}#${cracked.map(Math.floor).join('')}#${bell?.rung ?? ''}`;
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
