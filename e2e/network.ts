import { createSocket, type Socket } from 'node:dgram';
import type { Page, WebSocketRoute } from '@playwright/test';

const HERE = '127.0.0.1';

/**
 * A network between two pages that can be cut. Playwright's own offline mode does not touch direct connections.
 *
 * It takes a place between each page and the room server, and in the introductions that pass by it replaces the
 * address of each browser with one of its own. So the browsers never learn each other's address, and every packet
 * between them goes through here.
 */
export class Network {
  /** Packets that were passed on, and those that came and were thrown away. */
  passed = 0;
  dropped = 0;
  /** How much longer each packet between the pages takes, in ms. */
  delayMs = 0;
  /** How many of a hundred packets between the pages get lost. */
  lossPercent = 0;
  /** Who is cut off: everybody, or one page's computer. */
  private isCut: boolean | Page = false;
  private serverIsDown = false;
  /** Both ends of each page's socket to the room server. */
  private readonly rooms = new Map<Page, WebSocketRoute[]>();
  /** By the port of the browser that each stands for. */
  private readonly standIns = new Map<number, Promise<Socket>>();
  private readonly blocked = new Set<number>();

  /** To be called before a page is loaded. */
  async join(page: Page): Promise<void> {
    await page.routeWebSocket(/\/socket$/, (route) => {
      // Without a network the page's socket gets no answer from anyone.
      if (this.isOff(page)) return;
      if (this.serverIsDown) return void route.close();
      const server = route.connectToServer();
      this.rooms.set(page, [route, server]);
      let last = Promise.resolve();
      route.onMessage((text) => {
        last = last.then(async () => {
          if (!this.isOff(page)) await this.passOn(String(text), server);
        });
      });
      server.onMessage((text) => {
        if (!this.isOff(page)) route.send(text);
      });
    });
  }

  /** From now on nothing gets through, neither between the pages nor to the server. Nobody is told. The others of a page still reach the server. */
  cut(page?: Page): void {
    this.isCut = page ?? true;
  }

  private isOff(page: Page): boolean {
    return this.isCut === true || this.isCut === page;
  }

  mend(): void {
    this.isCut = false;
  }

  /** Closes the pages' sockets to the room server, and any new ones until it is up again. The way between them stays. */
  async takeServerDown(): Promise<void> {
    this.serverIsDown = true;
    for (const socket of [...this.rooms.values()].flat()) await socket.close();
    this.rooms.clear();
  }

  bringServerUp(): void {
    this.serverIsDown = false;
  }

  /** What the browsers know of each other is worth nothing any more, as when a laptop moves to another wifi. */
  moveOn(): void {
    for (const port of this.standIns.keys()) this.blocked.add(port);
  }

  async close(): Promise<void> {
    for (const socket of this.standIns.values()) (await socket).close();
  }

  private async passOn(text: string, server: WebSocketRoute): Promise<void> {
    const m = JSON.parse(text);
    const signal = m.t === 'signal' ? m.data.signal : undefined;
    if (signal?.sdp) {
      const lines: string[] = signal.sdp.split('\r\n');
      const changed = await Promise.all(lines.map((line) => (line.startsWith('a=candidate:') ? this.disguise(line) : line)));
      signal.sdp = changed.filter((line) => line !== null).join('\r\n');
    } else if (signal?.candidate) {
      signal.candidate.candidate = await this.disguise(signal.candidate.candidate);
      if (signal.candidate.candidate === null) return;
    }
    server.send(JSON.stringify(m));
  }

  /** An address as it is written in introductions, with a port of ours in place of the browser's. Null for any other way. */
  private async disguise(candidate: string): Promise<string | null> {
    const words = candidate.split(' ');
    const [, , protocol, , address, port, , type] = words;
    if (protocol !== 'udp' || address !== HERE || type !== 'host') return null;
    words[5] = String((await this.standIn(Number(port))).address().port);
    return words.join(' ');
  }

  /** A socket that passes on what it gets to a browser's port. What it gets comes from the other browser. */
  private standIn(port: number): Promise<Socket> {
    let socket = this.standIns.get(port);
    if (!socket) {
      const s = createSocket('udp4');
      // A port that a browser has closed answers with an error.
      s.on('error', () => {});
      s.on('message', (packet, from) => {
        const isLost = Math.random() * 100 < this.lossPercent;
        if (isLost || this.isCut || this.blocked.has(port) || this.blocked.has(from.port)) return void this.dropped++;
        this.passed++;
        // From the one that stands for the sender, as that is whom the other browser knows.
        const send = () => void this.standIn(from.port).then((sender) => sender.send(packet, port, HERE)).catch(() => {});
        if (this.delayMs > 0) setTimeout(send, this.delayMs);
        else send();
      });
      socket = new Promise((resolve) => s.bind(0, HERE, () => resolve(s)));
      this.standIns.set(port, socket);
    }
    return socket;
  }
}
