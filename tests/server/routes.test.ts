import { afterAll, beforeAll, expect, test } from 'vitest';
import { CLOSE, MAX_MESSAGE_BYTES, MAX_MESSAGES_PER_SECOND, isRoomCode, type Seat } from '../../server/protocol';
import { startServer, type Player, type Server } from './helpers';

const FREE: Seat = { taken: false, online: false, hero: null, ready: false };
const MINUTE = 60_000;

let server: Server;
beforeAll(async () => {
  server = await startServer();
}, 60_000);
afterAll(() => server?.close());

/** Two players in a new room, who both know that they are. */
async function pair() {
  const code = await server.createRoom();
  const a = await server.join(code);
  const { token: tokenA } = await a.next('joined');
  const b = await server.join(code);
  const { token: tokenB } = await b.next('joined');
  await Promise.all([a, b].map((p) => p.next('room', (m) => m.seats[1].online)));
  return { code, a, b, tokenA, tokenB };
}

/** Waits until the room has dealt with all that this player sent. */
async function settled(player: Player, partner: Player) {
  const mark = Math.random();
  player.send({ t: 'signal', data: mark });
  await partner.next('signal', (m) => m.data === mark);
}

test('two players get seats 0 and 1; a third is refused as full', async () => {
  const code = await server.createRoom();
  // At the same moment.
  const both = await Promise.all([server.open(code), server.open(code)]);
  for (const p of both) p.send({ t: 'join', version: '1' });
  const joined = await Promise.all(both.map((p) => p.next('joined')));
  expect(joined.map((j) => j.seat).sort()).toEqual([0, 1]);
  for (const { token } of joined) expect(token).toMatch(/^[0-9a-f]{32}$/);
  expect(joined[0].token).not.toBe(joined[1].token);

  const third = await server.join(code);
  expect(await third.next('refused')).toEqual({ t: 'refused', why: 'full' });
  expect(await third.closed).toBe(CLOSE.refused);
  // Nobody was told a token but its own.
  for (const [i, p] of both.entries()) expect(JSON.stringify(p.heard)).not.toContain(joined[1 - i].token);
});

test('opening the socket without joining takes no seat', async () => {
  const code = await server.createRoom();
  const idle = [await server.open(code), await server.open(code), await server.open(code)];
  // Without a seat there is nothing to choose either.
  idle[0].send({ t: 'hero', hero: 0 });
  idle[0].send({ t: 'signal', data: 1 });
  const a = await server.join(code);
  expect((await a.next('joined')).seat).toBe(0);
  expect((await a.next('room')).seats).toEqual([{ ...FREE, taken: true, online: true }, FREE]);
  const b = await server.join(code);
  expect((await b.next('joined')).seat).toBe(1);
  // One of them can join later, once there is a free seat.
  b.close(CLOSE.left);
  await a.next('room', (m) => !m.seats[1].taken);
  idle[0].send({ t: 'join', version: '1' });
  expect((await idle[0].next('joined')).seat).toBe(1);
  expect(idle[1].heard).toEqual([]);
});

test('a token reclaims its seat and replaces the old socket', async () => {
  const { code, a, b, tokenA } = await pair();
  a.send({ t: 'hero', hero: 1 });
  await b.next('room', (m) => m.seats[0].hero === 1);
  const again = await server.join(code, tokenA);
  expect(await again.next('joined')).toEqual({ t: 'joined', seat: 0, token: tokenA });
  expect((await again.next('room')).seats[0]).toEqual({ taken: true, online: true, hero: 1, ready: false });
  expect(await a.closed).toBe(CLOSE.replaced);
  // The end of the old socket is not the end of the player.
  await settled(b, again);
  await settled(again, b);
  expect(b.heard.every((m) => m.t !== 'room' || m.seats[0].online)).toBe(true);
});

test('a wrong token cannot take a reserved seat', async () => {
  const { code, a, b, tokenA } = await pair();
  a.send({ t: 'hero', hero: 0 });
  a.close();
  await b.next('room', (m) => m.seats[0].taken && !m.seats[0].online);
  const thief = await server.join(code, tokenA.replace(/^./, (c) => (c === '0' ? '1' : '0')));
  expect(await thief.next('refused')).toEqual({ t: 'refused', why: 'full' });
  const owner = await server.join(code, tokenA);
  expect((await owner.next('joined')).seat).toBe(0);
});

