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
/** On a corner the physics engine rests a hero up to 4 mm higher than the shapes say; a hero this close touches it. */
export const RESTING_GAP = 0.01;
/** Overlap ignored when looking for a clear way: a hero resting against a box may sink into it a little. */
export const TOUCH = 0.01;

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
/** Most rounds of working out the chain and the walls against each other in one step. */
export const CHAIN_PASSES = 8;
/** A chain this close to its full length counts as taut. */
export const TAUT_SLACK = 0.02;

/** Speeding up and braking on the ground while the chain is taut: weak enough for a hanging partner to drag you. */
export const TAUT_GROUND_ACCEL = 8;
/** Sideways push while hanging on a taut chain. */
export const SWING_ACCEL = 8;
/** Pumping adds no speed beyond this, so that a swing cannot build up for ever. */
export const SWING_MAX_SPEED = 9;

// Bodkin's Skill.
export const HEAVY_INV_MASS = 0.25;
export const HEAVY_RUN_SPEED = 1.5;

export const TUG_SPEED = 4;
export const TUG_WAIT_TICKS = 60;
/** Steps for which a tugged hero slides before their feet brake: about 1 m in all on the flat. */
export const TUG_SLIDE_TICKS = 12;
export const CLIMB_SPEED = 2;
/** Most bend, in radians, with which the chain can be climbed: over a ledge's edge yes, over a beam no. */
export const CLIMB_MAX_TURN = 1.75;
/** A climber this close to a ledge's edge is lifted onto the ledge. */
export const LEDGE_REACH = 0.6;
/** A partner whose feet are this close to the height of a ledge's top stands on that ledge. */
export const LEDGE_STAND = 0.1;
export const LEDGE_LIFT_SPEED = 4;
/** How far in from the edge a lifted hero is put down. */
export const LEDGE_INSET = 0.25;
/** Room left between a lifted hero and the ledge. */
export const LEDGE_CLEARANCE = 0.02;

/** Steps both heroes must stand before their places are remembered. */
export const SAFE_TICKS = 15;
export const RESET_TICKS = 30;
/** Steps for which both must stand in the exit to go on to the next room. */
export const EXIT_TICKS = 30;
