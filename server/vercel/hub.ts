import type { WebSocket } from 'ws';
import {
  BEAT,
  CLOSE,
  isRoomCode,
  MAX_MESSAGES_PER_SECOND,
  parseToServer,
  SILENCE_MS,
  type ToClient,
  type ToServer,
} from '../protocol.ts';
import {
  ANSWER_MS,
  fits,
  KEEP_ROOM_MS,
  KEEP_WAITING_MS,
  MAX_WAITING,
  newToken,
  Seats,
  TELL_VERSION_EVERY_MS,
  type RoomState,
  type SeatNumber,
} from '../seats.ts';
import type { Store } from './store.ts';

/** Vercel cuts every connection after 300 s on its free plan. Before that the browser is asked to open another. */
export const RENEW_AFTER_MS = 270_000;
/** How long a player has to come back with it before counting as gone. */
const RENEWED_WITHIN_MS = 10_000;
/** How long after a player's last sign of life another copy of the server takes over from one that must have ended. */
const COPY_GONE_MS = SILENCE_MS + 30_000;
/** Signs of life are stored no more often than this. */
const SAVE_LIFE_EVERY_MS = 20_000;
const LOOK_EVERY_MS = 5000;

/** What is stored of a room. */
type Doc = {
  /** Goes up with every change, as news of them may overtake each other. */
  rev: number;
  state: RoomState;
  /** The socket that speaks for each seat, on whichever copy of the server it is. */
  at: [string | null, string | null];
  /** When a sign of life of each player was last stored. */
  seen: [number, number];
};

/** What the copies of the server tell each other about a room. */
type News =
  | { doc: Doc }
  /** The room is erased. */
  | { gone: true }
  /** A message for the browser at the socket `to`. */
  | { to: string; text: string }
  /** The player at this socket is there. */
  | { here: string }
  /** Somebody with another version tried to join. */
  | { version: true };

class Conn {
  readonly id = crypto.randomUUID();
  readonly socket: WebSocket;
  readonly room: Room;
  readonly openedAt: number;
  /** By the real clock: Vercel's limit goes by it. */
  readonly startedAt = Date.now();
  seat: SeatNumber | null = null;
  heardAt: number;
  savedAt = 0;
  toldAt = -Infinity;
  /** The view of the room that it was last sent. */
  view = '';
  /** Nothing more is to be heard from it, or sent to it. */
  isOver = false;
  isLost = false;
  readonly times: number[] = [];
  /** Does one thing after the other. */
  work: Promise<void> = Promise.resolve();

  constructor(socket: WebSocket, room: Room, now: number) {
    this.socket = socket;
    this.room = room;
    this.openedAt = this.heardAt = now;
  }

  send(m: ToClient): void {
    this.sendText(JSON.stringify(m));
  }

  sendText(text: string): void {
    if (!this.isOver) this.socket.send(text);
  }
}

/** A room as far as this copy of the server has to do with it. */
type Room = {
  code: string;
  conns: Set<Conn>;
  latest: Doc | null;
  listening: Promise<() => void>;
  questions: Set<Question>;
};

/** Whether the player at the socket `holder` is there. 'changed' if it is no longer the one with the seat. */
type Question = { holder: string; answer: (is: boolean | 'changed') => void };

/**
 * The rooms on Vercel. Players of one room may be on different copies of the server, and none of these lasts, so what
 * there is to know is in the store. Whoever changes it tells the others.
 *
 * To the browser this is the same as Cloudflare's Room, except that it is told to renew its socket now and then.
 */
export class Hub {
  private readonly store: Store;
  private readonly now: (code: string) => number;
  private readonly renewAfter: number;
  private readonly rooms = new Map<string, Room>();
  private looking: ReturnType<typeof setInterval> | undefined;

