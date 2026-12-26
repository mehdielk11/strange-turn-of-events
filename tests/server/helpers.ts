import { request } from 'node:http';
import { fileURLToPath } from 'node:url';
import { createTestHarness, experimental_readRawConfig } from 'wrangler';
import { parseToClient, type ToClient, type ToServer } from '../../server/protocol';

// As `npm run online` has it: nothing is sent anywhere.
process.loadEnvFile(fileURLToPath(new URL('../../server/local.env', import.meta.url).href));

type RoomNamespace = { getByName(name: string): { fetch(url: string): Promise<{ json(): Promise<unknown> }> } };

/** The room server with its own settings, but with a page that needs no build, and rooms whose clock a test can move. */
export class RoomServer {
  url!: URL;
  private readonly harness: ReturnType<typeof createTestHarness>;
  private visitors = 0;
  private rooms?: Promise<RoomNamespace>;

  constructor(main = 'worker.ts') {
    const file = (path: string) => fileURLToPath(new URL(path, import.meta.url).href);
    const { rawConfig } = experimental_readRawConfig({ config: file('../../wrangler.jsonc') });
    const { env: _, ...config } = rawConfig;
    this.harness = createTestHarness({
      workers: [{ config: { ...config, main: file(main), assets: { ...config.assets, directory: file('page') } } }],
      // Not the project's folder, where .dev.vars may have real keys.
      root: file('.'),
    });
  }

  async start(): Promise<void> {
    this.url = (await this.harness.listen()).url;
  }

  /** To be called even if it did not start. */
  close(): Promise<void> {
    return this.harness.close();
  }

  logs() {
    return this.harness.getLogs();
  }

  fetch(path: string, init?: RequestInit): Promise<Response> {
    return fetch(new URL(path, this.url), init);
  }

  /** Each call is another visitor, as one alone may not make many rooms. */
  async createRoom(address = `203.0.113.${++this.visitors}`): Promise<string> {
    const answer = await this.fetch('/api/rooms', {
      method: 'POST',
      headers: { Origin: this.url.origin, 'CF-Connecting-IP': address },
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
  async join(code: string, token?: string, version = '1'): Promise<Player> {
    const player = await this.open(code);
    player.send({ t: 'join', version, token });
    return player;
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

  /** Lets time pass in one room, and the room do what is due. */
  async later(code: string, ms: number): Promise<void> {
    await this.test(code, `later?ms=${ms}`);
  }

  /** Stops one room's clock: all that follows happens in the same millisecond. */
  async stopClock(code: string): Promise<void> {
    await this.test(code, 'still');
  }

  async stored(code: string) {
    return (await (await this.test(code, 'stored')).json()) as {
      entries: [string, unknown][];
      alarm: number | null;
      /** How often the room was woken for a message, and by its alarm. */
      messages: number;
      alarms: number;
    };
  }

  /** Takes the room out of memory. Its sockets stay open, or are cut off without the room hearing of it. */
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
  private read = 0;
  private wake = () => {};
  private readonly socket: WebSocket;

  private constructor(socket: WebSocket) {
    this.socket = socket;
    socket.addEventListener('message', (e) => {
      const m = parseToClient(String(e.data));
      if (!m) throw new Error(`Not a message: ${e.data}`);
      this.heard.push(m);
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
