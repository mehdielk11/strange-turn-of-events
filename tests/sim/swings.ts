import { Btn, type Buttons } from '../../src/sim/buttons';
import type { Room } from '../../src/sim/room';
import { SimWorld, type HeroView } from '../../src/sim/world';

/** People who swing over a gap and know nothing of it: they pump left and right until they stand on the other side. */

const { Left, Right, Brace, Skill } = Btn;

/**
 * How somebody pumps. `asks` is told once a step how fast the swinger moves towards the goal and answers with where to
 * push: 1 towards it, -1 away, 0 not at all.
 */
export type Pump = { name: string; asks: () => (speed: number) => number };

/** Pushes the way the swing goes, and turns round `lag` steps after it does. */
const reacting = (lag: () => number, pause: () => number): (() => (speed: number) => number) => () => {
  let way = 1;
  let turned = 0;
  let wait = lag();
  let idle = 0;
  return (speed) => {
    if (speed * way < -0.05) turned++;
    else turned = 0;
    if (turned > wait) {
      way = -way;
      turned = 0;
      wait = lag();
      idle = pause();
    }
    return idle-- > 0 ? 0 : way;
  };
};

/** The same numbers from 0 to 1 every time. */
function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return (s >>> 8) / 2 ** 24;
  };
}

/** 0.2 s behind the swing, as people are. */
export const steady: Pump = { name: 'steady', asks: reacting(() => 12, () => 0) };
/** From 0.05 to 0.45 s behind it, and every fourth time with a rest of up to half a second. */
export const sloppy = (seed: number): Pump => ({
  name: `sloppy ${seed}`,
  asks: () => {
    const random = seeded(seed);
    return reacting(() => 3 + Math.floor(random() * 24), () => (random() < 0.25 ? Math.floor(random() * 30) : 0))();
  },
});
/** Does not look at all: 1.25 s one way, 1.25 s the other. */
export const beat: Pump = {
  name: 'beat',
  asks: () => {
    let t = 0;
    return () => (Math.floor(t++ / 75) % 2 === 0 ? 1 : -1);
  },
};

/** A gap with a place to brace beside it. */
export type Gap = {
  name: string;
  room: Room;
  /** Where the floor to brace on ends, how high it is, and on which side of it the gap is. */
  edge: number;
  top: number;
  side: 1 | -1;
  /** On which side of the edge the other side of the gap is, and where it begins. */
  way: 1 | -1;
  far: number;
  /** Who can be the one that braces. */
  anchors: (0 | 1)[];
  /** What each holds all the while besides, such as the lantern. */
  holds?: [Buttons, Buttons];
  /** Bodkin breaks the floor that he stands on, `at` metres from the edge, and stays heavy until his feet are at `until`. */
  breaks?: { at: number; until: number };
};

/** Steps that a hero has to stand on the other side. */
const STANDS = 20;

/**
 * One braces `back` metres from the edge, the other goes over it and pumps. In how many steps the swinger stands on the
 * other side, or null if that does not happen within `most`.
 */
export function swingOver(gap: Gap, anchor: 0 | 1, back: number, { asks }: Pump, most: number): number | null {
  const { room, edge, top, side, way, far, holds = [0, 0], breaks } = gap;
  const y = top + 0.5;
  const braced = { x: edge - side * back, y };
  const swinger = { x: breaks === undefined ? edge - side * 0.1 : edge + side * breaks.at, y };
  const world = new SimWorld([{ ...room, chainFrom: undefined, spawns: anchor === 0 ? [braced, swinger] : [swinger, braced] }]);
  const pump = asks();
  const isOver = ({ grounded, pos }: HeroView): boolean => grounded && (pos.x - far) * way > -0.25;
  let stood = 0;
  let hasLeft = false;
  try {
    for (let t = 0; t < most; t++) {
      const me = world.view().heroes[1 - anchor];
      if (isOver(me)) stood++;
      else stood = 0;
      if (stood > STANDS) return t;
      hasLeft ||= !me.grounded && t > 10 && (breaks === undefined || me.pos.y - 0.5 < breaks.until);
      const push = !hasLeft ? (breaks === undefined ? side : 0) : me.grounded ? way : pump(me.vel.x * way) * way;
      const press = (push > 0 ? Right : push < 0 ? Left : 0) | (breaks !== undefined && !hasLeft ? Skill : 0);
      const buttons: [Buttons, Buttons] = [holds[0], holds[1]];
      buttons[anchor] |= Brace;
      buttons[1 - anchor] |= press;
      world.step(buttons);
    }
    return null;
  } finally {
    world.dispose();
  }
}