  constructor(store: Store, opts: { now?: (code: string) => number; renewAfter?: number } = {}) {
    this.store = store;
    this.now = opts.now ?? (() => Date.now());
    this.renewAfter = opts.renewAfter ?? RENEW_AFTER_MS;
  }

  /** Returns false if there is such a room already. */
  create(code: string): Promise<boolean> {
    const now = this.now(code);
    const doc: Doc = { rev: 1, state: Seats.empty(now).state, at: [null, null], seen: [0, 0] };
    return this.store.create(code, JSON.stringify(doc), lasts(doc, now));
  }

  /** Whether a token is that of a player who is there. */
  async holds(code: string, token: string): Promise<boolean> {
    const doc = await this.look(code);
    return doc !== null && new Seats(doc.state).holds(token);
  }

  /** The room as it is by now, or null if there is none. */
  async look(code: string): Promise<Doc | null> {
    const text = await this.store.read(code);
    if (!text) return null;
    const doc = JSON.parse(text) as Doc;
    const now = this.now(code);
    tidy(doc, now);
    return new Seats(doc.state).isOver(now) ? null : doc;
  }

  /** Takes over a socket that was just opened. */
  open(socket: WebSocket, code: string): void {
    // What goes wrong with a socket also closes it.
    socket.on('error', () => {});
    if (!isRoomCode(code)) return refuse(socket, 'gone');
    const room = this.roomFor(code);
    const conn = new Conn(socket, room, this.now(code));
    const waiting = [...room.conns].filter((c) => c.seat === null && !c.isOver);
    for (const oldest of waiting.slice(0, Math.max(0, waiting.length + 1 - MAX_WAITING))) this.end(oldest, CLOSE.idle);
    room.conns.add(conn);
    socket.on('message', (data, isBinary) => this.hear(conn, isBinary ? null : String(data)));
    socket.on('close', (why) => this.lose(conn, why === CLOSE.left));
    this.do(conn, async () => {
      await room.listening;
      const doc = await this.look(code);
      if (doc) this.show(room, doc);
      else this.refuse(conn, 'gone');
    });
    this.looking ??= setInterval(() => void this.lookAround(), LOOK_EVERY_MS);
  }

  /** Does what time alone brings about. */
  async lookAround(): Promise<void> {
    await Promise.all([...this.rooms.values()].map((room) => this.lookAt(room).catch(complain)));
  }

  private async lookAt(room: Room): Promise<void> {
    const now = this.now(room.code);
    const { latest } = room;
    const due = latest && new Seats(latest.state).nextDue;
    if (latest && ((due !== null && due <= now) || latest.at.some((id, seat) => id && now - latest.seen[seat] >= COPY_GONE_MS))) {
      await this.change(room.code, () => false);
    }
    for (const conn of [...room.conns]) {
      if (conn.isOver) continue;
      if (conn.seat === null) {
        if (now - conn.openedAt >= KEEP_WAITING_MS) this.end(conn, CLOSE.idle);
      } else if (now - conn.heardAt >= SILENCE_MS) this.end(conn, CLOSE.silent);
      else if (Date.now() - conn.startedAt >= this.renewAfter) this.renew(conn);
    }
    await Promise.all([...room.conns].map((conn) => conn.work));
  }

  private roomFor(code: string): Room {
    const known = this.rooms.get(code);
    if (known) return known;
    const listening = this.store.listen(code, (text) => this.take(room, JSON.parse(text) as News));
    const room: Room = { code, conns: new Set(), latest: null, listening, questions: new Set() };
    // Whoever waits for it hears of a failure, too.
    listening.catch(() => {});
    this.rooms.set(code, room);
    return room;
  }

  /** Lets go of a room that nobody here is in any more. */
  private leave(room: Room): void {
    if (room.conns.size > 0 || this.rooms.get(room.code) !== room) return;
    this.rooms.delete(room.code);
    room.listening.then((stop) => stop(), () => {});
    if (this.rooms.size > 0) return;
    clearInterval(this.looking);
    this.looking = undefined;
  }

