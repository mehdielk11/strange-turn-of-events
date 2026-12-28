import { box, type Box, type Room } from '../room';

/**
 * How the tall climbs are built. Each goes up in legs: stairs on one side of the tower to a slab in the middle, and from its far
 * edge across to the other side, where no jump goes. Only who lets go of a partner in full swing gets that far.
 */

/** Left or right. All that is measured across a leg counts from the middle of the tower towards this side. */
export type Side = -1 | 1;
/** Wood is a cracked floor, which Bodkin can break; a ghost is there only in Wren's light. */
export type Stuff = 'stone' | 'wood' | 'ghost';
/** The height of its top, and what it is made of if not stone. */
export type Step = number | readonly [y: number, stuff: Stuff];

export type Leg = {
  side: Side;
  /** The top of what it begins on: the floor, or the ledge that the last fling leads to. */
  from: number;
  /** How far from the last holder's edge that ledge is. */
  gap?: number;
  /** What that ledge is made of. Of a ghost the part at the wall is stone. */
  landing?: Stuff;
  /** An odd number of ledges, by turns further in and at the wall. */
  stairs: readonly Step[];
  /** The slab in the middle. */
  slab: Step;
  /**
   * What is in the way to the slab. `trapdoor`: the stairs end under a roof, 2.4 m above it, and only Bodkin opens the floor there.
   * `hoist`: the same, 2.2 m above it, and below is a wall for a chain to hang over: he sinks, and she goes up.
   */
  gate?: 'trapdoor' | 'hoist';
  /** Small ledges in the air between the slab and the next leg, each a fling away from the one before. */
  perches?: readonly Step[];
};

/** A tall room with what it was made from. `half` is from the middle of the tower to a wall. */
export type Climb = { room: Room; legs: readonly Leg[]; half: number };

/** From one side to the other, whichever comes first, and the top. */
export type Place = { x0: number; x1: number; y: number };

/** Thin, so that heads have room below. */
const THICK = 0.25;
const FLOOR_THICK = 0.4;
/** How far across a holder's edge is from the wall: with half a tower of 8 m, just beyond the middle. */
const EDGE = 8.5;
/** From one holder's edge to the next ledge, unless a leg says otherwise. */
export const GAP = 4.5;
const PERCH = 1.6;
/** So much of a landing of ghosts, at the wall, is stone. */
export const STONE = 2.5;
/** The floor over the trapdoor's chamber and over the hoist's wall, above the slab. */
const DROP = { trapdoor: 2.4, hoist: 2.2 } as const;
/** Height below the roof there. */
const ROOF = 1.6;

export const heightOf = (step: Step): number => (typeof step === 'number' ? step : step[0]);
export const stuffOf = (step: Step): Stuff => (typeof step === 'number' ? 'stone' : step[1]);

/** Where one stands in a leg: `edge` is where the last holder stood, across this leg. */
export function placesOf({ half, legs }: Pick<Climb, 'half' | 'legs'>, n: number) {
  const { side, from, gap = GAP, gate, stairs, slab, perches = [] } = legs[n];
  const place = (x0: number, x1: number, y: number): Place => ({ x0: Math.min(side * x0, side * x1), x1: Math.max(side * x0, side * x1), y });
  const before = legs[n - 1];
  // Seen from this side, everything that the last leg measured is on the other.
  const lastEdge = before ? -edgeOf(half, before) + ((before.perches?.length ?? 0) * (GAP + PERCH)) : 0;
  const inner = gate === 'hoist' ? [half - 4.1, half - 2.8] : [half - (gate ? 4.5 : 4.6), half - 3.1];
  const edge = edgeOf(half, legs[n]);
  const across = (k: number): number => edge - GAP - k * (GAP + PERCH);
  return {
    landing: before ? place(lastEdge + gap, half, from) : place(-half, half, from),
    stairs: stairs.map((step, i) => (i % 2 === 0 ? place(inner[0], inner[1], heightOf(step)) : place(half - 1.8, half, heightOf(step)))),
    slab: gate === 'hoist' ? place(edge, half - 7.5, heightOf(slab)) : place(edge, half - (gate ? 4.5 : 6.4), heightOf(slab)),
    perches: perches.map((step, k) => place(across(k) - PERCH, across(k), heightOf(step))),
  };
}

const edgeOf = (half: number, { gate }: Leg): number => half - EDGE - (gate === 'hoist' ? 2.5 : 0);

