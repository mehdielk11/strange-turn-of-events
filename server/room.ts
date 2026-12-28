import {
  BEAT,
  CLOSE,
  MAX_MESSAGE_BYTES,
  MAX_MESSAGES_PER_SECOND,
  parseToServer,
  SILENCE_MS,
  type Seat,
  type ToClient,
  type ToServer,
} from './protocol';

/** How long the seat of a player who dropped out is kept. */
const KEEP_SEAT_MS = 60_000;
/** How long a room outlives its last player. */
const KEEP_ROOM_MS = 10 * 60_000;
/**
 * Somebody who drops out this soon after sitting down, without a hero, may never have received the token, and would
 * come back as a stranger to a seat kept for nobody. There is nothing to lose yet, so that seat is not kept.
 */
const SETTLE_MS = 5000;
/**
 * How long a player has to say that they are there, when somebody else offers the same token. Loading the game or making
 * the first connection may keep a page busy for some of that; a computer that sleeps never answers.
 */
const ANSWER_MS = 4000;
/** How long a socket may stay open without a seat, and how many may at once. */
const KEEP_WAITING_MS = 2 * 60_000;
const MAX_WAITING = 20;
/** A player is not told more often than this that somebody with another version tried to join. */
const TELL_VERSION_EVERY_MS = 60_000;

