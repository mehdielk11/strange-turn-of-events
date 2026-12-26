import { request } from 'node:http';
import { fileURLToPath } from 'node:url';
import { createTestHarness, experimental_readRawConfig } from 'wrangler';
import { parseToClient, type ToClient, type ToServer } from '../../server/protocol';

// As `npm run online` has it: nothing is sent anywhere.
process.loadEnvFile(fileURLToPath(new URL('../../server/local.env', import.meta.url).href));

export type Server = Awaited<ReturnType<typeof startServer>>;
type RoomNamespace = { getByName(name: string): { fetch(url: string): Promise<{ json(): Promise<unknown> }> } };

/** The room server with its own settings, but with a page that needs no build, and rooms whose clock a test can move. */
export async function startServer() {
  const file = (path: string) => fileURLToPath(new URL(path, import.meta.url).href);
  const { rawConfig } = experimental_readRawConfig({ config: file('../../wrangler.jsonc') });
  const { env: _, ...config } = rawConfig;
  const harness = createTestHarness({
    workers: [{ config: { ...config, main: file('worker.ts'), assets: { ...config.assets, directory: file('page') } } }],
    // Not the project's folder, where .dev.vars may have real keys.
    root: file('.'),
  });
  const { url } = await harness.listen();
  const rooms = async () => (await harness.getWorker<{ ROOMS: RoomNamespace }>().getEnv()).ROOMS;
  let visitors = 0;

  return {
    url,
    close: () => harness.close(),
    logs: () => harness.getLogs(),
    fetch: (path: string, init?: RequestInit) => fetch(new URL(path, url), init),
    /** Each call is another visitor, as one alone may not make many rooms. */
    async createRoom(address = `203.0.113.${++visitors}`): Promise<string> {
      const answer = await fetch(new URL('/api/rooms', url), {
        method: 'POST',
        headers: { Origin: url.origin, 'CF-Connecting-IP': address },
      });
      if (!answer.ok) throw new Error(`No room: ${answer.status}`);
      return ((await answer.json()) as { code: string }).code;
    },
    open: (code: string) => Player.open(url, code),
    /** Opens the socket and joins. */
    async join(code: string, token?: string, version = '1'): Promise<Player> {
      const player = await Player.open(url, code);
      player.send({ t: 'join', version, token });
      return player;
    },
    /** What answers a request to open a socket, by its status. */
    knock: (path: string, headers: Record<string, string>) =>
      new Promise<number>((resolve, reject) => {
        const asked = request(new URL(path, url).href, {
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
      }),
    /** Lets time pass in one room. */
    later: async (code: string, ms: number) => void (await (await rooms()).getByName(code).fetch(`http://room/test/later?ms=${ms}`)),
    stored: async (code: string) =>
      (await (await rooms()).getByName(code).fetch('http://room/test/stored')).json() as Promise<{
        entries: [string, unknown][];
        alarm: number | null;
      }>,
    /** Takes the room out of memory. Its sockets stay open, or are cut off without the room hearing of it. */
    forget: (code: string, webSockets: 'hibernate' | 'close') =>
      harness.getWorker().evictDurableObject('ROOMS', { name: code, webSockets }),
  };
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
