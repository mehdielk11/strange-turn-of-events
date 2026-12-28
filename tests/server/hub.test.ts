import { afterEach, expect, test } from 'vitest';
import { CLOSE } from '../../server/protocol';
import { RedisStore, type Store } from '../../server/vercel/store';
import { MemoryStore } from './vercelSite';
import { VercelServer } from './vercelServer';

// What is different on Vercel. All that is the same is in routes.ts.

const servers: VercelServer[] = [];
afterEach(() => Promise.all(servers.splice(0).map((s) => s.close())));

async function start(opts: ConstructorParameters<typeof VercelServer>[1] = {}) {
  const server = new VercelServer(2, opts);
  servers.push(server);
  await server.start();
  return server;
}

/** Two players in a new room, each on another copy of the server. */
async function pair(server: VercelServer) {
  const code = await server.createRoom();
  const a = await server.join(code);
  const { token } = await a.next('joined');
  const b = await server.join(code);
  await b.next('joined');
  await a.next('room', (m) => m.seats[1].online);
  return { code, a, b, token };
}

test('before Vercel would cut a socket the browser is asked for another, and the friend notices nothing', async () => {
  const server = await start({ renewAfter: 300 });
  const { code, a, b, token } = await pair(server);
  a.send({ t: 'hero', hero: 0 });
  await b.next('room', (m) => m.seats[0].hero === 0);
  await new Promise((later) => setTimeout(later, 300));
  await server.later(code, 0);
  expect(await a.closed).toBe(CLOSE.renew);
  const again = await server.join(code, token);
  expect(await again.next('joined')).toEqual({ t: 'joined', seat: 0, token });
  expect((await again.next('room')).seats[0]).toEqual({ taken: true, online: true, hero: 0, ready: false });
  expect(b.heard.every((m) => m.t !== 'room' || m.seats[0].online || !m.seats[0].taken)).toBe(true);
});

test('who does not come back after that counts as gone within seconds', async () => {
  const server = await start({ renewAfter: 300 });
  const { code, a } = await pair(server);
  a.send({ t: 'hero', hero: 0 });
  await new Promise((later) => setTimeout(later, 300));
  await server.later(code, 0);
  await a.closed;
  // Somebody else who comes to look, as b was renewed, too.
  const watcher = await server.openAndSpeak(code);
  await server.later(code, 9000);
  expect((await server.stored(code)).entries).toMatchObject([['room', { seats: [{ offlineSince: null }, {}] }]]);
  await server.later(code, 1500);
  expect((await server.stored(code)).entries).toMatchObject([['room', { seats: [{ offlineSince: expect.any(Number) }, {}] }]]);
  watcher.close();
});

test('a copy of the server that ends without a word leaves no ghosts in the seats', async () => {
  const server = await start();
  const { code, a, b } = await pair(server);
  a.send({ t: 'hero', hero: 0 });
  await b.next('room', (m) => m.seats[0].hero === 0);
  // From now on a's copy does nothing any more.
  const dead = server.hubs.splice(server.hubs.findIndex((hub) => [...hub['rooms'].get(code)!.conns].some((c) => c.seat === 0)), 1)[0];
  for (const conn of dead['rooms'].get(code)!.conns) conn.isOver = conn.isLost = true;
  for (let i = 0; i < 2; i++) {
    b.send({ t: 'beat' });
    await b.next('beat');
    await server.later(code, 95_000);
  }
  expect((await b.next('room', (m) => !m.seats[0].online)).seats[0]).toMatchObject({ taken: true, hero: 0 });
  b.send({ t: 'beat' });
  await b.next('beat');
  await server.later(code, 60_000);
  await b.next('room', (m) => !m.seats[0].taken);
});

test('both choose at the same moment, many times: nothing is lost', async () => {
  const server = await start();
  const { a, b } = await pair(server);
  for (let i = 0; i < 40; i++) {
    a.send({ t: 'hero', hero: i % 2 ? null : 0 });
    b.send({ t: 'hero', hero: i % 2 ? null : 1 });
  }
  a.send({ t: 'hero', hero: 0 });
  b.send({ t: 'hero', hero: 1 });
  for (const p of [a, b]) p.send({ t: 'ready', ready: true });
  for (const p of [a, b]) expect((await p.next('room', (m) => m.started)).seats.map((s) => s.hero)).toEqual([0, 1]);
});

