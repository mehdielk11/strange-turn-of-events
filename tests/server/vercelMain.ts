import { Hub } from '../../server/vercel/hub.ts';
import { makeServer } from '../../server/vercel/server.ts';
import { RedisStore } from '../../server/vercel/store.ts';
import { MemoryStore, serveSite } from './vercelSite.ts';

// The game as on Vercel, on this computer: node tests/server/vercelMain.ts [port] [folder of the built page].
// Two copies of the server take turns. With REDIS_URL the rooms are there, or else in memory. RENEW_AFTER_MS makes
// sockets end sooner than Vercel would.
const [port = '8788', page = 'dist'] = process.argv.slice(2);
const { REDIS_URL, RENEW_AFTER_MS } = process.env;
const memory = new MemoryStore();
const apis = [1, 2].map(() => {
  const store = REDIS_URL ? new RedisStore(REDIS_URL) : memory;
  const hub = new Hub(store, RENEW_AFTER_MS ? { renewAfter: Number(RENEW_AFTER_MS) } : {});
  // The browser checks say who they are as they do to Cloudflare's server.
  return makeServer(store, hub, (request) => String(request.headers['cf-connecting-ip'] ?? request.socket.remoteAddress));
});
serveSite(page, apis).server.listen(Number(port), '127.0.0.1', () => console.log(`http://127.0.0.1:${port}`));
