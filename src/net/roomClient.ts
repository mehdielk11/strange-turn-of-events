import {
  BEAT,
  BEAT_EVERY_MS,
  CLOSE,
  parseToClient,
  PROTOCOL,
  type IceServer,
  type Seat,
  type ToClient,
  type ToServer,
} from '../../server/protocol';
import { makeFirstConnection, RtcLink, warmUpRtc, type Signal } from './rtcLink';
import * as T from './tuning';

/** Different for every build: see vite.config.ts. */
declare const __BUILD__: string;
/** Only two pages of the same build play together, as any difference between them could tear the worlds apart. */
const VERSION = `${PROTOCOL}.${__BUILD__}`;

type RefusedWhy = Extract<ToClient, { t: 'refused' }>['why'];

export type RoomState = {
  /**
   * 'connecting' until the first direct connection of a game, 'lost' whenever it is gone later. While the connection
   * stands it is 'open', whatever the room server says: a game does not end because the server lost sight of a player.
   * 'refused' is the server's answer; 'failed' is everything else that ends the attempt. After either, `join` tries
   * again.
   */
  phase: 'joining' | 'lobby' | 'connecting' | 'open' | 'lost' | 'refused' | 'failed';
  /**
   * With 'refused': the server's reason. With 'failed': 'relay', the address is to be hidden but there is no relay;
   * 'server', the room server does not answer, or did not while the partner was lost; 'replaced', the seat is now in another tab; none, the two browsers
   * could not reach each other. In any other phase: 'version', a friend with another version tried to join.
   */
  why?: RefusedWhy | 'relay' | 'server' | 'replaced';
  /** During a game, which player this is. */
  seat?: 0 | 1;
  /** As last heard from the server; during a game that it has given up, as they were in that game. */
  seats?: [Seat, Seat];
  /** Whether the server takes the game for running. Go by `phase` for whether it is. */
  started: boolean;
  /** Whether the room server is within reach. While it is not, choices are not heard; a game goes on. */
  online: boolean;
  /** There from the first connection on. Another one means that a page was reloaded: the game needs a new session. */
  link?: RtcLink;
};

/**
 * What the two pages say to each other through the server. `page` is the one that speaks: a number that grows each time
 * a player's page joins, so that what is left of an earlier one can be told.
 */
type Note =
  /** `attempt` is the connection this page has, 0 if none, and `newest` the last it heard of. */
  | { page: number; attempt: number; newest: number }
  | { page: number; attempt: number; signal: unknown };

/** What a tab keeps of a seat for when it is loaded again. */
type Kept = { token: string; page: number };

/** One of the connections tried with the partner's page. */
type Attempt = { number: number; partner: number; link: RtcLink };

/**
 * A place in a room: joins it, comes back to it when the line breaks, and connects the two browsers once both are
 * ready. The player in seat 0 makes every connection and the other one answers, so they never do both at once.
 */
export class RoomClient {
  private readonly code: string;
  private readonly hideAddress: boolean;
  private readonly storage = tabStorage();
  private tell: (s: RoomState) => void = () => {};
  private told: RoomState | null = null;

  /** Aborted when this visit to the room ends; null before `join` and after the end. */
  private visit: AbortController | null = null;
  private hasLeft = false;
  private ending: Ending | null = null;
  /** What the server said while a game was going on, to be told when that is over. */
  private laterEnding: Ending | null = null;

  private socket: WebSocket | null = null;
  /** Whether the socket has our seat. */
  private online = false;
  /** Tries to reach the server since it last worked. */
  private tries = 0;
  private reopening: Timer;
  private beating: Timer;
  /** Runs while an answer of the server is due. */
  private answering: Timer;

  private seat: 0 | 1 | undefined;
  private seats: [Seat, Seat] | undefined;
  private started = false;
  /** The seats of the game being played. The server may give a player who comes back late another one. */
  private game: Required<Pick<RoomState, 'seat' | 'seats'>> | null = null;
  private otherVersion = false;

