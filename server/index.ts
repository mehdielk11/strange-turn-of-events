import { CODE_LENGTH, CODE_LETTERS, isRoomCode } from './protocol';
import { iceServers, type RelayKeys } from './relay';
import { openGone } from './room';
import { networkOf } from './visitors';

export { Room } from './room';
export { Visitors } from './visitors';

type Env = RelayKeys & { ROOMS: DurableObjectNamespace; VISITORS: DurableObjectNamespace };

/** The page's files are served without coming here: see "assets" in wrangler.jsonc. */
export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    const code = /^\/api\/rooms\/([^/]*)\/socket$/.exec(pathname)?.[1];
    if (code !== undefined) return openSocket(request, env, code);
    if (pathname === '/api/rooms') return request.method === 'POST' ? createRoom(request, env) : refused(405);
    if (pathname === '/api/relay') return request.method === 'GET' ? relay(request, env) : refused(405);
    return refused(404);
  },
} satisfies ExportedHandler<Env>;

const refused = (status: number) => new Response(null, { status });
const answer = (body: unknown) => Response.json(body, { headers: { 'Cache-Control': 'no-store' } });

function openSocket(request: Request, env: Env, code: string): Response | Promise<Response> {
  if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return refused(426);
  if (!isOwn(request, request.headers.get('Origin'))) return refused(403);
  if (!isRoomCode(code)) return openGone();
  // A new request, as the visitor's own holds the visitor's address.
  return env.ROOMS.getByName(code).fetch('https://room/', { headers: { Upgrade: 'websocket' } });
}

async function createRoom(request: Request, env: Env): Promise<Response> {
  if (!isOwn(request, request.headers.get('Origin'))) return refused(403);
  const network = networkOf(request.headers.get('CF-Connecting-IP') ?? '');
  if (await hasTooMany(env, network)) return refused(429);
  for (let tries = 0; tries < 5; tries++) {
    const code = newCode();
    const { status } = await env.ROOMS.getByName(code).fetch('https://room/', { method: 'POST' });
    if (status === 201) return answer({ code });
  }
  return refused(503);
}

/** If the counting fails, there is no limit: better than no rooms. */
async function hasTooMany(env: Env, network: string): Promise<boolean> {
  try {
    const { status } = await env.VISITORS.getByName('all').fetch('https://visitors/', { method: 'POST', body: network });
    return status === 429;
  } catch {
    return false;
  }
}

async function relay(request: Request, env: Env): Promise<Response> {
  const { headers } = request;
  // A browser gives no Origin when a page asks its own server, and tells the site only over https or on this computer.
  const site = headers.get('Sec-Fetch-Site');
  const own = headers.has('Origin')
    ? isOwn(request, headers.get('Origin'))
    : site !== null
      ? site === 'same-origin'
      : isOwn(request, headers.get('Referer'));
  return own ? answer({ iceServers: await iceServers(env) }) : refused(403);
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
