import { vi } from 'vitest';
import { BEAT, CLOSE, parseSeatProof, parseToClient, parseToServer, type IceServer, type Seat, type ToClient, type ToServer } from '../../server/protocol';

/**
 * As much of a browser, a room server and the internet as `RoomClient` and `RtcLink` need, on a clock that only moves
 * when told to. Messages of a direct connection arrive at once, those through the server after `World.wireMs`.
 */
export class World {
  /** One way between a page and the room server. */
  wireMs = 20;
  /** Whether new and open sockets get through. A socket that does not is not told. */
  serverUp = true;
  /** Whether what the browsers send each other directly gets through. */
  directUp = true;
  iceServers: IceServer[] = [{ urls: ['stun:stun.example'] }];
  /** What `POST /api/relay` does. 'refusing': the visitor has asked too often. */
  relayRoute: 'ok' | 'down' | 'refusing' = 'ok';
  /** When it was asked, in ms since 1970. */
  readonly relayAsked: number[] = [];
  /** What became of each socket ever opened. */
  readonly sockets: FakeSocket[] = [];
  readonly peers: FakePeer[] = [];
  /** Those that were for more than warming up. */
  get used(): FakePeer[] {
    return this.peers.filter((p) => p.channels.length > 0);
  }
  /** What a signal, on its way from a seat, turns into: usually just itself. */
  tap: (data: unknown, from: 0 | 1) => unknown[] = (data) => [data];
  /** The player with this token does not get through to the server; the other does. */
  cutOff: string | null = null;
  /** Why the next to join is refused. */
  refuseNext: 'full' | 'gone' | 'version' | null = null;
  seats: ({ token: string; socket: FakeSocket | null; hero: 0 | 1 | null; ready: boolean } | null)[] = [null, null];
  started = false;
  private tokens = 0;

  constructor() {
    const world = this;
    vi.stubGlobal('location', new URL('https://game.example/r/BCDFGH'));
    vi.stubGlobal('WebSocket', class extends FakeSocket {
      constructor(url: string) {
        super(world, String(url));
      }
    });
    vi.stubGlobal('RTCPeerConnection', class extends FakePeer {
      constructor(config: RTCConfiguration) {
        super(world, config);
      }
    });
    vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
      if (path !== '/api/relay' || init.method !== 'POST') throw new Error(`Unexpected: ${path}`);
      this.relayAsked.push(Date.now());
      if (this.relayRoute === 'down') throw new TypeError('Failed to fetch');
      if (this.relayRoute === 'refusing') return new Response(null, { status: 429 });
      const seat = parseSeatProof(String(init.body));
      if (!this.seats.some((s) => s?.socket && s.token === seat?.token)) return new Response(null, { status: 403 });
      return Response.json({ iceServers: this.iceServers });
    });
  }

  view(): Extract<ToClient, { t: 'room' }> {
    const seat = (s: World['seats'][number]): Seat =>
      s ? { taken: true, online: s.socket !== null, hero: s.hero, ready: s.ready } : { taken: false, online: false, hero: null, ready: false };
    return { t: 'room', seats: [seat(this.seats[0]), seat(this.seats[1])], started: this.started };
  }

  tellAll(): void {
    for (const seat of this.seats) seat?.socket?.hear(this.view());
  }

  /** Frees a seat, as the server does after 60 seconds or when the player leaves. */
  free(seat: 0 | 1): void {
    this.seats[seat] = null;
    this.started = false;
    this.tellAll();
  }

  /** What a page said to the server. */
  heard(socket: FakeSocket, m: ToServer): void {
    if (m.t === 'join') return this.join(socket, m.ifUnused && this.seats.some((s) => s?.socket && s.token === m.token) ? undefined : m.token);
    const seat = this.seats.findIndex((s) => s?.socket === socket);
    const player = this.seats[seat];
    if (!player) return;
    if (m.t === 'signal') {
      for (const data of this.tap(m.data, seat as 0 | 1)) this.seats[1 - seat]?.socket?.hear({ t: 'signal', data });
    } else if (m.t !== 'beat') {
      if (m.t === 'hero') player.hero = m.hero;
      if (m.t === 'ready') player.ready = m.ready;
      if (m.t === 'stop' && this.started) {
        this.started = false;
        for (const s of this.seats) if (s) s.ready = false;
      }
      this.started ||= this.seats.every((s) => s && s.ready && s.hero !== null);
      this.tellAll();
    }
  }

  gone(socket: FakeSocket, code: number): void {
    const seat = this.seats.findIndex((s) => s?.socket === socket) as 0 | 1;
    if (this.seats[seat]) {
      if (code === CLOSE.left) return this.free(seat);
      this.seats[seat].socket = null;
      this.tellAll();
    }
  }

  private join(socket: FakeSocket, token?: string): void {
    if (token !== undefined && token === this.cutOff) return socket.end(1006);
    let seat = this.seats.findIndex((s) => token !== undefined && s?.token === token);
    if (seat < 0) seat = this.seats.indexOf(null);
    const why = this.refuseNext ?? (seat < 0 ? 'full' : null);
    this.refuseNext = null;
    if (why) {
      socket.hear({ t: 'refused', why });
      return socket.end(CLOSE.refused);
    }
    const player = (this.seats[seat] ??= { token: `token ${++this.tokens}`, socket: null, hero: null, ready: false });
    const old = player.socket;
    player.socket = socket;
    old?.end(CLOSE.replaced);
    socket.hear({ t: 'joined', seat: seat as 0 | 1, token: player.token });
    this.tellAll();
  }
}