test('a seat is kept for 60 s, then freed', async () => {
  const { code, a, b } = await pair();
  a.send({ t: 'hero', hero: 0 });
  a.close();
  await b.next('room', (m) => m.seats[0].taken && !m.seats[0].online);
  await server.later(code, MINUTE - 5000);
  expect((await server.stored(code)).entries).toMatchObject([['room', { seats: [{ hero: 0 }, {}] }]]);
  expect(b.heard.at(-1)).toMatchObject({ t: 'room', seats: [{ taken: true, online: false }, {}] });
  await server.later(code, 5000);
  expect((await b.next('room', (m) => !m.seats[0].taken)).seats[0]).toEqual(FREE);
});

test('leaving on purpose frees the seat at once', async () => {
  const { a, b } = await pair();
  a.send({ t: 'hero', hero: 0 });
  await b.next('room', (m) => m.seats[0].hero === 0);
  a.close(CLOSE.left);
  expect((await b.next('room')).seats[0]).toEqual(FREE);
  // The browser is not left waiting for an answer.
  await a.closed;
});

test('both see the choices, and the start', async () => {
  const { a, b } = await pair();
  a.send({ t: 'hero', hero: 0 });
  b.send({ t: 'hero', hero: 1 });
  a.send({ t: 'ready', ready: true });
  await b.next('room', (m) => m.seats[0].ready && !m.started);
  b.send({ t: 'ready', ready: true });
  const seats = [0, 1].map((hero) => ({ taken: true, online: true, hero, ready: true }));
  for (const p of [a, b]) expect(await p.next('room', (m) => m.started)).toEqual({ t: 'room', seats, started: true });
});

test('signals reach only the partner', async () => {
  const { code, a, b } = await pair();
  const watcher = await server.open(code);
  const other = await pair();
  const data = { sdp: 'v=0 ünï', candidates: [null, 1.5, { a: [] }] };
  a.send({ t: 'signal', data });
  expect(await b.next('signal')).toEqual({ t: 'signal', data });
  await settled(b, a);
  await settled(other.a, other.b);
  expect(a.heard.filter((m) => m.t === 'signal')).toHaveLength(1);
  expect(watcher.heard).toEqual([]);
  expect(other.b.heard.filter((m) => m.t === 'signal')).toHaveLength(1);
});

test('unknown code is refused as gone; the room is erased 10 minutes after the last leaves', async () => {
  for (const code of ['ZZZZZZ', 'nonsense', 'BCDF%2F', 'BCDFGA']) {
    const p = await server.open(code);
    expect(await p.next('refused'), code).toEqual({ t: 'refused', why: 'gone' });
    expect(await p.closed).toBe(CLOSE.refused);
  }

  const { code, a, b } = await pair();
  const watcher = await server.open(code);
  // Not heeded, but wrangler's server takes 10 seconds to end a socket that never said anything.
  watcher.send({ t: 'ready', ready: true });
  a.close(CLOSE.left);
  await b.next('room', (m) => !m.seats[0].taken);
  b.close(CLOSE.left);
  await expect.poll(async () => (await server.stored(code)).entries).toMatchObject([['room', { seats: [null, null] }]]);
  await server.later(code, 10 * MINUTE - 5000);
  // Still there.
  const back = await server.join(code);
  expect((await back.next('joined')).seat).toBe(0);
  back.close(CLOSE.left);
  await expect.poll(async () => (await server.stored(code)).entries).toMatchObject([['room', { seats: [null, null] }]]);
  await server.later(code, 10 * MINUTE);
  // Whoever still has the page open hears of it.
  expect(await watcher.next('refused')).toEqual({ t: 'refused', why: 'gone' });
  expect(await watcher.closed).toBe(CLOSE.refused);
  expect(await server.stored(code)).toEqual({ entries: [], alarm: null });
  expect(await (await server.join(code)).next('refused')).toEqual({ t: 'refused', why: 'gone' });
});

test('different versions are refused, and both players hear of it', async () => {
  const code = await server.createRoom();
  const a = await server.join(code, undefined, '1');
  await a.next('joined');
  const b = await server.join(code, undefined, '2');
  expect(await b.next('refused')).toEqual({ t: 'refused', why: 'version' });
  expect(await b.closed).toBe(CLOSE.refused);
  expect(await a.next('refused')).toEqual({ t: 'refused', why: 'version' });
  // The first one keeps the seat, and can go on.
  const c = await server.join(code, undefined, '1');
  expect((await c.next('joined')).seat).toBe(1);
  await settled(c, a);
});