  private page = 0;
  /** The partner's newest page. */
  private partner = 0;
  private newest = 0;
  /** Whether this socket has let the partner know that this page is here. */
  private greeted = false;
  private current: Attempt | null = null;
  /** The last link that was open in this game. */
  private link: RtcLink | undefined;
  private servers: { list: IceServer[]; at: number } | null = null;

  /** What is being waited for, and until when. */
  private wait: { for: Wait; timer: Timer } | null = null;
  private readonly attempts = new Limit(T.MAX_ATTEMPTS, T.ATTEMPTS_MS);
  private readonly notes = new Limit(T.MAX_NOTES_PER_SECOND, 1000);
  /** Runs when there were too many attempts, until there may be another. */
  private greetingLater: Timer;

  /** Makes a room and returns its code. The error's `cause` is the status if the server refused; 429: too many rooms. */
  static async create(): Promise<string> {
    const answer = await fetch('/api/rooms', { method: 'POST' });
    if (!answer.ok) throw new Error('The room server made no room', { cause: answer.status });
    return ((await answer.json()) as { code: string }).code;
  }

  /** Whether this tab has had a seat in that room, and may still have it. */
  static hadSeat(code: string): boolean {
    try {
      return sessionStorage.getItem(keyOf(code)) !== null;
    } catch {
      return false;
    }
  }

  constructor(code: string, opts: { hideAddress: boolean }) {
    this.code = code;
    this.hideAddress = opts.hideAddress;
    // Whoever makes a client means to join soon.
    void warmUpRtc();
  }

  get state(): RoomState {
    if (this.ending) return { ...this.ending, started: false, online: false };
    const { started, online, link } = this;
    const { seat, seats } = this.game ?? { seat: this.seat, seats: this.seats };
    const state: RoomState = { phase: this.phase, started, online };
    if (this.otherVersion) state.why = 'version';
    if (seat !== undefined && seats) Object.assign(state, { seat, seats });
    if (link) state.link = link;
    return state;
  }

  private get phase(): RoomState['phase'] {
    if (!this.seats) return 'joining';
    if (this.isPlaying) return 'open';
    if (!this.started) return 'lobby';
    return this.link ? 'lost' : 'connecting';
  }

  private get isPlaying(): boolean {
    return this.current?.link.state === 'open';
  }

  /** `cb` is called after every change of `state`, and not after `leave`. */
  onChange(cb: (s: RoomState) => void): void {
    this.tell = cb;
  }

  /** Asks for a seat, or for the one this tab had. Also after 'refused' and 'failed', but not after `leave`. */
  join(): void {
    if (this.visit || this.hasLeft) return;
    const visit = new AbortController();
    this.visit = visit;
    this.ending = null;
    this.page = Math.max(Date.now(), this.page + 1, (this.kept()?.page ?? 0) + 1);
    this.newest = 0;
    this.tries = 0;
    this.update();
    // Whoever was told may have left already.
    if (!visit.signal.aborted) void this.enter(visit.signal);
  }

  /** Null lets go of the hero. Without effect if the friend has it, or once the game has started. */
  chooseHero(hero: 0 | 1 | null): void {
    this.say({ t: 'hero', hero });
  }

  setReady(ready: boolean): void {
    this.say({ t: 'ready', ready });
  }

  /** Gives up the seat and ends everything, for good. */
  leave(): void {
    if (this.hasLeft) return;
    this.hasLeft = true;
    this.stop(CLOSE.left);
    this.keep(null);
  }

  private async enter(visit: AbortSignal): Promise<void> {
    try {
      const servers = this.findServers();
      // If the visit ends before they are waited for, nobody else hears of it.
      servers.catch(() => {});
      // Without a relay there would be nothing to take a seat for.
      if (this.hideAddress) await servers;
      this.openSocket();
      // The page gets to show that it is joining first.
      await Promise.all([pause(0, visit), warmUpRtc()]);
      makeFirstConnection();
      await servers;
    } catch {
      // The visit has ended.
    }
  }

  // The room server