type SeatNumber = 0 | 1;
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
function newToken(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

const send = (socket: WebSocket, m: ToClient) => socket.send(JSON.stringify(m));

function refuse(socket: WebSocket, why: Extract<ToClient, { t: 'refused' }>['why']): void {
  send(socket, { t: 'refused', why });
  socket.close(CLOSE.refused);
}

/** Opens a socket only to say that there is no such room; a refused request would not tell the browser why. */
export function openGone(): Response {
  const { 0: client, 1: server } = new WebSocketPair();
  server.accept();
  refuse(server, 'gone');
  return new Response(null, { status: 101, webSocket: client });
}

/** What each socket carries with it. */
type Carried = {
  /** The seat it speaks for, if any. */
  seat: SeatNumber | null;
  /** When it was opened; once it has a seat, when it last said anything but a heartbeat. */
  since: number;
  /** When it was last told about another version. */
  toldAt?: number;
};

const carriedBy = (socket: WebSocket) => socket.deserializeAttachment() as Carried;
const carry = (socket: WebSocket, carried: Carried) => socket.serializeAttachment(carried);
const seatOf = (socket: WebSocket) => carriedBy(socket).seat;

/** A newcomer with the token of `player`, who has until `timer` to answer. */
type Offer = { player: WebSocket; newcomer: WebSocket; token: string; version: string; timer: ReturnType<typeof setTimeout> };

/**
 * One room, under its code. While nothing happens it is taken out of memory with its sockets open, and made anew at the
 * next message. So the seats are stored, and each socket carries what is to be known about it.
 *
 * It never logs anything, and stores no signals: they hold the players' addresses.
 */
export class Room implements DurableObject {
  protected readonly ctx: DurableObjectState;
  /** Null as long as the room has not been created, and once it is erased. */
  private seats: Seats | null;
  /** When each socket's latest messages came. A socket that sends many keeps the room in memory. */
  private readonly times = new WeakMap<WebSocket, number[]>();
  /** Newcomers with the token of a player who was asked whether they are there. */
  private offers: Offer[] = [];

  constructor(ctx: DurableObjectState) {
    this.ctx = ctx;
    const state = ctx.storage.kv.get<RoomState>('room');
    this.seats = state ? new Seats(state) : null;
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(BEAT, BEAT));
    // After a restart of the server the sockets are gone, and nobody said so.
    for (const seat of [0, 1] as const) {
      if (state?.seats[seat]?.offlineSince !== null || this.socketOf(seat)) continue;
      this.seats?.drop(seat, this.now());
      this.changed();
    }
  }

  protected now(): number {
    return Date.now();
  }

  /** When this socket's last heartbeat was answered, which the room itself does not notice. */
  protected lastBeat(socket: WebSocket): number {
    return this.ctx.getWebSocketAutoResponseTimestamp(socket)?.getTime() ?? 0;
  }

  /**
   * POST creates the room, unless there is one; at /seat it asks whether the token in the body is that of a player who
   * is there. Anything else opens a socket.
   */
  async fetch(request: Request): Promise<Response> {
    if (new URL(request.url).pathname === '/seat') {
      const token = await request.text();
      return new Response(null, { status: this.seats?.holds(token) ? 204 : 403 });
    }
    if (request.method === 'POST') {
      if (this.seats) return new Response(null, { status: 409 });
      this.seats = Seats.empty(this.now());
      this.changed();
      return new Response(null, { status: 201 });
    }
    if (!this.seats || this.seats.isOver(this.now())) return openGone();
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    carry(server, { seat: null, since: this.now() });
    // Others may have been opened in the same millisecond, so the new one is left out: it must not be the one to go.
    const others = this.open.filter((s) => s !== server && seatOf(s) === null);
    others.sort((a, b) => carriedBy(a).since - carriedBy(b).since);
    for (const oldest of others.slice(0, 1 - MAX_WAITING)) oldest.close(CLOSE.idle);
    this.setAlarm();
    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(socket: WebSocket, text: string | ArrayBuffer): void {
    // What was under way when we closed the socket still arrives.
    if (socket.readyState !== WebSocket.OPEN) return;
    const m = !this.isFlooding(socket) && typeof text === 'string' && fits(text) ? parseToServer(text) : null;
    if (!m) {
      this.lose(socket, false);
      socket.close(CLOSE.misuse);
      return;
    }
    if (m.t === 'join') {
      const player = m.ifUnused ? this.playerWith(m.token!) : undefined;
      return player ? this.ask(player, socket, m) : this.join(socket, m.version, m.token);
    }
    const seat = seatOf(socket);
    if (seat === null || !this.seats) return;
    carry(socket, { ...carriedBy(socket), since: this.now() });
    if (m.t === 'beat') return;
    if (m.t === 'here') return this.settle(socket, true);
    if (m.t === 'signal') this.socketOf((1 - seat) as SeatNumber)?.send(text);
    else if (this.follow(seat, m)) this.changed();
  }

  /** Does what a player wants. Returns whether that changed anything. */
  private follow(seat: SeatNumber, m: Extract<ToServer, { t: 'hero' | 'ready' | 'stop' }>): boolean {
    switch (m.t) {
      case 'hero':
        return this.seats!.chooseHero(seat, m.hero);
      case 'ready':
        return this.seats!.setReady(seat, m.ready);
      case 'stop':
        return this.seats!.stop();
    }
  }

  /** The socket of the player with this token. It may still be open though the tab was closed a moment ago. */
  private playerWith(token: string): WebSocket | undefined {
    const seat = this.seats?.seatWith(token) ?? null;
    return seat === null ? undefined : this.socketOf(seat);
  }

  /** Lets somebody join who offers a player's token, once it is known whether that player is there. */
  private ask(player: WebSocket, newcomer: WebSocket, m: Extract<ToServer, { t: 'join' }>): void {
    if (this.offers.some((offer) => offer.newcomer === newcomer)) return;
    this.offers.push({ player, newcomer, timer: this.awaitAnswer(player), version: m.version, token: m.token! });
    send(player, { t: 'there' });
  }

  /** No timer keeps going once the room is put away, but one that is due soon keeps it here. */
  private awaitAnswer(player: WebSocket): ReturnType<typeof setTimeout> {
    return setTimeout(() => this.settle(player, false), ANSWER_MS);
  }

  /** The player has come back with another socket. If there is a question open, it is asked again there. */
  private askThere(old: WebSocket, player: WebSocket): void {
    const open = this.offers.filter((offer) => offer.player === old);
    for (const offer of open) {
      clearTimeout(offer.timer);
      Object.assign(offer, { player, timer: this.awaitAnswer(player) });
    }
    if (open.length > 0) send(player, { t: 'there' });
  }

  private settle(player: WebSocket, isThere: boolean): void {
    const settled = this.offers.filter((offer) => offer.player === player);
    this.offers = this.offers.filter((offer) => offer.player !== player);
    let isFree = !isThere;
    for (const { newcomer, timer, version, token } of settled) {
      clearTimeout(timer);
      if (newcomer.readyState !== WebSocket.OPEN) continue;
      this.join(newcomer, version, isFree ? token : undefined);
      isFree = false;
    }
  }

  webSocketClose(socket: WebSocket, code: number): void {
    this.lose(socket, code === CLOSE.left);
    // The browser waits for this answer; there is nobody to answer when the line just broke (1006).
    if (code !== 1006) socket.close();
  }

  webSocketError(socket: WebSocket): void {
    this.lose(socket, false);
  }

  async alarm(): Promise<void> {
    if (!this.seats) return;
    if (this.seats.isOver(this.now())) {
      this.seats = null;
      for (const socket of this.open) refuse(socket, 'gone');
      // With the alarm.
      await this.ctx.storage.deleteAll();
      return;
    }
    for (const socket of this.open) {
      if (this.now() < this.patienceEnds(socket)) continue;
      const code = seatOf(socket) === null ? CLOSE.idle : CLOSE.silent;
      this.lose(socket, false);
      socket.close(code);
    }
    if (this.seats.expire(this.now())) this.changed();
    else this.setAlarm();
  }

  private join(socket: WebSocket, version: string, token?: string): void {
    if (seatOf(socket) !== null) return;
    if (!this.seats || this.seats.isOver(this.now())) return refuse(socket, 'gone');
    if (this.seats.expire(this.now())) this.changed();
    const joined = this.seats.join(this.now(), version, newToken(), token);
    if ('refused' in joined) {
      refuse(socket, joined.refused);
      if (joined.refused === 'version') this.tellOfVersion();
      return;
    }
    const old = this.socketOf(joined.seat);
    if (old) {
      carry(old, { seat: null, since: this.now() });
      old.close(CLOSE.replaced);
    }
    carry(socket, { seat: joined.seat, since: this.now() });
    send(socket, { t: 'joined', ...joined });
    if (old) this.askThere(old, socket);
    this.changed();
  }

  /** A socket is gone, and with it the player who spoke through it, if there was one. */
  private lose(socket: WebSocket, onPurpose: boolean): void {
    this.drop(socket, onPurpose);
    this.settle(socket, false);
  }

  private drop(socket: WebSocket, onPurpose: boolean): void {
    const seat = seatOf(socket);
    if (seat === null || !this.seats) return;
    carry(socket, { seat: null, since: this.now() });
    if (onPurpose) this.seats.leave(seat, this.now());
    else this.seats.drop(seat, this.now());
    this.changed();
  }

  /** To be called after every change: stores it, sets the alarm and tells the players. */
  private changed(): void {
    if (!this.seats) return;
    this.ctx.storage.kv.put('room', this.seats.state);
    this.setAlarm();
    for (const socket of this.players) send(socket, this.seats.view());
  }

  /**
   * For when time alone may next change something. Heartbeats do not move the alarm, as that would mean waking for each:
   * it goes off when a player would be gone who had said nothing more, and is then set anew. That is about every other
   * minute while somebody is there.
   */
  private setAlarm(): void {
    const { storage } = this.ctx;
    const due = this.open.map((socket) => this.patienceEnds(socket));
    if (this.seats && this.seats.nextDue !== null) due.push(this.seats.nextDue);
    // Neither needs waiting for: nothing is sent before what was stored is safe.
    void (due.length > 0 ? storage.setAlarm(Math.min(...due)) : storage.deleteAlarm());
  }

  /** When this socket is to be closed if nothing more is heard. */
  private patienceEnds(socket: WebSocket): number {
    const { seat, since } = carriedBy(socket);
    return seat === null ? since + KEEP_WAITING_MS : Math.max(since, this.lastBeat(socket)) + SILENCE_MS;
  }

  /** It may be the players' page that is out of date. */
  private tellOfVersion(): void {
    const now = this.now();
    for (const socket of this.players) {
      const carried = carriedBy(socket);
      if (carried.toldAt !== undefined && now - carried.toldAt < TELL_VERSION_EVERY_MS) continue;
      send(socket, { t: 'refused', why: 'version' });
      carry(socket, { ...carried, toldAt: now });
    }
  }

  /** Without the sockets that are being closed. */
  private get open(): WebSocket[] {
    return this.ctx.getWebSockets().filter((s) => s.readyState === WebSocket.OPEN);
  }

  private get players(): WebSocket[] {
    return this.open.filter((s) => seatOf(s) !== null);
  }

  private socketOf(seat: SeatNumber): WebSocket | undefined {
    return this.open.find((s) => seatOf(s) === seat);
  }

  /** Counts a message. */
  private isFlooding(socket: WebSocket): boolean {
    const now = this.now();
    const times = this.times.get(socket) ?? [];
    this.times.set(socket, times);
    times.push(now);
    return times.length > MAX_MESSAGES_PER_SECOND && now - times.shift()! < 1000;
  }
}

/** Whether a message is not too large. No letter takes more than 3 bytes, so most need not be counted. */
const fits = (text: string) =>
  text.length * 3 <= MAX_MESSAGE_BYTES ||
  (text.length <= MAX_MESSAGE_BYTES && new TextEncoder().encode(text).length <= MAX_MESSAGE_BYTES);