test('oversized, malformed and flooding messages close the socket', async () => {
  const signal = (bytes: number, letter = 'x') => {
    const empty = JSON.stringify({ t: 'signal', data: '' }).length;
    return JSON.stringify({ t: 'signal', data: letter.repeat((bytes - empty) / Buffer.byteLength(letter)) });
  };
  const bad: [string, (p: Player) => void][] = [
    ['one byte too many', (p) => p.sendRaw(signal(MAX_MESSAGE_BYTES + 1))],
    ['too many bytes in fewer letters', (p) => p.sendRaw(signal(MAX_MESSAGE_BYTES + 100, 'ü'))],
    ['not JSON', (p) => p.sendRaw('hello')],
    ['no known message', (p) => p.sendRaw('{"t":"dance"}')],
    ['bytes', (p) => p.sendRaw(new TextEncoder().encode('{"t":"ready","ready":true}'))],
    ['a flood', (p) => Array.from({ length: MAX_MESSAGES_PER_SECOND + 1 }, () => p.send({ t: 'ready', ready: false }))],
  ];
  await Promise.all(
    bad.map(async ([what, send]) => {
      const { a, b } = await pair();
      a.send({ t: 'hero', hero: 0 });
      // The messages so far do not count towards the flood.
      await new Promise((later) => setTimeout(later, 1000));
      send(a);
      expect(await a.closed, what).toBe(CLOSE.misuse);
      // Only that socket. For the partner it is as if the line dropped.
      await b.next('room', (m) => m.seats[0].taken && !m.seats[0].online);
      expect(b.heard.filter((m) => m.t === 'signal'), what).toEqual([]);
    }),
  );
  // The largest message allowed, and the most in a second.
  const { a, b } = await pair();
  a.sendRaw(signal(MAX_MESSAGE_BYTES));
  await b.next('signal');
  for (let i = 1; i < MAX_MESSAGES_PER_SECOND - 1; i++) b.send({ t: 'ready', ready: true });
  await settled(b, a);
  // Deeper than can be put into text again.
  a.sendRaw(`{"t":"signal","data":${'['.repeat(30_000)}${']'.repeat(30_000)}}`);
  await b.next('signal');
});

test('a socket that is being closed cannot take a seat any more', async () => {
  const code = await server.createRoom();
  const [bad, stale] = [await server.open(code), await server.open(code)];
  bad.sendRaw('hello');
  bad.send({ t: 'join', version: '1' });
  bad.send({ t: 'hero', hero: 0 });
  expect(await bad.closed).toBe(CLOSE.misuse);
  expect(bad.heard).toEqual([]);
  stale.send({ t: 'join', version: '1' });
  expect((await stale.next('joined')).seat).toBe(0);
});

test('another website cannot open the socket', async () => {
  const path = `/api/rooms/${await server.createRoom()}/socket`;
  const { host, origin, port } = server.url;
  expect(await server.knock(path, { Origin: origin })).toBe(101);
  for (const other of [`http://evil.example`, `http://${host}.evil.example`, `http://127.0.0.1:${+port + 1}`, 'null', 'x']) {
    expect(await server.knock(path, { Origin: other }), other).toBe(403);
  }
  expect(await server.knock(path, {})).toBe(403);
  expect((await server.fetch(path, { headers: { Origin: origin } })).status).toBe(426);
});

test('a room survives being taken out of memory with its sockets open', async () => {
  const { code, a, b, tokenB } = await pair();
  a.send({ t: 'hero', hero: 0 });
  await b.next('room', (m) => m.seats[0].hero === 0);
  await server.forget(code, 'hibernate');
  await settled(a, b);
  await server.forget(code, 'hibernate');
  // The first thing heard after waking is the end of a socket.
  b.send({ t: 'hero', hero: 1 });
  await a.next('room', (m) => m.seats[1].hero === 1);
  await server.forget(code, 'hibernate');
  b.close();
  expect((await a.next('room')).seats).toMatchObject([
    { online: true, hero: 0 },
    { taken: true, online: false, hero: 1 },
  ]);
  await server.forget(code, 'hibernate');
  const again = await server.join(code, tokenB);
  expect((await again.next('joined')).seat).toBe(1);
  await server.forget(code, 'hibernate');
  again.close(CLOSE.left);
  expect((await a.next('room', (m) => !m.seats[1].online)).seats[1]).toEqual(FREE);
});