export class FakeSocket extends EventTarget {
  static readonly OPEN = 1;
  readonly openedAt = Date.now();
  readyState = 0;
  /** The code it was closed with by the page. */
  closedWith: number | null = null;
  readonly said: string[] = [];

  constructor(
    private readonly world: World,
    readonly url: string,
  ) {
    super();
    world.sockets.push(this);
    this.later(() => {
      if (this.readyState !== 0) return;
      this.readyState = 1;
      this.dispatchEvent(new Event('open'));
    });
  }

  /** One way through the internet, if it works when it begins and when it ends. */
  private later(then: () => void): void {
    if (!this.world.serverUp) return;
    setTimeout(() => this.world.serverUp && then(), this.world.wireMs);
  }

  send(text: string): void {
    if (this.readyState === 0) throw new Error('Still connecting');
    if (this.readyState !== 1) return;
    this.said.push(text);
    const m = parseToServer(text);
    if (!m) throw new Error(`Malformed: ${text}`);
    this.later(() => {
      if (text === BEAT) this.hear({ t: 'beat' });
      this.world.heard(this, m);
    });
  }

  close(code = 1005): void {
    if (this.readyState >= 2) return;
    this.closedWith = code;
    this.readyState = 2;
    this.later(() => {
      this.world.gone(this, code);
      this.later(() => this.closed(code));
    });
  }

  /** The server says something. */
  hear(m: ToClient): void {
    if (!parseToClient(JSON.stringify(m))) throw new Error(`Malformed: ${JSON.stringify(m)}`);
    this.later(() => this.readyState === 1 && this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(m) })));
  }

  /** The server, or a break in the line, ends it. */
  end(code: number): void {
    // The seat of a player who is asked to come back with another socket is kept as if nothing had happened.
    if (code !== CLOSE.renew) this.world.gone(this, code === CLOSE.left ? 1006 : code);
    this.later(() => this.closed(code));
  }

  private closed(code: number): void {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.dispatchEvent(Object.assign(new Event('close'), { code }));
  }
}

type Sdp = { peer: number; ice: number };

class FakeChannel extends EventTarget {
  readyState = 'connecting';
  bufferedAmount = 0;
  binaryType = 'blob';

  constructor(
    private readonly peer: FakePeer,
    readonly init: RTCDataChannelInit,
  ) {
    super();
  }

  send(bytes: Uint8Array): void {
    if (this.readyState !== 'open') throw new Error('Not open');
    const { partner } = this.peer;
    if (!partner || !this.peer.gets(partner)) return;
    const data = bytes.slice().buffer;
    void Promise.resolve().then(() => partner.channels[this.init.id!]?.hear(data));
  }

  hear(data: unknown): void {
    if (this.readyState === 'open') this.dispatchEvent(new MessageEvent('message', { data }));
  }

  become(state: 'open' | 'closed'): void {
    if (this.readyState === state || this.readyState === 'closed') return;
    this.readyState = state;
    this.dispatchEvent(new Event(state === 'open' ? 'open' : 'close'));
  }
}