  // One socket

  /** Once all that came before is done. If it fails, the browser is to try again with another socket. */
  private do(conn: Conn, task: () => Promise<void>): void {
    conn.work = conn.work
      .then(() => (conn.isOver ? undefined : task()))
      .catch((error: unknown) => {
        complain(error);
        this.end(conn, 1011);
      });
  }

  private hear(conn: Conn, text: string | null): void {
    // What was under way when we closed the socket still arrives.
    if (conn.isOver) return;
    const now = this.now(conn.room.code);
    const m = !isFlooding(conn, now) && text !== null && fits(text) ? parseToServer(text) : null;
    if (!m) return this.end(conn, CLOSE.misuse);
    conn.heardAt = now;
    if (m.t === 'beat') conn.sendText(BEAT);
    // Not in turn: somebody waits for it.
    if (m.t === 'here') return void this.tell(conn.room, { here: conn.id }).catch(complain);
    this.do(conn, () => (m.t === 'join' ? this.join(conn, m) : this.follow(conn, m, text!)));
  }

  private async follow(conn: Conn, m: Exclude<ToServer, { t: 'join' | 'here' }>, text: string): Promise<void> {
    const { seat, room } = conn;
    if (seat === null) return;
    const wants = (seats: Seats): boolean => {
      if (m.t === 'hero') return seats.chooseHero(seat, m.hero);
      if (m.t === 'ready') return seats.setReady(seat, m.ready);
      return m.t === 'stop' && seats.stop();
    };
    const isLifeSaved = conn.heardAt - conn.savedAt < SAVE_LIFE_EVERY_MS;
    if (!isLifeSaved || (m.t !== 'beat' && m.t !== 'signal')) {
      await this.change(room.code, (doc) => {
        if (doc.at[seat] !== conn.id) return false;
        if (!wants(new Seats(doc.state)) && isLifeSaved) return false;
        doc.seen[seat] = conn.savedAt = conn.heardAt;
        return true;
      });
    }
    const partner = room.latest?.at[1 - seat];
    if (m.t === 'signal' && partner && conn.seat === seat) await this.sendTo(room, partner, text);
  }

  private async join(conn: Conn, m: Extract<ToServer, { t: 'join' }>): Promise<void> {
    const { room } = conn;
    let { token } = m;
    /** The token may be that of a player who is there: only once that is settled does this one get a seat. */
    const holderOf = (doc: Doc) => {
      const seat = m.ifUnused && token !== undefined ? new Seats(doc.state).seatWith(token) : null;
      return seat === null ? null : doc.at[seat];
    };
    while (conn.seat === null && !conn.isOver) {
      const before = await this.look(room.code);
      if (!before) return this.refuse(conn, 'gone');
      const holder = holderOf(before);
      if (holder) {
        const isThere = await this.isThere(room, before, holder);
        if (isThere === 'changed') continue;
        if (isThere) token = undefined;
      }
      if (conn.isOver) return;
      let joined: ReturnType<Seats['join']> | undefined;
      const after = await this.change(
        room.code,
        (doc, now) => {
          joined = undefined;
          const holds = holderOf(doc);
          if (holds !== null && holds !== holder) return false;
          joined = new Seats(doc.state).join(now, m.version, newToken(), token);
          if ('refused' in joined) return false;
          doc.at[joined.seat] = conn.id;
          doc.seen[joined.seat] = conn.savedAt = conn.heardAt = now;
          return true;
        },
        () => {
          if (!joined || 'refused' in joined) return;
          conn.seat = joined.seat;
          conn.send({ t: 'joined', ...joined });
        },
      );
      if (!after) return this.refuse(conn, 'gone');
      if (!joined || !('refused' in joined)) continue;
      // It may be the players' page that is out of date.
      if (joined.refused === 'version') await this.tell(room, { version: true });
      return this.refuse(conn, joined.refused);
    }
  }

