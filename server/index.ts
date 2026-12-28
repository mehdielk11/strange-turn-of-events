import { CODE_LENGTH, CODE_LETTERS, isRoomCode, parseSeatProof } from './protocol';
import { iceServers, type RelayKeys } from './relay';
import { openGone } from './room';
import { networkOf, type Counted } from './visitors';

export { Room } from './room';
export { Visitors } from './visitors';

type Env = RelayKeys & { ROOMS: DurableObjectNamespace; VISITORS: DurableObjectNamespace; ASSETS: Fetcher };

/** The files that there are get served without coming here: see "assets" in wrangler.jsonc. */
export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    const code = /^\/api\/rooms\/([^/]*)\/socket$/.exec(pathname)?.[1];
    if (code !== undefined) return openSocket(request, env, code);
    if (pathname === '/api/rooms') return request.method === 'POST' ? createRoom(request, env) : refused(405);
    if (pathname === '/api/relay') return request.method === 'POST' ? relay(request, env) : refused(405);
    return /^\/(api|assets)(\/|$)/.test(pathname) ? refused(404) : page(request, env);
  },
} satisfies ExportedHandler<Env>;

const refused = (status: number) => new Response(null, { status });
const answer = (body: unknown) => Response.json(body, { headers: { 'Cache-Control': 'no-store' } });

/** Every other address is the page's own, which finds out what is asked for. */
async function page(request: Request, env: Env): Promise<Response> {
  const { pathname } = new URL(request.url);
  const file = await env.ASSETS.fetch(new Request(new URL('/index.html', request.url), request));
  if (!pathname.startsWith('/r/')) return file;
  const { status, body } = file;
  // A room's address is for two people, and no search engine's business.
  return new Response(body, { status, headers: [...file.headers, ['X-Robots-Tag', 'noindex']] });
}

function openSocket(request: Request, env: Env, code: string): Response | Promise<Response> {
  if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return refused(426);
  if (!isOwn(request, request.headers.get('Origin'))) return refused(403);
  if (!isRoomCode(code)) return openGone();
  // A new request, as the visitor's own holds the visitor's address.
  return env.ROOMS.getByName(code).fetch('https://room/', { headers: { Upgrade: 'websocket' } });
}

async function createRoom(request: Request, env: Env): Promise<Response> {
  if (!isOwn(request, request.headers.get('Origin'))) return refused(403);
  // If the counting fails, there is no limit: better than no rooms.
  if (await isTooMuch(request, env, 'rooms').catch(() => false)) return refused(429);
  for (let tries = 0; tries < 5; tries++) {
    const code = newCode();
    const { status } = await env.ROOMS.getByName(code).fetch('https://room/', { method: 'POST' });
    if (status === 201) return answer({ code });
  }
  return refused(503);
}

async function isTooMuch(request: Request, env: Env, what: Counted): Promise<boolean> {
  const network = networkOf(request.headers.get('CF-Connecting-IP') ?? '');
  const { status } = await env.VISITORS.getByName('all').fetch(`https://visitors/${what}`, { method: 'POST', body: network });
  return status === 429;
}

/** A relay may cost money, so only a player with a seat gets to use it, and only so often. */
async function relay(request: Request, env: Env): Promise<Response> {
  if (!isOwn(request, request.headers.get('Origin'))) return refused(403);
  // Counted before anything else, so that nobody can try out tokens. Without counting there is no relay.
  if (await isTooMuch(request, env, 'relay').catch(() => true)) return refused(429);
  const seat = parseSeatProof(await request.text());
  if (!seat) return refused(403);
  const { ok } = await env.ROOMS.getByName(seat.code).fetch('https://room/seat', { method: 'POST', body: seat.token });
  return ok ? answer({ iceServers: await iceServers(env) }) : refused(403);
}

/** Whether an address, as a browser gives it for where a request comes from, is on this site. */
function isOwn(request: Request, from: string | null): boolean {
  return from !== null && URL.canParse(from) && new URL(from).host === new URL(request.url).host;
}

function newCode(): string {
  // Bytes past the last whole round of the letters would make the first ones more likely.
  const even = 256 - (256 % CODE_LETTERS.length);
  let code = '';
  while (code.length < CODE_LENGTH) {
    for (const byte of crypto.getRandomValues(new Uint8Array(CODE_LENGTH - code.length))) {
      if (byte < even) code += CODE_LETTERS[byte % CODE_LETTERS.length];
    }
  }
  return code;
}
