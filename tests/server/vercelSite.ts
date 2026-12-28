import { readFileSync, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { Socket } from 'node:net';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Store } from '../../server/vercel/store.ts';

// Stands in for Vercel on this computer. Runs in Node as it is, so all it imports is named with its ending.

/** A store that several copies of the server in one process share. */
export class MemoryStore implements Store {
  private readonly rooms = new Map<string, { text: string; until: number }>();
  private readonly counts = new Map<string, { times: number; until: number }>();
  private readonly listeners = new Map<string, Set<(text: string) => void>>();
  private readonly now: (code: string) => number;

  constructor(now: (code: string) => number = () => Date.now()) {
    this.now = now;
  }

  async read(code: string): Promise<string | null> {
    const room = this.rooms.get(code);
    return room && room.until > this.now(code) ? room.text : null;
  }

  async create(code: string, text: string, lastsMs: number): Promise<boolean> {
    if ((await this.read(code)) !== null) return false;
    this.rooms.set(code, { text, until: this.now(code) + lastsMs });
    return true;
  }

  async replace(code: string, old: string, text: string | null, lastsMs: number): Promise<boolean> {
    // Nothing may come between the look and the change.
    const room = this.rooms.get(code);
    if (room?.text !== old || room.until <= this.now(code)) return false;
    if (text === null) this.rooms.delete(code);
    else this.rooms.set(code, { text, until: this.now(code) + lastsMs });
    return true;
  }

  async publish(code: string, text: string): Promise<void> {
    for (const hear of this.listeners.get(code) ?? []) queueMicrotask(() => hear(text));
  }

  async listen(code: string, hear: (text: string) => void): Promise<() => void> {
    const all = this.listeners.get(code) ?? new Set();
    this.listeners.set(code, all.add(hear));
    return () => void all.delete(hear);
  }

  async count(what: string, forMs: number): Promise<number> {
    const known = this.counts.get(what);
    const count = known && known.until > Date.now() ? known : { times: 0, until: Date.now() + forMs };
    this.counts.set(what, count);
    return ++count.times;
  }
}

type Rules = {
  rewrites: { source: string; destination: string }[];
  headers: { source: string; headers: { key: string; value: string }[] }[];
};
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm',
};

/**
 * The site: the files of a built page by the rules of vercel.json, and all under /api from `apis`, by turns, as Vercel
 * promises nobody the same copy twice.
 */
export function serveSite(page: string, apis: Server[]): { server: Server; close(): Promise<void> } {
  const rules = JSON.parse(readFileSync(fileURLToPath(new URL('../../vercel.json', import.meta.url).href), 'utf8').toString()) as Rules;
  // The sources in vercel.json are written so that they mean the same as a regular expression.
  const fits = (source: string, path: string) => new RegExp(`^${source}$`).test(path);
  let turn = 0;
  const next = () => apis[turn++ % apis.length];
  const server = createServer((request, response) => {
    const path = request.url!.replace(/\?.*$/, '');
    if (/^\/api(\/|$)/.test(path)) return void next().emit('request', request, response);
    for (const rule of rules.headers) {
      if (fits(rule.source, path)) for (const { key, value } of rule.headers) response.setHeader(key, value);
    }
    const isFile = (name: string) => !name.includes('..') && (statSync(join(page, name), { throwIfNoEntry: false })?.isFile() ?? false);
    const name = isFile(path) ? path : rules.rewrites.find(({ source }) => fits(source, path))?.destination;
    if (!name) return void response.writeHead(404).end();
    response.setHeader('Content-Type', TYPES[extname(name)] ?? 'application/octet-stream');
    response.end(readFileSync(join(page, name)));
  });
  server.on('upgrade', (request, socket, head) => next().emit('upgrade', request, socket, head));
  const open = new Set<Socket>();
  server.on('connection', (socket: Socket) => {
    open.add(socket);
    socket.on('close', () => open.delete(socket));
  });
  const close = () =>
    new Promise<void>((resolve) => {
      server.close(() => resolve());
      for (const socket of open) socket.destroy();
    });
  return { server, close };
}
