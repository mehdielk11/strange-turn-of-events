/**
 * What the browser and the room server say to each other, as JSON text over a WebSocket. Used on both sides, so this
 * file imports nothing and uses nothing that only one of them has.
 */

/** Goes up when these messages change. The browser makes it part of the `version` it joins with. */
export const PROTOCOL = 1;

export type ToServer =
  /** Asks for a seat. `token` is the one returned earlier, to reclaim that seat. */
  | { t: 'join'; version: string; token?: string }
  /** Null gives up the hero, and with it being ready: so two players can swap. */
  | { t: 'hero'; hero: 0 | 1 | null }
  | { t: 'ready'; ready: boolean }
  /** Passed on to the partner as it is; lost if the partner is not online. */
  | { t: 'signal'; data: unknown }
  | { t: 'beat' };

export type ToClient =
  /** `token` is this player's alone, and is never to be shown or sent to the other. */
  | { t: 'joined'; seat: 0 | 1; token: string }
  /** Sent to both players after every change. */
  | { t: 'room'; seats: [Seat, Seat]; started: boolean }
  | { t: 'signal'; data: unknown }
  /**
   * The server closes the socket right after this, with one exception: a player who has a seat is told 'version' when
   * somebody with another version tried to join, because it may be this player's page that is out of date. That player
   * keeps the seat and the socket, and is told at most once a minute.
   */
  | { t: 'refused'; why: 'full' | 'gone' | 'version' }
  /** The answer to a `beat`. */
  | { t: 'beat' };

/**
 * A `beat` as text. While it has a seat, the browser sends exactly this every BEAT_EVERY_MS and gets the same back,
 * which does not wake the room. A player from whom nothing at all came for SILENCE_MS counts as gone. That is long, as
 * browsers let the timers of a hidden tab run only once a minute.
 */
export const BEAT = '{"t":"beat"}';
export const BEAT_EVERY_MS = 25_000;
export const SILENCE_MS = 150_000;

/** A seat that is taken but not online is being kept for its player. */
export type Seat = { taken: boolean; online: boolean; hero: 0 | 1 | null; ready: boolean };

/** Why a socket was closed. Any code not listed means that the connection was lost, and is worth another try. */
export const CLOSE = {
  /** Sent by the browser: the player leaves on purpose, so the seat need not be kept. */
  left: 4000,
  /** The same seat was reclaimed from elsewhere, such as a copy of the tab. Reclaiming it back would never end. */
  replaced: 4001,
  /** Follows a `refused` message. */
  refused: 4002,
  /** Too large, too many or malformed messages. */
  misuse: 4003,
  /** Nothing was heard for SILENCE_MS. Worth another try, like a lost connection. */
  silent: 4004,
  /** The socket was open for long, or among many, without a `join`. Open another when the player wants to join. */
  idle: 4005,
} as const;

export const MAX_MESSAGE_BYTES = 64 * 1024;
export const MAX_MESSAGES_PER_SECOND = 100;

/** Without vowels and look-alikes: no words by accident, and easy to read out. */
export const CODE_LETTERS = 'BCDFGHJKLMNPQRSTVWXZ23456789';
export const CODE_LENGTH = 6;

/** One entry of what `GET /api/relay` returns as `{ iceServers }`; fits the browser's RTCIceServer. */
export type IceServer = { urls: string[]; username?: string; credential?: string };

const MAX_WORD = 100;

const isHero = (hero: unknown): hero is 0 | 1 => hero === 0 || hero === 1;
const isWord = (word: unknown): word is string => typeof word === 'string' && word.length > 0 && word.length <= MAX_WORD;

export function isRoomCode(code: string): boolean {
  return code.length === CODE_LENGTH && [...code].every((letter) => CODE_LETTERS.includes(letter));
}

/** The message in a text that a browser sent, or null if there is none. */
export function parseToServer(text: string): ToServer | null {
  const { t, version, token, hero, ready, data } = parseObject(text);
  switch (t) {
    case 'join':
      if (!isWord(version)) return null;
      if (token === undefined) return { t, version };
      return isWord(token) ? { t, version, token } : null;
    case 'hero':
      return isHero(hero) || hero === null ? { t, hero } : null;
    case 'ready':
      return typeof ready === 'boolean' ? { t, ready } : null;
    case 'signal':
      return data === undefined ? null : { t, data };
    case 'beat':
      return { t };
    default:
      return null;
  }
}

/** The message in a text that the server sent, or null if there is none. */
export function parseToClient(text: string): ToClient | null {
  const { t, seat, token, seats, started, data, why } = parseObject(text);
  switch (t) {
    case 'joined':
      return (seat === 0 || seat === 1) && isWord(token) ? { t, seat, token } : null;
    case 'room': {
      if (!Array.isArray(seats) || seats.length !== 2 || typeof started !== 'boolean') return null;
      const [first, second] = seats.map(toSeat);
      return first && second ? { t, seats: [first, second], started } : null;
    }
    case 'signal':
      return data === undefined ? null : { t, data };
    case 'refused':
      return why === 'full' || why === 'gone' || why === 'version' ? { t, why } : null;
    case 'beat':
      return { t };
    default:
      return null;
  }
}

function toSeat(seat: unknown): Seat | null {
  const { taken, online, hero, ready } = (seat ?? {}) as Record<string, unknown>;
  if (typeof taken !== 'boolean' || typeof online !== 'boolean' || typeof ready !== 'boolean') return null;
  return isHero(hero) || hero === null ? { taken, online, hero, ready } : null;
}

/** The fields of the object in a text; none if it is anything else. */
function parseObject(text: string): Record<string, unknown> {
  try {
    return (JSON.parse(text) ?? {}) as Record<string, unknown>;
  } catch {
    return {};
  }
}