  /** Asks the player at the socket `holder`, wherever that is. */
  private isThere(room: Room, doc: Doc, holder: string): Promise<boolean | 'changed'> {
    this.show(room, doc);
    if (!room.latest!.at.includes(holder)) return Promise.resolve('changed');
    return new Promise((resolve, reject) => {
      const question: Question = {
        holder,
        answer: (is) => {
          clearTimeout(timer);
          room.questions.delete(question);
          resolve(is);
        },
      };
      const timer = setTimeout(() => question.answer(false), ANSWER_MS);
      room.questions.add(question);
      this.sendTo(room, holder, JSON.stringify({ t: 'there' } satisfies ToClient)).catch(reject);
    });
  }

  private refuse(conn: Conn, why: Extract<ToClient, { t: 'refused' }>['why']): void {
    if (conn.isOver) return;
    refuse(conn.socket, why);
    this.lose(conn, false);
  }

  private end(conn: Conn, code: number): void {
    if (conn.isOver) return;
    conn.socket.close(code);
    this.lose(conn, false);
  }

  /** The seat stays taken by the old socket until the browser is back with a new one, and nobody notices. */
  private renew(conn: Conn): void {
    this.do(conn, async () => {
      const { seat, room } = conn;
      if (seat === null) return;
      await this.change(room.code, (doc, now) => {
        if (doc.at[seat] !== conn.id) return false;
        doc.seen[seat] = now - COPY_GONE_MS + RENEWED_WITHIN_MS;
        return true;
      });
      conn.seat = null;
      this.end(conn, CLOSE.renew);
    });
  }

  /** A socket is gone, and with it the player who spoke through it, if there was one. */
  private lose(conn: Conn, onPurpose: boolean): void {
    if (conn.isLost) return;
    conn.isLost = conn.isOver = true;
    const { room } = conn;
    // Also when it was only just about to get a seat.
    conn.work = conn.work
      .then(async () => {
        const { seat } = conn;
        if (seat === null) return;
        await this.change(room.code, (doc, now) => {
          if (doc.at[seat] !== conn.id) return false;
          doc.at[seat] = null;
          new Seats(doc.state)[onPurpose ? 'leave' : 'drop'](seat, now);
          return true;
        });
      })
      .catch(complain)
      .finally(() => {
        room.conns.delete(conn);
        this.leave(room);
      });
  }

  // The room

  /**
   * Changes what is stored, and tells everybody. `how` returns whether it changed anything, and is called again if
   * somebody else was quicker. `first` is called when the change is stored, before anybody hears of it. Returns the room as it
   * is then, or null if there is none.
   */
  private async change(code: string, how: (doc: Doc, now: number) => boolean, first = () => {}): Promise<Doc | null> {
    const room = this.rooms.get(code);
    for (let tries = 0; tries < 50; tries++) {
      const old = await this.store.read(code);
      if (!old) {
        if (room) this.vanish(room);
        return null;
      }
      const doc = JSON.parse(old) as Doc;
      const now = this.now(code);
      const isTidied = tidy(doc, now);
      if (new Seats(doc.state).isOver(now)) {
        if (!(await this.store.replace(code, old, null, 0))) continue;
        if (room) await this.tell(room, { gone: true });
        return null;
      }
      const isChanged = how(doc, now);
      if (isChanged || isTidied) {
        doc.rev++;
        if (!(await this.store.replace(code, old, JSON.stringify(doc), lasts(doc, now)))) {
          await new Promise((later) => setTimeout(later, Math.random() * 10));
          continue;
        }
      }
      first();
      if (room && (isChanged || isTidied)) await this.tell(room, { doc });
      else if (room) this.show(room, doc);
      return doc;
    }
    throw new Error('Too many changes at once');
  }

