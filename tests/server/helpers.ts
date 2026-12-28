import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll } from 'vitest';
import { createTestHarness, experimental_readRawConfig } from 'wrangler';
import { parseToClient, type ToClient, type ToServer } from '../../server/protocol';

// As `npm run online` has it: nothing is sent anywhere.
process.loadEnvFile(fileURLToPath(new URL('../../server/local.env', import.meta.url).href));

type RoomNamespace = { getByName(name: string): { fetch(url: string): Promise<{ json(): Promise<unknown> }> } };

/** The server that routes.ts tests: set by the test file, before it imports that. */
export let server: TestServer;
export async function testRoutes(it: TestServer): Promise<void> {
  server = it;
  beforeAll(() => it.start(), 60_000);
  afterAll(() => it.close());
  await import('./routes');
}

/** The page's files as a build has them, with the real headers. */
export function makePage(): string {
  const page = mkdtempSync(join(tmpdir(), 'strange-turn-page-'));
  for (const files of ['page', '../../public']) cpSync(file(files), page, { recursive: true });
  return page;
}

const file = (path: string) => fileURLToPath(new URL(path, import.meta.url).href);

/** A room server with a page that needs no build, and rooms whose clock a test can move. */
export abstract class TestServer {
  abstract readonly kind: 'cloudflare' | 'vercel';
  /** How many there are of it. */
  readonly copies: number = 1;
  /** The header with the visitor's address. */
  abstract readonly addressHeader: string;
  url!: URL;
  private visitors = 0;

  abstract start(): Promise<void>;
  /** To be called even if it did not start. */
  abstract close(): Promise<void>;
  abstract logs(): unknown[];
  /** Lets time pass in one room, and the room do what is due. */
  abstract later(code: string, ms: number): Promise<void>;
  /** Stops one room's clock: all that follows happens in the same millisecond. */
  abstract stopClock(code: string): Promise<void>;
  abstract stored(code: string): Promise<Stored>;
  /** Takes the room out of memory. Its sockets stay open, or are cut off without the room hearing of it. */
  abstract forget(code: string, webSockets: 'hibernate' | 'close'): Promise<void>;

  fetch(path: string, init?: RequestInit): Promise<Response> {
    return fetch(new URL(path, this.url), init);
  }

  /** Each call is another visitor, as one alone may not make many rooms. */
  async createRoom(address = `203.0.113.${++this.visitors}`): Promise<string> {
    const answer = await this.fetch('/api/rooms', {
      method: 'POST',
      headers: { Origin: this.url.origin, [this.addressHeader]: address },
    });
    if (!answer.ok) throw new Error(`No room: ${answer.status}`);
    return ((await answer.json()) as { code: string }).code;
  }

  open(code: string): Promise<Player> {
    return Player.open(this.url, code);
  }

  /**
   * A socket without a seat. What it says is not heeded, but wrangler's server takes 10 seconds to end a socket that
   * never said anything.
   */
  async openAndSpeak(code: string): Promise<Player> {
    const player = await this.open(code);
    player.send({ t: 'ready', ready: true });
    return player;
  }

  /** Opens the socket and joins. */
  async join(code: string, token?: string, version = '1', ifUnused?: true): Promise<Player> {
    const player = await this.open(code);
    player.send({ t: 'join', version, token, ifUnused });
    return player;
  }

  /** Asks for the relay as a player's page does. Each call is another visitor, unless it says which. */
  relay(seat: unknown, headers: Record<string, string> = {}): Promise<Response> {
    return this.fetch('/api/relay', {
      method: 'POST',
      headers: { Origin: this.url.origin, [this.addressHeader]: `203.0.114.${++this.visitors}`, ...headers },
      body: typeof seat === 'string' ? seat : JSON.stringify(seat),
    });
  }

  /** What answers a request to open a socket, by its status. */
  knock(path: string, headers: Record<string, string>): Promise<number> {
    return new Promise((resolve, reject) => {
      const asked = request(new URL(path, this.url).href, {
        headers: {
          Connection: 'Upgrade',
          Upgrade: 'websocket',
          'Sec-WebSocket-Version': '13',
          'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ==',
          ...headers,
        },
      });
      asked.on('response', (answer) => (answer.resume(), resolve(answer.statusCode!)));
      asked.on('upgrade', (answer, socket) => (socket.destroy(), resolve(answer.statusCode!)));
      asked.on('error', reject);
      asked.end();
    });
  }
}