test('without a store there are no rooms, the log says why, and no relay is given away', async () => {
  const server = await start({ store: new RedisStore(undefined) });
  await expect(server.createRoom()).rejects.toThrow('503');
  expect(String(server.logs().at(-1))).toContain('REDIS_URL is not set');
  expect((await server.relay({ code: 'BCDFGH', token: 'x' })).status).toBe(429);
  const player = await server.join('BCDFGH');
  // Worth another try, to the browser.
  expect(Object.values(CLOSE)).not.toContain(await player.closed);
});

test('a store that fails for a moment costs a player no more than the socket', async () => {
  const store = new MemoryStore();
  const server = await start({ store });
  const { code, a, token } = await pair(server);
  const read = store.read;
  store.read = () => Promise.reject(new Error('out of order'));
  a.send({ t: 'hero', hero: 1 });
  expect(await a.closed).toBe(1011);
  store.read = read;
  const again = await server.join(code, token);
  expect((await again.next('joined')).seat).toBe(0);
});

const url = process.env.TEST_REDIS_URL;
const stores: [string, () => Store][] = [['memory', () => new MemoryStore()]];
if (url) stores.push(['Redis', () => new RedisStore(url)]);

test.each(stores)('the store in %s does what the rooms count on', async (_, make) => {
  const [store, other] = [make(), make()];
  const reader = store instanceof MemoryStore ? store : other;
  const code = `test-${crypto.randomUUID()}`;
  expect(await store.read(code)).toBeNull();
  expect(await store.create(code, 'one', 60_000)).toBe(true);
  expect(await reader.create(code, 'two', 60_000)).toBe(false);
  expect(await store.replace(code, 'two', 'three', 60_000)).toBe(false);
  expect(await reader.replace(code, 'one', 'ünï', 60_000)).toBe(true);
  expect(await store.read(code)).toBe('ünï');
  expect(await store.replace(code, 'ünï', null, 0)).toBe(true);
  expect(await store.read(code)).toBeNull();
  await store.create(code, 'short', 200);
  const what = `test ${code}`;
  expect(await Promise.all([1, 2, 3].map(() => store.count(what, 200)))).toEqual([1, 2, 3]);

  // Whoever was quicker counts, and nobody's change is lost.
  const race = `${code}-race`;
  await store.create(race, '0', 60_000);
  const add = async (s: Store) => {
    for (let done = 0; done < 100; ) {
      const old = (await s.read(race))!;
      if (await s.replace(race, old, String(Number(old) + 1), 60_000)) done++;
    }
  };
  await Promise.all([store, reader, store, reader].map(add));
  expect(await store.read(race)).toBe('400');

  const heard: string[] = [];
  const stop = await reader.listen(code, (text) => heard.push(text));
  for (const text of ['a', 'b', 'c']) await store.publish(code, text);
  await expect.poll(() => heard).toEqual(['a', 'b', 'c']);
  stop();
  const again = await reader.listen(code, (text) => heard.push(text));
  await store.publish(code, 'd');
  await expect.poll(() => heard).toEqual(['a', 'b', 'c', 'd']);
  again();

  await new Promise((later) => setTimeout(later, 250));
  expect(await store.read(code)).toBeNull();
  expect(await store.count(what, 200)).toBe(1);
  for (const s of [store, other]) if (s instanceof RedisStore) s.close();
});

test.runIf(url)('two players on two copies of the server that share a real Redis', async () => {
  const store = new RedisStore(url);
  const server = await start({ store });
  const { a, b } = await pair(server);
  a.send({ t: 'hero', hero: 0 });
  b.send({ t: 'hero', hero: 1 });
  for (const p of [a, b]) p.send({ t: 'ready', ready: true });
  for (const p of [a, b]) await p.next('room', (m) => m.started);
  a.send({ t: 'signal', data: { sdp: 'ünï' } });
  expect(await b.next('signal')).toEqual({ t: 'signal', data: { sdp: 'ünï' } });
  a.close(CLOSE.left);
  await b.next('room', (m) => !m.seats[0].taken);
  store.close();
});