  /** To all copies of the server. This one hears it first, and does nothing when it comes back. */
  private async tell(room: Room, news: News): Promise<void> {
    if (!('version' in news)) this.take(room, news);
    await this.store.publish(room.code, JSON.stringify(news));
  }

  private take(room: Room, news: News): void {
    if ('doc' in news) this.show(room, news.doc);
    else if ('gone' in news) this.vanish(room);
    else if ('to' in news) this.connOf(room, news.to)?.sendText(news.text);
    else if ('here' in news) for (const q of [...room.questions]) q.holder === news.here && q.answer(true);
    if ('version' in news) this.tellOfVersion(room);
  }

  private async sendTo(room: Room, id: string, text: string): Promise<void> {
    const conn = this.connOf(room, id);
    if (conn) conn.sendText(text);
    else await this.store.publish(room.code, JSON.stringify({ to: id, text } satisfies News));
  }

  private connOf(room: Room, id: string): Conn | undefined {
    return [...room.conns].find((conn) => conn.id === id);
  }

  /** Brings what the players here know up to date. */
  private show(room: Room, doc: Doc): void {
    if (!room.latest || doc.rev > room.latest.rev) room.latest = doc;
    const { at, state } = room.latest;
    const view = JSON.stringify(new Seats(state).view());
    for (const conn of [...room.conns]) {
      if (conn.seat === null || conn.isOver) continue;
      const holder = at[conn.seat];
      if (holder !== conn.id) {
        // Another socket speaks for the player, or none, as nothing was heard from this one.
        conn.seat = null;
        this.end(conn, holder ? CLOSE.replaced : CLOSE.silent);
      } else if (conn.view !== view) {
        conn.view = view;
        conn.sendText(view);
      }
    }
    for (const question of [...room.questions]) if (!at.includes(question.holder)) question.answer('changed');
  }

  private vanish(room: Room): void {
    for (const conn of [...room.conns]) {
      // A player's browser asks for the seat again, and is then told.
      if (conn.seat === null) this.refuse(conn, 'gone');
      else this.end(conn, CLOSE.silent);
    }
    for (const question of [...room.questions]) question.answer('changed');
  }

  private tellOfVersion(room: Room): void {
    const now = this.now(room.code);
    for (const conn of room.conns) {
      if (conn.seat === null || now - conn.toldAt < TELL_VERSION_EVERY_MS) continue;
      conn.send({ t: 'refused', why: 'version' });
      conn.toldAt = now;
    }
  }
}

function refuse(socket: WebSocket, why: Extract<ToClient, { t: 'refused' }>['why']): void {
  socket.send(JSON.stringify({ t: 'refused', why } satisfies ToClient));
  socket.close(CLOSE.refused);
}

/** Drops the players whose copy of the server ended without a word, and frees seats. Returns whether anything changed. */
function tidy(doc: Doc, now: number): boolean {
  const seats = new Seats(doc.state);
  let isChanged = false;
  for (const seat of [0, 1] as const) {
    if (doc.at[seat] === null || now - doc.seen[seat] < COPY_GONE_MS) continue;
    doc.at[seat] = null;
    seats.drop(seat, now);
    isChanged = true;
  }
  return seats.expire(now) || isChanged;
}

/** How long the store is to keep a room about which nothing more is heard. */
function lasts(doc: Doc, now: number): number {
  const isAnyoneThere = doc.at.some((id) => id !== null);
  return isAnyoneThere ? COPY_GONE_MS + KEEP_ROOM_MS : Math.max(1, doc.state.emptySince + KEEP_ROOM_MS - now);
}

/** Counts a message. */
function isFlooding({ times }: Conn, now: number): boolean {
  times.push(now);
  return times.length > MAX_MESSAGES_PER_SECOND && now - times.shift()! < 1000;
}

/** In Vercel's log. No message of ours has an address or a token in it. */
function complain(error: unknown): void {
  console.error('Rooms:', error instanceof Error ? error.message : 'something went wrong');
}