test('a restart of the server leaves no ghosts in the seats', async () => {
  const { code, a, b, tokenA } = await pair();
  a.send({ t: 'hero', hero: 0 });
  b.send({ t: 'hero', hero: 1 });
  await a.next('room', (m) => m.seats[1].hero === 1);
  await server.forget(code, 'close');
  const again = await server.join(code, tokenA);
  expect((await again.next('joined')).seat).toBe(0);
  expect((await again.next('room')).seats[1]).toMatchObject({ taken: true, online: false });
  await server.later(code, MINUTE);
  await again.next('room', (m) => !m.seats[1].taken);
});

test('codes are drawn from the 28 characters; one visitor gets 10 a minute', async () => {
  const codes = await Promise.all(Array.from({ length: 10 }, () => server.createRoom('198.51.100.1')));
  expect(codes.every(isRoomCode)).toBe(true);
  expect(new Set(codes).size).toBe(10);
  await expect(server.createRoom('198.51.100.1')).rejects.toThrow('429');
  await server.createRoom('198.51.100.2');
});

test('the server keeps no address and no signal, and logs nothing', async () => {
  const code = await server.createRoom('198.51.100.77');
  const a = await server.join(code);
  const b = await server.join(code);
  await b.next('joined');
  a.send({ t: 'signal', data: 'candidate 198.51.100.77' });
  await b.next('signal');
  const { entries } = await server.stored(code);
  expect(entries.map(([name]) => name)).toEqual(['room']);
  expect(JSON.stringify(entries)).not.toMatch(/198\.51|127\.0\.0|candidate/);
  expect(server.logs()).toEqual([]);
});

test('page paths get the page, files their file, and /api neither', async () => {
  const get = async (path: string) => {
    const answer = await server.fetch(path, { headers: { 'Sec-Fetch-Mode': 'navigate' }, redirect: 'manual' });
    return [answer.status, (await answer.text()).match(/<title>(.*)<\/title>/)?.[1]];
  };
  for (const path of ['/', '/r/BCDFGH', '/r/nonsense', '/any/other/path']) expect(await get(path), path).toEqual([200, 'The game']);
  expect(await get('/grey.html')).toEqual([200, 'The grey room']);
  for (const path of ['/api', '/api/', '/api/rooms/BCDFGH', '/api/grey.html', '/api/rooms/BCDFGH/socket/x']) {
    expect(await get(path), path).toEqual([404, undefined]);
  }
  expect((await server.fetch('/api/rooms')).status).toBe(405);
  expect((await server.fetch('/api/relay', { method: 'POST' })).status).toBe(405);
});

test('another website cannot make rooms or ask for relay credentials', async () => {
  const { origin } = server.url;
  const status = async (path: string, method: string, headers: Record<string, string>) =>
    (await server.fetch(path, { method, headers: { 'CF-Connecting-IP': '198.51.100.9', ...headers } })).status;
  expect(await status('/api/rooms', 'POST', { Origin: 'http://evil.example' })).toBe(403);
  expect(await status('/api/rooms', 'POST', {})).toBe(403);

  // Browsers do not send an Origin when a page asks its own server; over plain http, not Sec-Fetch-Site either.
  const none = { 'Sec-Fetch-Mode': 'cors' };
  expect(await status('/api/relay', 'GET', { 'Sec-Fetch-Site': 'same-origin' })).toBe(200);
  expect(await status('/api/relay', 'GET', { ...none, Referer: `${origin}/r/BCDFGH` })).toBe(200);
  expect(await status('/api/relay', 'GET', none)).toBe(403);
  expect(await status('/api/relay', 'GET', { ...none, Referer: 'http://evil.example/' })).toBe(403);
  for (const site of ['cross-site', 'same-site', 'none']) {
    expect(await status('/api/relay', 'GET', { 'Sec-Fetch-Site': site, Referer: `${origin}/` }), site).toBe(403);
  }
  expect(await status('/api/relay', 'GET', { Origin: 'http://evil.example', Referer: `${origin}/` })).toBe(403);
});

test('without keys, the relay route names a public STUN server only', async () => {
  const answer = await server.fetch('/api/relay', { headers: { 'Sec-Fetch-Site': 'same-origin' } });
  expect(answer.headers.get('Cache-Control')).toBe('no-store');
  expect(await answer.json()).toEqual({ iceServers: [{ urls: ['stun:stun.cloudflare.com:3478'] }] });
});