/** The wall of a hoist, and the floors on both sides of it, seen from the side of its leg. */
export const hoistOf = (half: number, slab: number) => ({ wall: { x0: half - 6.6, x1: half - 6, y: slab + 0.2 }, cells: { x0: half - 8.5, x1: half - 4.4, y: slab - 2.3 } });

export function tallClimb(plan: { half: number; legs: readonly Leg[] } & Omit<Room, 'tall' | 'boxes' | 'ghosts' | 'cracked' | 'spawns' | 'exit' | 'fallY'>): Climb {
  const { half, legs, ...room } = plan;
  const [stone, wood, ghost]: Box[][] = [[], [], []];
  const of = { stone, wood, ghost };
  const add = ({ x0, x1, y }: Place, stuff: Stuff = 'stone', thick = THICK): void => void of[stuff].push(box(x0, x1, y - thick, y));

  legs.forEach((leg, n) => {
    const { side, stairs, slab, perches = [], landing = 'stone', gate } = leg;
    const at = placesOf(plan, n);
    const block = (x0: number, x1: number, bottom: number, top: number, into = stone): void => void into.push(box(Math.min(side * x0, side * x1), Math.max(side * x0, side * x1), bottom, top));
    if (n > 0) {
      const { x0, x1, y } = at.landing;
      if (landing === 'ghost') {
        const wall = side * (half - STONE);
        add(side > 0 ? { x0, x1: wall, y } : { x0: wall, x1, y }, 'ghost');
        add(side > 0 ? { x0: wall, x1, y } : { x0, x1: wall, y });
      } else add(at.landing, landing);
    }
    at.stairs.forEach((place, i) => {
      // The last one before a gate is part of the floor there.
      if (!gate || i < stairs.length - 1) add(place, stuffOf(stairs[i]));
    });
    add(at.slab, stuffOf(slab));
    at.perches.forEach((place, k) => add(place, stuffOf(perches[k])));

    const s = heightOf(slab);
    if (gate === 'trapdoor') {
      const top = s + DROP.trapdoor;
      block(half - 4.8, half - 4.5, s, top - THICK); // the wall of the chamber
      block(half - 4.8, half - 3.1, top - THICK, top); // the end of the stairs
      block(half - 6.8, half - 4.8, top - FLOOR_THICK, top, wood);
      block(half - 7.1, half - 6.8, top - FLOOR_THICK, top + ROOF); // so that nobody steps off there
      block(half - 7.1, half - 3.1, top + ROOF, top + ROOF + THICK);
    } else if (gate === 'hoist') {
      const top = s + DROP.hoist;
      const { wall, cells } = hoistOf(half, s);
      const ledge = wall.y - 4.55;
      block(wall.x0, wall.x1, ledge - THICK, wall.y);
      // To stand on, so far down that he does when she is up at the edge.
      for (const x of [wall.x0 - 0.7, wall.x1]) block(x, x + 0.7, ledge - THICK, ledge);
      block(cells.x0, wall.x0, cells.y - FLOOR_THICK, cells.y, wood);
      block(wall.x1, cells.x1, cells.y - FLOOR_THICK, cells.y, wood);
      block(half - 4.4, half - 4.1, ledge - THICK, top - THICK); // between them and the stairs
      block(half - 4.4, half - 2.8, top - THICK, top); // the end of the stairs
      block(half - 7.4, half - 4.4, top - FLOOR_THICK, top, wood);
      block(half - 7.7, half - 7.4, top - FLOOR_THICK, top + ROOF);
      block(half - 7.7, half - 2.8, top + ROOF, top + ROOF + THICK);
    }
  });

  const last = legs[legs.length - 1];
  const top = heightOf(last.slab) + 1;
  // A jump away from the last slab.
  const out = [edgeOf(half, last) - 1.8, edgeOf(half, last) - 7.5].map((x) => last.side * x).sort((a, b) => a - b);
  const start = -legs[0].side * (half - 3);
  return {
    half,
    legs,
    room: {
      ...room,
      tall: true,
      boxes: [
        box(-half - 1, -half, -10, top + 7),
        box(half, half + 1, -10, top + 7),
        box(-half, half, -10, 0),
        ...stone,
        box(out[0], out[1], top - THICK, top),
      ],
      cracked: wood,
      ghosts: ghost,
      spawns: [
        { x: start, y: 0.5 },
        { x: start + legs[0].side, y: 0.5 },
      ],
      exit: box(out[0] + 0.8, out[1] - 0.8, top, top + 1.5),
      // Nobody gets there: the floor is below everything.
      fallY: -8,
    },
  };
}
