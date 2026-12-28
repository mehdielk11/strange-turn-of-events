import { createHmac } from 'node:crypto';
import { Redis } from 'ioredis';

/**
 * What the copies of the server share. Vercel runs as many as it likes, and two friends may be on different ones. Each
 * room is one text, under its code.
 */
export interface Store {
  read(code: string): Promise<string | null>;
  /** Returns false if there is such a room already. */
  create(code: string, text: string, lastsMs: number): Promise<boolean>;
  /** Null erases the room. Changes nothing and returns false if the room is no longer as it was in `old`. */
  replace(code: string, old: string, text: string | null, lastsMs: number): Promise<boolean>;
  /** Tells all copies that listen to this room, this one among them. */
  publish(code: string, text: string): Promise<void>;
  /** Resolves once nothing more is missed. What it returns stops the listening. */
  listen(code: string, hear: (text: string) => void): Promise<() => void>;
  /** Counts one more of `what`, and returns how many there were since the first, which is forgotten after `forMs`. */
  count(what: string, forMs: number): Promise<number>;
}

/** Redis lets nothing come between the lines of a script. */
const REPLACE = `
if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end
if ARGV[2] == '' then redis.call('DEL', KEYS[1]) else redis.call('SET', KEYS[1], ARGV[2], 'PX', ARGV[3]) end
return 1`;

const nameOf = (code: string) => `room:${code}`;

export class RedisStore implements Store {
  private readonly url: string | undefined;
  private connections: { ask: Redis; hear: Redis } | undefined;
  private readonly listeners = new Map<string, Set<(text: string) => void>>();

  /** Connects at the first question. Without a `url` every question fails, but the server runs and can say why. */
  constructor(url: string | undefined) {
    this.url = url;
  }

  private get redis() {
    if (this.connections) return this.connections;
    if (!this.url) throw new Error('There is no store for the rooms: REDIS_URL is not set. See docs/vercel.md');
    // A question that gets no answer is to fail while the player still waits.
    const opts = { maxRetriesPerRequest: 2, connectTimeout: 5000 };
    const [ask, hear] = [new Redis(this.url, opts), new Redis(this.url, opts)];
    // The question that failed says so itself.
    for (const redis of [ask, hear]) redis.on('error', () => {});
    hear.on('message', (name: string, text: string) => this.listeners.get(name)?.forEach((tell) => tell(text)));
    return (this.connections = { ask, hear });
  }

  async read(code: string): Promise<string | null> {
    return this.redis.ask.get(nameOf(code));
  }

  async create(code: string, text: string, lastsMs: number): Promise<boolean> {
    return (await this.redis.ask.set(nameOf(code), text, 'PX', lastsMs, 'NX')) === 'OK';
  }

  async replace(code: string, old: string, text: string | null, lastsMs: number): Promise<boolean> {
    return (await this.redis.ask.eval(REPLACE, 1, nameOf(code), old, text ?? '', lastsMs)) === 1;
  }

  async publish(code: string, text: string): Promise<void> {
    await this.redis.ask.publish(nameOf(code), text);
  }

  async listen(code: string, hear: (text: string) => void): Promise<() => void> {
    const name = nameOf(code);
    const all = this.listeners.get(name) ?? new Set();
    this.listeners.set(name, all.add(hear));
    const stop = () => {
      all.delete(hear);
      if (all.size > 0 || this.listeners.get(name) !== all) return;
      this.listeners.delete(name);
      this.connections?.hear.unsubscribe(name).catch(() => {});
    };
    try {
      await this.redis.hear.subscribe(name);
    } catch (error) {
      stop();
      throw error;
    }
    return stop;
  }

  async count(what: string, forMs: number): Promise<number> {
    // `what` has a visitor's address in it, which is nobody's business, not even that of who can look into the store.
    const name = `count:${createHmac('sha256', this.url ?? '').update(what).digest('hex')}`;
    const answers = await this.redis.ask.multi().set(name, 0, 'PX', forMs, 'NX').incr(name).exec();
    const [error, times] = answers![1];
    if (error) throw error;
    return times as number;
  }

  close(): void {
    this.connections?.ask.disconnect();
    this.connections?.hear.disconnect();
  }
}