  private openSocket(): void {
    const url = new URL(`/api/rooms/${encodeURIComponent(this.code)}/socket`, location.href);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    const socket = new WebSocket(url.href);
    this.socket = socket;
    this.greeted = false;
    socket.addEventListener('open', () => {
      // Without a token there must be none, so it is well that JSON leaves out what is undefined.
      const join: ToServer = { t: 'join', version: VERSION, token: this.kept()?.token };
      socket.send(JSON.stringify(join));
    });
    socket.addEventListener('message', (e: MessageEvent<unknown>) => {
      clearTimeout(this.answering);
      this.answering = undefined;
      const m = parseToClient(String(e.data));
      if (m) this.hear(m);
    });
    socket.addEventListener('close', (e) => socket === this.socket && this.socketEnded(e.code));
    this.awaitAnswer();
  }

  private hear(m: ToClient): void {
    switch (m.t) {
      case 'joined':
        this.seat = m.seat;
        this.keep(m.token);
        this.online = true;
        this.tries = 0;
        clearInterval(this.beating);
        this.beating = setInterval(() => this.beat(), BEAT_EVERY_MS);
        // The state is told with the room, which follows at once.
        return;
      case 'room':
        this.seats = m.seats;
        this.started = m.started;
        if (this.partnerOnline) this.otherVersion = false;
        if (m.started) {
          this.game = { seat: this.seat!, seats: m.seats };
          if (!this.greeted) this.greet();
        } else if (!this.isPlaying) {
          this.endGame();
        }
        break;
      case 'refused':
        if (!this.online) {
          if (m.why !== 'version') this.keep(null);
          return this.end('refused', m.why);
        }
        this.otherVersion = true;
        break;
      case 'signal':
        this.takeNote(m.data);
        break;
      case 'beat':
        return;
    }
    this.update();
  }

  private socketEnded(code: number): void {
    if (code === CLOSE.replaced) return this.end('failed', 'replaced');
    // A reason to refuse would have come before.
    if (code === CLOSE.misuse || code === CLOSE.refused) return this.end('failed', 'server');
    this.dropSocket();
    const wait = T.RECONNECT_MS[Math.min(this.tries, T.RECONNECT_MS.length - 1)];
    this.tries++;
    this.reopening = setTimeout(() => this.openSocket(), wait);
    this.update();
  }

  private dropSocket(code?: number): void {
    const { socket } = this;
    this.socket = null;
    this.online = false;
    clearInterval(this.beating);
    clearTimeout(this.answering);
    this.answering = undefined;
    clearTimeout(this.reopening);
    socket?.close(code);
  }

  private beat(): void {
    this.say({ t: 'beat' });
    if (this.online) this.awaitAnswer();
  }

  /** When the network goes away nobody closes the socket: what shows it is that no answer comes. */
  private awaitAnswer(): void {
    this.answering ??= setTimeout(() => this.socketEnded(0), T.ANSWER_MS);
  }

  private say(m: ToServer): void {
    if (!this.online || this.socket?.readyState !== WebSocket.OPEN) return;
    this.socket.send(m.t === 'beat' ? BEAT : JSON.stringify(m));
  }

  /** The servers that help to find a way to the partner. Asks until there is an answer or the visit ends. */
  private async findServers(): Promise<IceServer[]> {
    if (this.servers && performance.now() - this.servers.at < T.SERVERS_LAST_MS) return this.servers.list;
    const { signal } = this.visit!;
    for (;;) {
      const list = await fetchServers(signal);
      signal.throwIfAborted();
      if (list) {
        if (this.hideAddress && !list.some(isRelay)) {
          // The relay used so far may still do.
          if (this.servers) return this.servers.list;
          this.end('failed', 'relay');
          signal.throwIfAborted();
        }
        this.servers = { list, at: performance.now() };
        return list;
      }
      await pause(T.RECONNECT_MS[1], signal);
    }
  }

  // The partner

  private get partnerOnline(): boolean {
    return this.seat !== undefined && this.seats?.[1 - this.seat].online === true;
  }

  /** Lets the partner's page know of this one, and of the connection it has. Seat 0 connects when it hears this. */
  private greet(): void {
    if (!this.online) return;
    this.greeted = true;
    clearTimeout(this.greetingLater);
    this.greetingLater = undefined;
    const { current } = this;
    this.note({ page: this.page, attempt: current && !current.link.dead ? current.number : 0, newest: this.newest });
  }

