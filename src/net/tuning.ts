// Every adjustable number of the connection. One tick is one step of the simulation.

/** Ticks between pressing a button and it taking effect. */
export const INPUT_DELAY = 2;
/** How many ticks may run on guessed partner buttons; so also the longest replay after a wrong guess. */
export const MAX_GUESSED = 10;
export const MAX_TICKS_PER_FRAME = 3;
/** Nothing heard for this long means the partner is away. */
export const SILENCE_MS = 1000;
/** From both tabs being in view again to the game going on. */
export const COUNTDOWN_MS = 3000;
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

/**
 * Largest piece in which a message is sent. Chrome takes up to 256 KB at once, but a large one holds up the buttons
 * behind it, and 64 KB is all that every browser promises.
 */
export const PART_BYTES = 16 * 1024;
/** Largest world that is sent or taken. The grey room's is about 7 KB. */
export const MAX_STATE_BYTES = 1024 * 1024;

/** Highest number that a room can have: it goes into one byte. */
export const MAX_ROOM = 255;

/** A link says something at least this often, also from a hidden tab, where no game runs. */
export const LINK_BEAT_MS = 1000;
/** Nothing at all heard for this long: another way to the partner is looked for, */
export const RESTART_AFTER_MS = 3000;
/** again and again, this far apart, */
export const RESTART_EVERY_MS = 4000;
/** and after this long the link counts as lost. */
export const LOST_AFTER_MS = 5000;
/** The same when the server says that the partner is gone too, as when a tab was closed. Longer than two beats of a hidden tab. */
export const GONE_AFTER_MS = 2500;
/** An introduction not answered by now got lost, and is sent again. */
export const RESEND_AFTER_MS = 2000;
/** Least time between two hellos of one run: on the reliable channel they would pile up behind one that got lost. */
export const HELLO_EVERY_MS = 100;
/**
 * Most bytes waiting to be sent. Buttons beyond that are left out, as later messages repeat them: after a break, old
 * ones would only hold up the new.
 */
export const MAX_WAITING_BYTES = 2000;

/**
 * Longest wait for Chrome to be ready for the first connection. Mostly it takes 3 to 4 seconds, but 6 were seen, and
 * giving up too early freezes the page for the rest.
 */
export const WARM_UP_MS = 10_000;

/** Waits between tries to reach the room server again; the last one repeats. */
export const RECONNECT_MS = [500, 1000, 2000, 4000];
/** No answer from the room server for this long means that the line is dead. */
export const ANSWER_MS = 10_000;
/** After this long without a first connection, to the server or to the partner, the player is told. */
export const GIVE_UP_MS = 20_000;
/** After this long without partner and room server the game is over: the server keeps a seat no longer. */
export const SEAT_KEPT_MS = 60_000;
/**
 * No more new connections with the partner than this many in that time, and no more notes to it in a second. A player who
 * reloads the page again and again stays below. The server closes a socket on which more than 100 messages a second come.
 */
export const MAX_ATTEMPTS = 5;
export const ATTEMPTS_MS = 10_000;
export const MAX_NOTES_PER_SECOND = 60;
/** The partner's numbers begin with its clock. That may be wrong, but not by a hundred years. */
export const FAR_AHEAD_MS = 100 * 365 * 24 * 60 * 60_000;
/** For how long the list of helping servers is used. Its passwords last for 4 hours. */
export const SERVERS_LAST_MS = 60 * 60_000;
/** For how long a player who was refused the relay does without. The server counts by the minute. */
export const REFUSED_MS = 60_000;
