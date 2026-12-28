import { MAX_MESSAGE_BYTES, type Seat, type ToClient } from './protocol.ts';

// The rules of a room, whichever server it is on: Cloudflare's (room.ts) or Vercel's (vercel/hub.ts).

/** How long the seat of a player who dropped out is kept. */
const KEEP_SEAT_MS = 60_000;
/** How long a room outlives its last player. */
export const KEEP_ROOM_MS = 10 * 60_000;
/**
 * Somebody who drops out this soon after sitting down, without a hero, may never have received the token, and would
 * come back as a stranger to a seat kept for nobody. There is nothing to lose yet, so that seat is not kept.
 */
const SETTLE_MS = 5000;
/**
 * How long a player has to say that they are there, when somebody else offers the same token. Loading the game or making
 * the first connection may keep a page busy for some of that; a computer that sleeps never answers.
 */
export const ANSWER_MS = 4000;
/** How long a socket may stay open without a seat, and how many may at once. */
export const KEEP_WAITING_MS = 2 * 60_000;
export const MAX_WAITING = 20;
/** A player is not told more often than this that somebody with another version tried to join. */
export const TELL_VERSION_EVERY_MS = 60_000;

export type SeatNumber = 0 | 1;
type Player = {
  token: string;
  version: string;
  hero: 0 | 1 | null;
  ready: boolean;
  /** Since when; null while online. */
  offlineSince: number | null;
  joinedAt: number;
};
/** All there is to know about a room; this is what is stored. */
export type RoomState = {
  seats: [Player | null, Player | null];
  started: boolean;
  /** Since when there is nobody online. Out of date while there is. */
  emptySince: number;
};

/** The rules of the two seats. Knows no sockets and no clock: `now` is in milliseconds. */
export class Seats {
  readonly state: RoomState;

  constructor(state: RoomState) {
    this.state = state;
  }

  static empty(now: number): Seats {
    return new Seats({ seats: [null, null], started: false, emptySince: now });
  }

  /** Gives a player the seat that `token` belongs to, or else a free one, for which `newToken` is the token. */
  join(
    now: number,
    version: string,
    newToken: string,
    token?: string,
  ): { seat: SeatNumber; token: string } | { refused: 'full' | 'version' } {
    this.expire(now);
    const { seats } = this.state;
    const place = (token === undefined ? null : this.seatWith(token)) ?? seats.indexOf(null);
    if (place < 0) return { refused: 'full' };
    const seat = place as SeatNumber;
    // A seat kept for a page that is gone does not count: after an update both players refresh, one before the other.
    const partner = seats[1 - seat];
    if (partner?.offlineSince === null && partner.version !== version) return { refused: 'version' };
    const player = (seats[seat] ??= { token: newToken, version, hero: null, ready: false, offlineSince: null, joinedAt: now });
    player.version = version;
    player.offlineSince = null;
    this.startIfReady();
    return { seat, token: player.token };
  }

  /** The seat that a token belongs to, if any. */
  seatWith(token: string): SeatNumber | null {
    const seat = this.state.seats.findIndex((p) => p !== null && isSame(p.token, token));
    return seat < 0 ? null : (seat as SeatNumber);
  }

  /** Whether a token is that of a player who is there. */
  holds(token: string): boolean {
    const seat = this.seatWith(token);
    return seat !== null && this.state.seats[seat]!.offlineSince === null;
  }

  /** The player's connection is gone; the seat is kept for a while. */
  drop(seat: SeatNumber, now: number): void {
    const player = this.state.seats[seat];
    if (!player || player.offlineSince !== null) return;
    player.offlineSince = now;
    if (!this.anyoneOnline) this.state.emptySince = now;
    if (player.hero === null && now - player.joinedAt < SETTLE_MS) this.free(seat);
  }

  /** The player left on purpose. */
  leave(seat: SeatNumber, now: number): void {
    this.drop(seat, now);
    this.free(seat);
  }

  /** Returns whether anything changed; a hero that is taken stays with whoever has it. Null gives up the player's own. */
  chooseHero(seat: SeatNumber, hero: 0 | 1 | null): boolean {
    const { seats, started } = this.state;
    const player = seats[seat];
    if (!player || started || player.hero === hero) return false;
    if (hero !== null && seats.some((p) => p?.hero === hero)) return false;
    player.hero = hero;
    if (hero === null) player.ready = false;
    this.startIfReady();
    return true;
  }

  /** Returns whether anything changed. */
  setReady(seat: SeatNumber, ready: boolean): boolean {
    const player = this.state.seats[seat];
    if (!player || this.state.started || player.ready === ready) return false;
    player.ready = ready;
    this.startIfReady();
    return true;
  }

  /** Ends the game, as one player does not wait for the other any longer. Returns whether there was one. */
  stop(): boolean {
    if (!this.state.started) return false;
    this.state.started = false;
    for (const player of this.state.seats) if (player) player.ready = false;
    return true;
  }

  /** Frees the seats that were kept long enough. Returns whether there were any. */
  expire(now: number): boolean {
    let changed = false;
    for (const seat of [0, 1] as const) {
      const since = this.state.seats[seat]?.offlineSince ?? null;
      if (since === null || now - since < KEEP_SEAT_MS) continue;
      this.free(seat);
      changed = true;
    }
    return changed;
  }

  /** Whether the room is to be erased. */
  isOver(now: number): boolean {
    return !this.anyoneOnline && now - this.state.emptySince >= KEEP_ROOM_MS;
  }

  /** When time alone will next change something; null if it never will. */
  get nextDue(): number | null {
    const due = this.state.seats.flatMap((p) => (p && p.offlineSince !== null ? [p.offlineSince + KEEP_SEAT_MS] : []));
    if (!this.anyoneOnline) due.push(this.state.emptySince + KEEP_ROOM_MS);
    return due.length > 0 ? Math.min(...due) : null;
  }

  /** What the players may know. */
  view(): Extract<ToClient, { t: 'room' }> {
    const [first, second] = this.state.seats.map(
      (p): Seat => ({ taken: p !== null, online: p?.offlineSince === null, hero: p?.hero ?? null, ready: p?.ready ?? false }),
    );
    return { t: 'room', seats: [first, second], started: this.state.started };
  }

  private get anyoneOnline(): boolean {
    return this.state.seats.some((p) => p?.offlineSince === null);
  }

  /** If a game was being played, it is over, and the other player is back in the lobby. */
  private free(seat: SeatNumber): void {
    this.state.seats[seat] = null;
    const other = this.state.seats[1 - seat];
    if (this.state.started && other) other.ready = false;
    this.state.started = false;
  }

  private startIfReady(): void {
    // Two players never have the same hero.
    if (this.state.seats.every((p) => p?.offlineSince === null && p.ready && p.hero !== null)) this.state.started = true;
  }
}

/** Takes equally long wherever the first difference is, so that a token cannot be guessed letter by letter. */
function isSame(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return difference === 0;
}

/** 128 random bits. */
export function newToken(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Whether a message is not too large. No letter takes more than 3 bytes, so most need not be counted. */
export const fits = (text: string) =>
  text.length * 3 <= MAX_MESSAGE_BYTES ||
  (text.length <= MAX_MESSAGE_BYTES && new TextEncoder().encode(text).length <= MAX_MESSAGE_BYTES);
