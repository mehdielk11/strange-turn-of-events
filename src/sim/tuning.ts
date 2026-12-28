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
/** Steps after a jump for which it can still be told when it was. */
export const JUMP_SEEN_TICKS = 30;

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
/** The same in a tall room, where a swing goes further than any jump. */
export const TALL_SWING_ACCEL = 13;
export const TALL_SWING_MAX_SPEED = 14.5;
/** What is left of a swing after each step of climbing the chain in a tall room: after a fling it would go on for ever. */
export const CLIMB_CALMS = 0.94;
/** An anchor who lets go is flung along with a partner who is at least this fast, and on the way up, */
export const FLING_LEAST = 6;
/** and both are then this much faster. */
export const FLING_BOOST = 1.12;
/** At least this share of the speed goes up, or the fastest swings would only skim off flat. The other is what is left for sideways. */
export const FLING_UP = 0.6;
export const FLING_ALONG = 0.8;

// Bodkin's Skill.
export const HEAVY_INV_MASS = 0.25;
export const HEAVY_RUN_SPEED = 1.5;

export const TUG_SPEED = 4;
export const TUG_WAIT_TICKS = 60;
/** Steps for which a tugged hero slides before their feet brake: about 1 m in all on the flat. */
export const TUG_SLIDE_TICKS = 12;
/** Up the chain, on average: hand over hand, so in pulls, with a moment of rest at the end of each while the other hand reaches up. */
export const CLIMB_SPEED = 1.6;
/** Steps that one pull takes: with the speed above, 0.48 m of chain. */
export const PULL_TICKS = 18;
/** Most bend, in radians, with which the chain can be climbed: over a ledge's edge yes, over a beam no. */
export const CLIMB_MAX_TURN = 1.75;
/** A climber this close to a ledge's edge is lifted onto the ledge. */
export const LEDGE_REACH = 0.6;
/** A partner whose feet are this close to the height of a ledge's top stands on that ledge. */
export const LEDGE_STAND = 0.1;
/** From this far below a ledge's top a hero has both hands on its edge, and pulls up. */
export const LEDGE_HANG = 0.62;
/** Pulling up over an edge is slowest where arms that pulled begin to push: that speed, how far the middle is above the edge then, */
export const LEDGE_PULL_SPEED = 1.5;
export const LEDGE_PRESS = 0.1;
/** and how much faster it goes for each square metre from there. */
export const LEDGE_EASE = 2;
/** Then onto the ledge, a knee first. */
export const LEDGE_STEP_SPEED = 2.2;
/** How far in from the edge a lifted hero is put down. */
export const LEDGE_INSET = 0.25;
/** Room left between a lifted hero and the ledge. */
export const LEDGE_CLEARANCE = 0.02;

// Grab.
/** Steps for which a hero can hold on. */
export const GRIP_TICKS = 180;
/** How far from a hero's side a wall can be to be caught. */
export const GRAB_REACH = 0.3;
/** The hands hold on to what is between this far below a hero's middle and that far above it. */
export const GRAB_BELOW = 0.1;
export const GRAB_ABOVE = 0.55;
/** Speed at which the hands draw a hero to the wall that they caught. */
export const GRAB_PULL_SPEED = 5;
/** How hard hands that catch a wall in a fall brake, in m/s²: from 5 m/s they slide 0.2 m before they hold. */
export const CATCH_BRAKE = 60;
/** Speed of a slide once the grip is gone. */
export const SLIP_SPEED = 1.2;
/** Hopping off: upwards, which is good for 0.6 m, and away from the wall. */
export const HOP_SPEED = 5.5;
export const HOP_AWAY_SPEED = 3.5;
/** Up from an edge that the hands reach while the chain holds the hero there: enough to get onto it, also with the partner's weight. */
export const EDGE_HOP_SPEED = 6.75;
/** On top of a thin wall the feet then stop where there is no floor this far ahead of the middle, */
export const EDGE_STOP = 0.2;
/** and for this many steps, as long as the same key is held. */
export const EDGE_STOP_TICKS = 60;
/** With floor this far ahead it is no thin wall. */
export const EDGE_WIDE = 1;
/** Steps of grip that a hop costs. */
export const HOP_GRIP_TICKS = 30;
/** Steps after a jump off a wall in which the hands do not catch. */
export const GRAB_WAIT_TICKS = 12;
/** The hands catch higher than they last held only while a taut chain leads up at least this steeply: 1 is straight up. */
export const GRAB_HELP_UP = 0.5;