export class FakePeer extends EventTarget {
  readonly number: number;
  readonly channels: FakeChannel[] = [];
  signalingState = 'stable';
  connectionState = 'new';
  localDescription: { type: string; sdp: string } | null = null;
  private ice = 0;
  private local: Sdp | null = null;
  private remote: Sdp | null = null;
  /** Whether there is a way to the partner. It is found when the latest descriptions of both fit. */
  private hasWay = false;

  constructor(
    private readonly world: World,
    public config: RTCConfiguration,
  ) {
    super();
    this.number = world.peers.length;
    world.peers.push(this);
  }

  createDataChannel(_: string, init: RTCDataChannelInit): FakeChannel {
    return (this.channels[init.id!] = new FakeChannel(this, init));
  }

  setConfiguration(config: RTCConfiguration): void {
    this.config = config;
  }

  async createOffer({ iceRestart = false } = {}) {
    if (iceRestart || this.ice === 0) this.ice++;
    return { type: 'offer', sdp: JSON.stringify({ peer: this.number, ice: this.ice } satisfies Sdp) };
  }

  async setLocalDescription(given?: { type: string; sdp: string }): Promise<void> {
    if (this.signalingState === 'closed') throw new Error('Closed');
    if (!given && this.signalingState === 'have-remote-offer') {
      this.ice++;
      given = { type: 'answer', sdp: JSON.stringify({ peer: this.number, ice: this.ice } satisfies Sdp) };
    }
    given ??= await this.createOffer();
    this.local = JSON.parse(given.sdp) as Sdp;
    this.localDescription = given;
    this.signalingState = given.type === 'offer' ? 'have-local-offer' : 'stable';
    this.dispatchEvent(Object.assign(new Event('icecandidate'), { candidate: { toJSON: () => ({ candidate: `from ${this.number}` }) } }));
    this.meet();
  }

  async setRemoteDescription({ type, sdp }: { type: string; sdp: string }): Promise<void> {
    if (type === 'answer' ? this.signalingState !== 'have-local-offer' : this.signalingState !== 'stable') throw new Error(`Not now: ${type}`);
    this.remote = JSON.parse(sdp) as Sdp;
    this.signalingState = type === 'offer' ? 'have-remote-offer' : 'stable';
    this.meet();
  }

  async addIceCandidate(): Promise<void> {
    if (!this.remote) throw new Error('No remote description');
  }

  close(): void {
    if (this.signalingState === 'closed') return;
    const { partner } = this;
    this.signalingState = 'closed';
    for (const channel of this.channels) channel.readyState = 'closed';
    if (partner && this.world.directUp) for (const channel of partner.channels) channel.become('closed');
  }

  get partner(): FakePeer | null {
    const other = this.remote ? this.world.peers[this.remote.peer] : undefined;
    return other?.remote?.peer === this.number ? other : null;
  }

  /** Whether what this one sends gets to the other. */
  gets(other: FakePeer): boolean {
    return this.world.directUp && this.hasWay && other.signalingState !== 'closed';
  }

  /** From now on nothing that this one sends arrives, until both ends agree on a new way with an ICE restart. */
  loseWay(): void {
    this.hasWay = false;
  }

  /** Connects the two once each has the other's latest description. */
  private meet(): void {
    const { partner } = this;
    const fits = partner && partner.remote!.ice === this.local?.ice && this.remote!.ice === partner.local?.ice;
    if (!fits || !this.world.directUp || [this, partner].some((p) => p.signalingState !== 'stable')) return;
    this.hasWay = partner.hasWay = true;
    setTimeout(() => {
      for (const peer of [this, partner]) if (peer.signalingState !== 'closed') for (const channel of peer.channels) channel.become('open');
    }, 50);
  }
}

const storageOf = (kept: Map<string, string>) => ({
  getItem: (key: string) => kept.get(key) ?? null,
  setItem: (key: string, value: string) => void kept.set(key, value),
  removeItem: (key: string) => void kept.delete(key),
  key: (i: number) => [...kept.keys()][i] ?? null,
  get length() {
    return kept.size;
  },
});

/** One tab: what it keeps outlives a reload. What `browser` keeps, all its tabs have. */
export class Tab {
  readonly kept = new Map<string, string>();
  readonly storage = storageOf(this.kept);

  constructor(readonly browser = new Map<string, string>()) {}

  /** Runs `make` as a script of this tab. */
  open<T>(make: () => T): T {
    vi.stubGlobal('sessionStorage', this.storage);
    vi.stubGlobal('localStorage', storageOf(this.browser));
    return make();
  }
}