  private note(note: Note): void {
    if (this.notes.allows()) this.say({ t: 'signal', data: note });
  }

  private takeNote(data: unknown): void {
    if (!isNote(data) || data.page < this.partner) return;
    const { current } = this;
    // Also when the server has given up the game, as long as the two play on.
    if ('signal' in data && data.attempt === current?.number && data.page === current.partner) return current.link.take(data.signal);
    if (!this.started) return;
    this.partner = data.page;
    if ('signal' in data) {
      // Anything else is of an attempt that is over, except the offer that begins the next.
      if (this.seat === 0 || data.attempt <= this.newest || !isOffer(data.signal)) return;
      this.connect(data.page, data.attempt)?.take(data.signal);
    } else if (this.seat === 0) {
      const usable = current?.partner === data.page && !current.link.dead;
      // It had our connection, and has it no more. If it does not know of it yet, our offer is under way.
      const lostIt = current !== null && data.newest >= current.number && data.attempt !== current.number;
      if (!usable || lostIt) {
        // The clock, so that it is also newer than those of an earlier page in this seat.
        this.connect(data.page, Math.max(Date.now(), this.newest + 1, data.newest + 1));
      } else if (current.link.state !== 'open') {
        current.link.restart();
      }
    } else {
      this.greet();
    }
  }

  /** Null if there were too many attempts of late. */
  private connect(partner: number, number: number): RtcLink | null {
    if (!this.attempts.allows()) {
      // An honest partner answers this, and so gets another chance.
      this.greetingLater ??= setTimeout(() => this.greet(), T.ATTEMPTS_MS);
      return null;
    }
    this.dropAttempt();
    this.newest = number;
    const link = new RtcLink({
      offers: this.seat === 0,
      servers: async () => ({
        iceServers: await this.findServers(),
        iceTransportPolicy: this.hideAddress ? 'relay' : 'all',
      }),
      signal: (signal: Signal) => this.note({ page: this.page, attempt: number, signal }),
      changed: () => this.linkChanged(link),
    });
    this.current = { number, partner, link };
    return link;
  }

  private linkChanged(link: RtcLink): void {
    if (link !== this.current?.link) return;
    if (link.state === 'open') this.link = link;
    else if (this.laterEnding) return this.end(this.laterEnding.phase, this.laterEnding.why);
    // The server has given up this game already.
    else if (!this.started) this.endGame();
    // The partner's page is gone. If it is back already, it does not know that we have heard.
    else if (link.dead) this.greet();
    // Perhaps it is our own network.
    else if (link.state === 'lost') this.beat();
    this.update();
  }

  private dropAttempt(): void {
    this.current?.link.close();
    this.current = null;
  }

  private endGame(): void {
    this.dropAttempt();
    this.link = undefined;
    this.game = null;
    this.partner = 0;
    this.newest = 0;
    clearTimeout(this.greetingLater);
    this.greetingLater = undefined;
    this.greeted = false;
  }

  // Waiting, telling and ending

  /** To be called after every change. */
  private update(): void {
    if (!this.visit) return;
    this.setWait(this.whatToWaitFor);
    this.tellState();
  }

  private get whatToWaitFor(): Wait | null {
    if (!this.seats) return 'server';
    if (this.isPlaying || !this.started) return null;
    if (this.link) return this.online ? null : 'anyone';
    // Once begun, it goes on: a partner who has gone away again may have given up.
    return this.partnerOnline || this.wait?.for === 'partner' ? 'partner' : null;
  }

  private setWait(what: Wait | null): void {
    if (what === (this.wait?.for ?? null)) return;
    clearTimeout(this.wait?.timer);
    const why = what === 'partner' ? undefined : 'server';
    const ms = what === 'anyone' ? T.SEAT_KEPT_MS : T.GIVE_UP_MS;
    this.wait = what && { for: what, timer: setTimeout(() => this.end('failed', why), ms) };
  }

  private tellState(): void {
    const { state, told } = this;
    if (told && isSame(told, state)) return;
    this.told = state;
    this.tell(state);
  }

