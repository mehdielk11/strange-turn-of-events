import { rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { vi } from 'vitest';
import { Hub } from '../../server/vercel/hub';
import { makeServer } from '../../server/vercel/server';
import type { Store } from '../../server/vercel/store';
import { makePage, TestServer } from './helpers';
import { MemoryStore, serveSite } from './vercelSite';

/** The server as on Vercel, as often as wanted: each new socket comes to the next copy. */
export class VercelServer extends TestServer {
  readonly kind = 'vercel';
  readonly addressHeader = 'X-Real-IP';
  override readonly copies: number;
  readonly hubs: Hub[];
  private readonly page = makePage();
  private readonly site: ReturnType<typeof serveSite>;
  private readonly clocks = new Map<string, { ahead: number; still?: number }>();
  private readonly complaints = vi.spyOn(console, 'error');

  constructor(copies: number, opts: { store?: Store; renewAfter?: number } = {}) {
    super();
    this.copies = copies;
    const now = (code: string) => {
      const clock = this.clocks.get(code);
      return clock?.still ?? Date.now() + (clock?.ahead ?? 0);
    };
    const store = opts.store ?? new MemoryStore(now);
    this.hubs = Array.from({ length: copies }, () => new Hub(store, { now, renewAfter: opts.renewAfter }));
    this.site = serveSite(this.page, this.hubs.map((hub) => makeServer(store, hub)));
  }

  async start(): Promise<void> {
    await new Promise<void>((resolve) => this.site.server.listen(0, '127.0.0.1', resolve));
    this.url = new URL(`http://127.0.0.1:${(this.site.server.address() as AddressInfo).port}`);
  }

  async close(): Promise<void> {
    await this.site.close();
    rmSync(this.page, { recursive: true, force: true, maxRetries: 10 });
  }

  logs() {
    return this.complaints.mock.calls;
  }

  async later(code: string, ms: number): Promise<void> {
    this.clocks.set(code, { ahead: (this.clocks.get(code)?.ahead ?? 0) + ms });
    for (const hub of this.hubs) await hub.lookAround();
  }

  async stopClock(code: string): Promise<void> {
    this.clocks.set(code, { ahead: 0, still: Date.now() });
  }

  async stored(code: string) {
    const doc = await this.hubs[0].look(code);
    const entries: [string, unknown][] = doc ? [['room', { ...doc.state, at: doc.at, seen: doc.seen }]] : [];
    return { entries, alarm: null, messages: 0, alarms: 0 };
  }

  forget(): Promise<void> {
    throw new Error('Only for Cloudflare');
  }
}
