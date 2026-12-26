// Every adjustable number of the simulation. Metres, seconds, y points up.
export const DT = 1 / 60;
export const GRAVITY = 25;

export const RUN_SPEED = 5;
export const GROUND_ACCEL = 50;
export const AIR_ACCEL = 15;
export const JUMP_SPEED = 8.7;
/** Steps after leaving the ground during which a jump still works. */
export const COYOTE_TICKS = 6;
/** Steps before landing during which a jump press is remembered. */
export const JUMP_BUFFER_TICKS = 6;

// A hero is a capsule 1 m tall and 0.5 m wide.
export const HERO_HALF_HEIGHT = 0.25;
export const HERO_RADIUS = 0.25;

export const GROUND_RAY_LENGTH = 0.55;
/** Sideways offset of the outer ground rays; just inside the hero, so a wall it touches is not ground. */
export const GROUND_RAY_SIDE = 0.23;
export const GROUNDED_MAX_VY = 0.1;

export const CHAIN_LENGTH = 5;
/** Friction of the chain on what it bends round: 4:1 weights must still slide over a beam, so stay well under 0.44. */
export const CHAIN_FRICTION = 0.2;
/** Share of the extra length removed each step. */
export const CHAIN_CORRECTION = 0.2;
export const HOIST_MAX_SPEED = 2.5;
/** A total bend of this many radians or less counts as a straight chain. */
export const CHAIN_STRAIGHT_TURN = 0.001;
/** How far outside a box's corner the chain bends. */
export const CHAIN_CLEARANCE = 0.02;
export const MAX_BENDS = 16;
