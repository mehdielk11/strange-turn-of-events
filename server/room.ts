import { BEAT, CLOSE, MAX_MESSAGES_PER_SECOND, parseToServer, SILENCE_MS, type ToClient, type ToServer } from './protocol.ts';
import {
  ANSWER_MS,
  fits,
  KEEP_WAITING_MS,
  MAX_WAITING,
  newToken,
  Seats,
  TELL_VERSION_EVERY_MS,
  type RoomState,
  type SeatNumber,
} from './seats.ts';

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
