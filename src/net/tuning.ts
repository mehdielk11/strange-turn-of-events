// Every adjustable number of the connection. One tick is one step of the simulation.

/** Ticks between pressing a button and it taking effect. */
export const INPUT_DELAY = 2;
/** How many ticks may run on guessed partner buttons; so also the longest replay after a wrong guess. */
export const MAX_GUESSED = 10;
export const MAX_TICKS_PER_FRAME = 3;
/** Nothing heard for this long means the partner is away. */
export const SILENCE_MS = 1000;
/** Most buttons in one message. */
export const MAX_BUTTONS = 20;

/** Ticks between two comparisons of the worlds. */
export const PRINT_EVERY = 30;
/** Ticks for which saves and buttons are kept: a repair at 150 ms one way with jitter and loss goes back about 35. */
export const HISTORY = 90;

/** A copy further ahead of the other than this many ticks waits for it, */
export const MAX_AHEAD = 1;
/** by skipping one tick, then none for this many: news of the last skip needs a round trip to come back. */
export const SKIP_EVERY = 20;
/** Weight of the newest measurement in the averages of lead and ping. */
export const SMOOTHING = 0.1;

/** Messages in a row that do not fit the run being played before the partner is taken to have left it. */
export const MAX_STRAYS = 30;
