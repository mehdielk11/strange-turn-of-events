import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { WebSocketServer } from 'ws';
import { MAX_MESSAGE_BYTES, parseSeatProof } from '../protocol.ts';
import { iceServers } from '../relay.ts';
import { isOwn, MINUTE, networkOf, newCode, PER_MINUTE, type Counted } from '../site.ts';
import { Hub } from './hub.ts';
import { RedisStore, type Store } from './store.ts';

const SOCKET = /^\/api\/rooms\/([^/]*)\/socket$/;
const MAX_BODY_BYTES = 1000;

/** Vercel sets this header itself, whatever the visitor sends. */
const visitorOf = (request: IncomingMessage) => String(request.headers['x-real-ip'] ?? '');

/** The room server as Vercel wants it. Each file in /api is one, with rooms that all of them share. */
export function vercelServer(): Server {
  const store = new RedisStore(process.env.REDIS_URL ?? process.env.KV_URL);
  return makeServer(store, new Hub(store));
}

/** Answers all that is under /api, as server/index.ts does on Cloudflare. */
export function makeServer(store: Store, hub: Hub, addressOf = visitorOf): Server {
  const server = createServer((request, response) => {
    answer(request, response).catch((error: unknown) => {
      console.error('Rooms:', error instanceof Error ? error.message : 'something went wrong');
      if (!response.headersSent) say(response, 503);
    });
  });
  const sockets = new WebSocketServer({
    server,
    // More than is allowed: whoever sends too much is to be told so.
    maxPayload: 4 * MAX_MESSAGE_BYTES,
    verifyClient: ({ req }, done) => {
      if (!SOCKET.test(pathOf(req))) return done(false, 404);
      done(isFromHere(req), 403);
    },
  });
  sockets.on('connection', (socket, request) => hub.open(socket, SOCKET.exec(pathOf(request))![1]));

  async function answer(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const path = pathOf(request);
    if (SOCKET.test(path)) return say(response, 426);
    if (path !== '/api/rooms' && path !== '/api/relay') return say(response, 404);
    if (request.method !== 'POST') return say(response, 405);
    if (!isFromHere(request)) return say(response, 403);
    return path === '/api/rooms' ? createRoom(request, response) : relay(request, response);
  }

  async function createRoom(request: IncomingMessage, response: ServerResponse): Promise<void> {
    // If the counting fails, there is no limit: better than no rooms.
    if (await isTooMuch(request, 'rooms').catch(() => false)) return say(response, 429);
    for (let tries = 0; tries < 5; tries++) {
      const code = newCode();
      if (await hub.create(code)) return say(response, 200, { code });
    }
    say(response, 503);
  }

  /** A relay may cost money, so only a player with a seat gets to use it, and only so often. */
  async function relay(request: IncomingMessage, response: ServerResponse): Promise<void> {
    // Counted before anything else, so that nobody can try out tokens. Without counting there is no relay.
    if (await isTooMuch(request, 'relay').catch(() => true)) return say(response, 429);
    const seat = parseSeatProof(await bodyOf(request));
    if (!seat || !(await hub.holds(seat.code, seat.token))) return say(response, 403);
    const { TURN_KEY_ID, TURN_KEY_TOKEN } = process.env;
    say(response, 200, { iceServers: await iceServers({ TURN_KEY_ID, TURN_KEY_TOKEN }) });
  }

  async function isTooMuch(request: IncomingMessage, what: Counted): Promise<boolean> {
    return (await store.count(`${what} ${networkOf(addressOf(request))}`, MINUTE)) > PER_MINUTE;
  }

  return server;
}

const pathOf = (request: IncomingMessage) => request.url!.replace(/\?.*$/, '');
const isFromHere = ({ headers }: IncomingMessage) => isOwn(headers.host ?? '', headers.origin);

function say(response: ServerResponse, status: number, body?: unknown): void {
  response.writeHead(status, { 'Cache-Control': 'no-store', ...(body !== undefined && { 'Content-Type': 'application/json' }) });
  response.end(body === undefined ? undefined : JSON.stringify(body));
}

/** What is too long is no proof of anything. */
async function bodyOf(request: IncomingMessage): Promise<string> {
  let text = '';
  for await (const part of request.setEncoding('utf8')) {
    if (text.length <= MAX_BODY_BYTES) text += part;
  }
  return text.length > MAX_BODY_BYTES ? '' : text;
}