type Stored = {
  entries: [string, unknown][];
  alarm: number | null;
  /** How often the room was woken for a message, and by its alarm. */
  messages: number;
  alarms: number;
};

/** Cloudflare's, with its own settings. */
export class RoomServer extends TestServer {
  readonly kind = 'cloudflare';
  readonly addressHeader = 'CF-Connecting-IP';
  private readonly harness: ReturnType<typeof createTestHarness>;
  private readonly page = makePage();
  private rooms?: Promise<RoomNamespace>;

  constructor(main = 'worker.ts') {
    super();
    const { rawConfig } = experimental_readRawConfig({ config: file('../../wrangler.jsonc') });
    const { env: _, ...config } = rawConfig;
    this.harness = createTestHarness({
      workers: [{ config: { ...config, main: file(main), assets: { ...config.assets, directory: this.page } } }],
      // Not the project's folder, where .dev.vars may have real keys.
      root: file('.'),
    });
  }

  async start(): Promise<void> {
    this.url = (await this.harness.listen()).url;
  }

  async close(): Promise<void> {
    await this.harness.close();
    rmSync(this.page, { recursive: true, force: true, maxRetries: 10 });
  }

  logs() {
    return this.harness.getLogs();
  }

  async later(code: string, ms: number): Promise<void> {
    await this.test(code, `later?ms=${ms}`);
  }

  async stopClock(code: string): Promise<void> {
    await this.test(code, 'still');
  }

  async stored(code: string) {
    return (await (await this.test(code, 'stored')).json()) as Stored;
  }

  forget(code: string, webSockets: 'hibernate' | 'close'): Promise<void> {
    return this.harness.getWorker().evictDurableObject('ROOMS', { name: code, webSockets });
  }

  private async test(code: string, what: string) {
    this.rooms ??= this.harness
      .getWorker<{ ROOMS: RoomNamespace }>()
      .getEnv()
      .then((env) => env.ROOMS);
    return (await this.rooms).getByName(code).fetch(`http://room/test/${what}`);
  }
}

/** A browser's side of the socket. */
export class Player {
  readonly closed: Promise<number>;
  /** Everything heard so far. */
  readonly heard: ToClient[] = [];
  /** Does not answer when asked whether it is there. */
  isAsleep = false;
  private read = 0;
  private wake = () => {};
  private readonly socket: WebSocket;

  private constructor(socket: WebSocket) {
    this.socket = socket;
    socket.addEventListener('message', (e) => {
      const m = parseToClient(String(e.data));
      if (!m) throw new Error(`Not a message: ${e.data}`);
      this.heard.push(m);
      if (m.t === 'there' && !this.isAsleep) this.send({ t: 'here' });
      this.wake();
    });
    this.closed = new Promise((resolve) => socket.addEventListener('close', (e) => resolve(e.code)));
  }

  static async open(url: URL, code: string): Promise<Player> {
    // Node's own WebSocket, which can say where it comes from, as a browser does.
    const Socket = WebSocket as unknown as new (url: string, init: { headers: Record<string, string> }) => WebSocket;
    const socket = new Socket(`ws://${url.host}/api/rooms/${code}/socket`, { headers: { Origin: url.origin } });
    const player = new Player(socket);
    await new Promise<void>((resolve, reject) => {
      socket.addEventListener('open', () => resolve());
      socket.addEventListener('error', () => reject(new Error('The socket did not open')));
    });
    return player;
  }

  send(m: ToServer): void {
    this.sendRaw(JSON.stringify(m));
  }

  sendRaw(data: string | Uint8Array<ArrayBuffer>): void {
    this.socket.send(data);
  }

  close(code?: number): void {
    this.socket.close(code);
  }

  /** The next message of this kind that fits, passing over others. */
  async next<T extends ToClient['t']>(t: T, fits: (m: Extract<ToClient, { t: T }>) => boolean = () => true) {
    for (;;) {
      while (this.read < this.heard.length) {
        const m = this.heard[this.read++] as Extract<ToClient, { t: T }>;
        if (m.t === t && fits(m)) return m;
      }
      await new Promise<void>((resolve, reject) => {
        const tired = setTimeout(() => reject(new Error(`No ${t} that fits. Heard: ${JSON.stringify(this.heard)}`)), 3000);
        this.wake = () => (clearTimeout(tired), resolve());
      });
    }
  }
}