  /** Ends the visit and says why. A game that is going on is played to its end first, unless it goes on in another tab. */
  private end(phase: 'refused' | 'failed', why?: RoomState['why']): void {
    const ending = why ? { phase, why } : { phase };
    if (this.isPlaying && why !== 'replaced') {
      this.laterEnding = ending;
      this.dropSocket();
      return this.update();
    }
    this.stop();
    this.ending = ending;
    this.tellState();
  }

  /** Ends the visit without a word to the player. The server keeps the seat for a while, unless `code` says otherwise. */
  private stop(code?: number): void {
    this.visit?.abort();
    this.visit = null;
    this.setWait(null);
    this.dropSocket(code);
    this.endGame();
    this.seat = undefined;
    this.seats = undefined;
    this.started = false;
    this.otherVersion = false;
    this.laterEnding = null;
  }

  // What the tab keeps

  private kept(): Kept | null {
    try {
      return JSON.parse(this.storage?.getItem(keyOf(this.code)) ?? 'null') as Kept | null;
    } catch {
      return null;
    }
  }

  private keep(token: string | null): void {
    try {
      if (token === null) this.storage?.removeItem(keyOf(this.code));
      else this.storage?.setItem(keyOf(this.code), JSON.stringify({ token, page: this.page } satisfies Kept));
    } catch {
      // Storage is blocked or full. Then a reload does not bring the player back to the seat.
    }
  }
}

type Ending = Pick<RoomState, 'phase' | 'why'> & { phase: 'refused' | 'failed' };
/** 'anyone': partner and server are both out of reach. */
type Wait = 'server' | 'partner' | 'anyone';

/** Allows something at most `most` times in any `ms`. */
class Limit {
  private times: number[] = [];

  constructor(
    private readonly most: number,
    private readonly ms: number,
  ) {}

  allows(): boolean {
    const now = performance.now();
    this.times = this.times.filter((at) => now - at < this.ms);
    if (this.times.length >= this.most) return false;
    this.times.push(now);
    return true;
  }
}

type Timer = ReturnType<typeof setTimeout> | undefined;

/** Where the tab keeps the seat in a room. */
const keyOf = (code: string): string => `strange-turn-seat-${code}`;

/** What lasts as long as this tab. Null if the browser forbids it. */
function tabStorage(): Storage | null {
  try {
    return sessionStorage;
  } catch {
    return null;
  }
}

/** Null if the server did not answer. */
async function fetchServers(signal: AbortSignal): Promise<IceServer[] | null> {
  try {
    const answer = await fetch('/api/relay', { signal: AbortSignal.any([signal, AbortSignal.timeout(T.ANSWER_MS)]) });
    if (!answer.ok) return null;
    const { iceServers } = (await answer.json()) as { iceServers: IceServer[] };
    return Array.isArray(iceServers) ? iceServers : null;
  } catch {
    return null;
  }
}

const isRelay = ({ urls }: IceServer): boolean => [urls].flat().some((url) => /^turns?:/.test(url));

function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const stop = (): void => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', stop);
      resolve();
    }, ms);
    signal.addEventListener('abort', stop, { once: true });
  });
}

/** Page and attempt numbers. One far ahead would leave no room for later ones. */
const isCount = (n: unknown): n is number =>
  Number.isSafeInteger(n) && (n as number) >= 0 && (n as number) < Date.now() + T.FAR_AHEAD_MS;

/** The partner's page wrote it, so it may be anything. */
function isNote(data: unknown): data is Note {
  if (typeof data !== 'object' || data === null) return false;
  const { page, attempt, newest, signal } = data as Record<string, unknown>;
  return isCount(page) && isCount(attempt) && (signal !== undefined || isCount(newest));
}

const isOffer = (signal: unknown): boolean => typeof signal === 'object' && signal !== null && 'offer' in signal;

function isSame(a: RoomState, b: RoomState): boolean {
  const { link: linkA, ...restA } = a;
  const { link: linkB, ...restB } = b;
  return linkA === linkB && JSON.stringify(restA) === JSON.stringify(restB);
}