// Glow.
/** Ghost platforms are solid when any part of them is this near to the middle of a glowing Wren. */
export const GLOW_RADIUS = 4;
/** Room there must be between the chain and a platform's corners before that turns solid. */
export const GHOST_MARGIN = 0.01;

// Cracked floors.
/** Steps for which one holds a standing Heavy. */
export const CRACK_TICKS = 30;
/** In a tall room, where nobody is put back, a broken one is whole again after this many steps, once nothing is in its way. */
export const MEND_TICKS = 480;
/** Falling on it at this speed, Heavy goes straight through: from 0.72 m up. A step down of 0.5 m gives 5 m/s. */
export const CRACK_FALL_SPEED = 6;

// The bell. Its clapper swings like a pendulum, about as fast as two heroes who hang 2.3 m below it.
/** Steps from one side to the other. The next three belong to it: cosine and sine of half a turn divided by it, */
export const BELL_HALF_SWING_TICKS = 57;
export const BELL_COS = 0.9984815164333162;
export const BELL_SIN = 0.05508776035586544;
/** and what is left of a swing after one step, so that 85% is left on the other side. */
export const BELL_KEEP = 0.9971528515474227;
/** The clapper strikes the bell at this angle, in radians. */
export const BELL_STRIKE = 0.3;
/**
 * How far both together would push the clapper out and hold it there. Each swing in rhythm adds twice as much, which could
 * build up to 2.4 times the strike. So even a pair that pushes 20 steps late, or late by turns, still gets there.
 */
export const BELL_LEAN = 0.054;
/** A push on it counts for this many steps after it was pressed: who only holds a key does not swing along. */
export const BELL_PUSH_TICKS = 70;
/** Steps without a stroke after which one is taken back: two full swings. */
export const BELL_FORGET_TICKS = 240;

// The Topple.
/** Steps for which the tower shakes once its bell has rung in full, before it falls on its side: two seconds. */
export const SHAKE_TICKS = 120;
/** `WorldView.turned` counts up to this many steps, and begins there: so long ago that it does not matter any more. */
export const LONG_AGO = 1e6;
/** A turned hero who would be in a box is put down in the nearest place that is free: steps of this many metres outwards, */
export const FREE_STEP = 0.05;
/** and no further than this. */
export const FREE_REACH = 1.5;

// Wind, in a tall room.
/** A gust takes this many steps to rise, and to die down. */
export const GUST_RISE = 40;
/** It makes nobody faster than this in the air, */
export const WIND_MOST = 16;
/** and drives who stands, and does not hold on, along at this share of its strength: 14 m/s² is good for 1.7 m/s. */
export const WIND_DRIFT = 0.12;
/** The same for who is in the air: 14 m/s² carries a jump along at 4.2 m/s more. */
export const WIND_CARRY = 0.3;
/** What of it Heavy feels. */
export const WIND_ON_HEAVY = 0.25;

// Lanterns, in a tall room: places that the two mark themselves, to come back to.
/** Steps for which Wren glows and Bodkin is heavy, side by side, until one is there. */
export const LIGHT_TICKS = 90;
/** How near to each other they must stand. */
export const LIGHT_NEAR = 2.5;
/** This near to a hidden bell, in metres, a hero has it. */
export const CHIME_REACH = 0.75;

/** Steps both heroes must stand before their places are remembered. */
export const SAFE_TICKS = 15;
export const RESET_TICKS = 30;
/** Steps for which both must stand in the exit to go on to the next room. */
export const EXIT_TICKS = 30;
