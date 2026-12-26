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
import { RtcLink, warmUpRtc, type Signal } from './rtcLink';
import * as T from './tuning';

/** Different for every build: see vite.config.ts. */
declare const __BUILD__: string;
/** Only two pages of the same build play together, as any difference between them could tear the worlds apart. */
const VERSION = `${PROTOCOL}.${__BUILD__}`;

type RefusedWhy = Extract<ToClient, { t: 'refused' }>['why'];

export type RoomState = {
  /**
   * 'connecting' until the first direct connection of a game, 'lost' whenever it is gone later. 'refused' is the room
   * server's answer; 'failed' is everything else that ends the attempt. After either, `join` tries again.
   */
  phase: 'joining' | 'lobby' | 'connecting' | 'open' | 'lost' | 'refused' | 'failed';
  /**
   * With 'refused': the server's reason. With 'failed': 'relay', the address is to be hidden but there is no relay;
   * 'server', the room server does not answer; 'replaced', the seat is now in another tab; none, the two browsers
   * could not reach each other. In any other phase: 'version', a friend with another version tried to join.
   */
  why?: RefusedWhy | 'relay' | 'server' | 'replaced';
  seat?: 0 | 1;
  /** As last heard from the server. */
  seats?: [Seat, Seat];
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
  private ending: Pick<RoomState, 'phase' | 'why'> | null = null;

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
  private wait: { for: 'server' | 'partner'; timer: Timer } | null = null;

  /** Makes a room and returns its code. The error's `cause` is the status if the server refused; 429: too many rooms. */
  static async create(): Promise<string> {
    const answer = await fetch('/api/rooms', { method: 'POST' });
    if (!answer.ok) throw new Error('The room server made no room', { cause: answer.status });
    return ((await answer.json()) as { code: string }).code;
  }

  constructor(code: string, opts: { hideAddress: boolean }) {
    this.code = code;
    this.hideAddress = opts.hideAddress;
  }

  get state(): RoomState {
    if (this.ending) return { ...this.ending, started: false, online: false };
    const { seat, seats, started, online, link } = this;
    const state: RoomState = { phase: this.phase, started, online };
    if (this.otherVersion) state.why = 'version';
    if (seat !== undefined && seats) Object.assign(state, { seat, seats });
    if (link) state.link = link;
    return state;
  }

  private get phase(): RoomState['phase'] {
    if (!this.seats) return 'joining';
    if (!this.started) return 'lobby';
    if (this.current?.link.state === 'open') return 'open';
    return this.link ? 'lost' : 'connecting';
  }

  /** `cb` is called after every change of `state`, and not after `leave`. */
  onChange(cb: (s: RoomState) => void): void {
    this.tell = cb;
  }

  /** Asks for a seat, or for the one this tab had. Also after 'refused' and 'failed', but not after `leave`. */
  join(): void {
    if (this.visit || this.hasLeft) return;
    this.visit = new AbortController();
    this.ending = null;
    this.page = Math.max(Date.now(), this.page + 1, (this.kept()?.page ?? 0) + 1);
    this.newest = 0;
    this.tries = 0;
    this.update();
    void this.enter();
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

  private async enter(): Promise<void> {
    try {
      const servers = this.findServers();
      // Without a relay there would be nothing to take a seat for.
      if (this.hideAddress) await servers;
      this.openSocket();
      // The page gets to say that it is joining first.
      await pause(0, this.visit!.signal);
      warmUpRtc();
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
        if (!m.started) this.endGame();
        else if (!this.greeted) this.greet();
        break;
      case 'refused':
        if (!this.online) {
          if (m.why !== 'version') this.keep(null);
          return this.end('refused', m.why);
        }
        this.otherVersion = true;
        break;
      case 'signal':
        if (this.started) this.takeNote(m.data);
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
    const { current } = this;
    this.note({ page: this.page, attempt: current && !current.link.dead ? current.number : 0, newest: this.newest });
  }

  private note(note: Note): void {
    this.say({ t: 'signal', data: note });
  }

  private takeNote(data: unknown): void {
    if (!isNote(data) || data.page < this.partner) return;
    this.partner = data.page;
    const { current } = this;
    if ('signal' in data) {
      if (data.attempt === current?.number && data.page === current.partner) return current.link.take(data.signal);
      // Anything else is of an attempt that is over, except the offer that begins the next.
      if (this.seat === 0 || data.attempt <= this.newest || !isOffer(data.signal)) return;
      this.connect(data.page, data.attempt).take(data.signal);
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

  private connect(partner: number, number: number): RtcLink {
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
    // The partner's page is gone. If it is back already, it does not know that we have heard.
    if (link.dead) this.greet();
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
    this.partner = 0;
    this.greeted = false;
  }

  // Waiting, telling and ending

  /** To be called after every change. */
  private update(): void {
    if (!this.visit) return;
    this.setWait(!this.seats ? 'server' : this.started && !this.link && this.partnerOnline ? 'partner' : null);
    this.tellState();
  }

  private setWait(what: 'server' | 'partner' | null): void {
    if (what === (this.wait?.for ?? null)) return;
    clearTimeout(this.wait?.timer);
    this.wait = what && { for: what, timer: setTimeout(() => this.end('failed', what === 'server' ? what : undefined), T.GIVE_UP_MS) };
  }

  private tellState(): void {
    const { state, told } = this;
    if (told && isSame(told, state)) return;
    this.told = state;
    this.tell(state);
  }

  private end(phase: 'refused' | 'failed', why?: RoomState['why']): void {
    this.stop();
    this.ending = why ? { phase, why } : { phase };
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
  }

  // What the tab keeps

  private get key(): string {
    return `strange-turn-seat-${this.code}`;
  }

  private kept(): Kept | null {
    try {
      return JSON.parse(this.storage?.getItem(this.key) ?? 'null') as Kept | null;
    } catch {
      return null;
    }
  }

  private keep(token: string | null): void {
    try {
      if (token === null) this.storage?.removeItem(this.key);
      else this.storage?.setItem(this.key, JSON.stringify({ token, page: this.page } satisfies Kept));
    } catch {
      // Storage is blocked or full. Then a reload does not bring the player back to the seat.
    }
  }
}

type Timer = ReturnType<typeof setTimeout> | undefined;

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

const isCount = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) >= 0;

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
