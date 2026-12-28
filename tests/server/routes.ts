import { expect, test } from 'vitest';
import { BEAT_EVERY_MS, CLOSE, MAX_MESSAGE_BYTES, MAX_MESSAGES_PER_SECOND, isRoomCode, type Seat } from '../../server/protocol';
import { server, type Player } from './helpers';

const FREE: Seat = { taken: false, online: false, hero: null, ready: false };
const MINUTE = 60_000;

// What the browser may count on, whichever server it talks to. cloudflare.test.ts and vercel.test.ts run all of this.
/** Each copy of the server counts the sockets it has. */
const onOneCopy = test.runIf(server.copies === 1);
/** What only Cloudflare's rooms do: they are taken out of memory, and they are woken when something is due. */
const onCloudflare = test.runIf(server.kind === 'cloudflare');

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

test('a token that is only offered brings its seat back if nobody is there', async () => {
  const { code, a, b, tokenA } = await pair();
  a.send({ t: 'hero', hero: 1 });
  await b.next('room', (m) => m.seats[0].hero === 1);
  a.close();
  await b.next('room', (m) => !m.seats[0].online);
  const again = await server.join(code, tokenA, '1', true);
  expect(await again.next('joined')).toEqual({ t: 'joined', seat: 0, token: tokenA });
  expect((await again.next('room')).seats[0]).toEqual({ taken: true, online: true, hero: 1, ready: false });
});

test('a token that is only offered does not push out who is there: two tabs of one browser are two players', async () => {
  const code = await server.createRoom();
  const a = await server.join(code);
  const { token } = await a.next('joined');
  const b = await server.join(code, token, '1', true);
  const joined = await b.next('joined');
  expect(joined.seat).toBe(1);
  expect(joined.token).not.toBe(token);
  const third = await server.join(code, token, '1', true);
  expect((await third.next('refused')).why).toBe('full');
  await settled(a, b);
});

test('a token offered before the server has heard that its player is gone waits for that, and gets the seat', async () => {
  const { code, a, b, tokenA } = await pair();
  // The tab is being closed: its page does nothing any more, but the socket is still open.
  a.isAsleep = true;
  const again = await server.join(code, tokenA, '1', true);
  await a.next('there');
  await settled(b, a);
  expect(again.heard).toEqual([]);
  a.close();
  expect((await again.next('joined')).seat).toBe(0);
});

test('a player who does not answer does not count as there for one who offers the token', async () => {
  const { code, a, tokenA } = await pair();
  a.isAsleep = true;
  const again = await server.join(code, tokenA, '1', true);
  expect(await a.closed).toBe(CLOSE.replaced);
  expect((await again.next('joined')).seat).toBe(0);
}, 10_000);

test('the question whether a player is there goes on to the socket with which that player comes back', async () => {
  const { code, a, tokenA } = await pair();
  a.isAsleep = true;
  const other = await server.join(code, tokenA, '1', true);
  await a.next('there');
  // The page was loaded again, or its line broke for a moment.
  const back = await server.join(code, tokenA);
  await back.next('joined');
  expect(await a.closed).toBe(CLOSE.replaced);
  await back.next('there');
  expect((await other.next('refused')).why).toBe('full');
  const partner = await server.join(code, tokenA, '1', true);
  expect((await partner.next('refused')).why).toBe('full');
  expect(back.heard.filter((m) => m.t === 'there')).toHaveLength(2);
});

test('whoever is gone before that is settled gets no seat', async () => {
  const { code, a, b, tokenA } = await pair();
  a.isAsleep = true;
  const again = await server.join(code, tokenA, '1', true);
  await a.next('there');
  again.close();
  await again.closed;
  a.close();
  await b.next('room', (m) => !m.seats[0].online);
  b.send({ t: 'hero', hero: 1 });
  const { seats } = await b.next('room', (m) => m.seats[1].hero === 1);
  expect(seats[0]).toMatchObject({ online: false });
});

test('a player can give up a game that the other does not come back to', async () => {
  const { a, b } = await pair();
  a.send({ t: 'hero', hero: 0 });
  b.send({ t: 'hero', hero: 1 });
  for (const p of [a, b]) p.send({ t: 'ready', ready: true });
  await a.next('room', (m) => m.started);
  a.send({ t: 'stop' });
  for (const p of [a, b]) {
    const { seats } = await p.next('room', (m) => !m.started && m.seats[0].hero === 0 && m.seats[1].hero === 1 && !m.seats[0].ready && p.heard.some((h) => h.t === 'room' && h.started));
    expect(seats.map((s) => s.ready)).toEqual([false, false]);
  }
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
  const watcher = await server.openAndSpeak(code);
  await server.later(code, 10 * MINUTE);
  // Whoever still has the page open hears of it.
  expect(await watcher.next('refused')).toEqual({ t: 'refused', why: 'gone' });
  expect(await watcher.closed).toBe(CLOSE.refused);
  expect(await server.stored(code)).toMatchObject({ entries: [], alarm: null });
  expect(await (await server.join(code)).next('refused')).toEqual({ t: 'refused', why: 'gone' });
});

/** Both players' hearts beat, and are answered. */
async function beat(...players: Player[]) {
  for (const p of players) p.send({ t: 'beat' });
  await Promise.all(players.map((p) => p.next('beat')));
}

/** Since when the room takes each player to be away; null for online, undefined for a free seat. */
async function awaySince(code: string) {
  const [, state] = (await server.stored(code)).entries[0] as [string, { seats: ({ offlineSince: number | null } | null)[] }];
  return state.seats.map((p) => p?.offlineSince);
}

test('players who fall silent without closing are dropped, their seats freed, and the room erased', async () => {
  const { code, a, b } = await pair();
  a.send({ t: 'hero', hero: 0 });
  b.send({ t: 'hero', hero: 1 });
  await settled(a, b);
  await settled(b, a);
  await server.later(code, 2.5 * MINUTE - 5000);
  expect(await awaySince(code)).toEqual([null, null]);
  await server.later(code, 5000);
  // They may be there after all, and are told to come back.
  expect(await Promise.all([a.closed, b.closed])).toEqual([CLOSE.silent, CLOSE.silent]);
  expect(await awaySince(code)).toEqual([expect.any(Number), expect.any(Number)]);
  expect(await (await server.join(code)).next('refused')).toEqual({ t: 'refused', why: 'full' });
  await server.later(code, MINUTE);
  expect(await awaySince(code)).toEqual([undefined, undefined]);
  await server.later(code, 9 * MINUTE);
  expect(await server.stored(code)).toMatchObject({ entries: [], alarm: null });
});

onCloudflare('a room forgotten for a day by two silent players lets a newcomer in', async () => {
  const { code } = await pair();
  await server.later(code, 24 * 60 * MINUTE);
  await server.later(code, MINUTE);
  expect((await (await server.join(code)).next('joined')).seat).toBe(0);
});

test('only the silent player is dropped; anything said is a sign of life', async () => {
  const { code, a, b, tokenB } = await pair();
  b.send({ t: 'hero', hero: 1 });
  await a.next('room', (m) => m.seats[1].hero === 1);
  await server.later(code, 100_000);
  await settled(a, b);
  await server.later(code, 100_000);
  expect((await a.next('room')).seats).toMatchObject([{ online: true }, { taken: true, online: false, hero: 1 }]);
  expect(await b.closed).toBe(CLOSE.silent);
  // Late, but within the minute.
  await beat(a);
  await server.later(code, 50_000);
  const back = await server.join(code, tokenB);
  expect(await back.next('joined')).toEqual({ t: 'joined', seat: 1, token: tokenB });
  expect((await back.next('room')).seats[1]).toMatchObject({ online: true, hero: 1 });
  // And too late: like a newcomer.
  await beat(a);
  await server.later(code, 2 * MINUTE);
  await beat(a);
  await server.later(code, 2 * MINUTE);
  expect(await back.closed).toBe(CLOSE.silent);
  await beat(a);
  await server.later(code, MINUTE);
  await a.next('room', (m) => !m.seats[1].taken);
  const again = await (await server.join(code, tokenB)).next('joined');
  expect(again.seat).toBe(1);
  expect(again.token).not.toBe(tokenB);
});

onCloudflare('players whose hearts beat are kept for hours, and the room seldom wakes', async () => {
  const { code, a, b } = await pair();
  await settled(a, b);
  const [before, heard] = [await server.stored(code), b.heard.length];
  const HOURS = 2;
  const beats = (HOURS * 60 * MINUTE) / BEAT_EVERY_MS;
  for (let i = 0; i < beats; i++) {
    await server.later(code, BEAT_EVERY_MS);
    await beat(a, b);
  }
  expect(await awaySince(code)).toEqual([null, null]);
  const after = await server.stored(code);
  expect(after.messages).toBe(before.messages);
  // Looking once every two minutes would be enough to notice in time.
  expect(after.alarms - before.alarms).toBeLessThanOrEqual((HOURS * 60) / 2);
  expect(after.alarms - before.alarms).toBeGreaterThan(0);
  // And nobody is told what did not change.
  expect(b.heard.slice(heard).every((m) => m.t === 'beat')).toBe(true);
}, 20_000);

onCloudflare('hearts beat without the room in memory', async () => {
  const { code, a, b } = await pair();
  await server.later(code, 100_000);
  const { messages } = await server.stored(code);
  await server.forget(code, 'hibernate');
  await beat(a, b);
  await expect(server.forget(code, 'hibernate')).rejects.toThrow('not currently running');
  await server.later(code, 100_000);
  expect(await awaySince(code)).toEqual([null, null]);
  expect((await server.stored(code)).messages).toBe(messages);
  await server.later(code, 50_000);
  expect(await awaySince(code)).toEqual([expect.any(Number), expect.any(Number)]);
});

test('a socket that does not join is closed after 2 minutes, whatever it says', async () => {
  const code = await server.createRoom();
  const waiting = await server.openAndSpeak(code);
  await server.later(code, 60_000);
  const player = await server.join(code);
  await player.next('joined');
  await server.later(code, 55_000);
  await beat(waiting);
  waiting.send({ t: 'ready', ready: true });
  await server.later(code, 5000);
  expect(await waiting.closed).toBe(CLOSE.idle);
  await server.later(code, 60_000);
  expect(await awaySince(code)).toEqual([null, undefined]);

  // Also when nothing else happens in the room.
  const quiet = await server.createRoom();
  const alone = await server.openAndSpeak(quiet);
  await server.later(quiet, 2 * MINUTE);
  expect(await alone.closed).toBe(CLOSE.idle);
});

onOneCopy('at most 20 sockets wait for a seat: a new one closes the oldest, and no player', async () => {
  const code = await server.createRoom();
  const player = await server.join(code);
  await player.next('joined');
  const waiting: Player[] = [];
  for (let i = 0; i < 20; i++) {
    waiting.push(await server.openAndSpeak(code));
    await server.later(code, 10);
  }
  const last = await server.join(code);
  expect(await waiting[0].closed).toBe(CLOSE.idle);
  expect((await last.next('joined')).seat).toBe(1);
  // The second oldest is still there to be answered.
  waiting[1].send({ t: 'join', version: '1' });
  expect(await waiting[1].next('refused')).toEqual({ t: 'refused', why: 'full' });
  await settled(last, player);
});

onOneCopy('a new socket is not the one closed when 20 others were opened in the same millisecond', async () => {
  const code = await server.createRoom();
  await server.stopClock(code);
  const waiting: Player[] = [];
  for (let i = 0; i < 20; i++) waiting.push(await server.openAndSpeak(code));
  const last = await server.join(code);
  expect((await last.next('joined')).seat).toBe(0);
  expect(await Promise.race(waiting.map((p) => p.closed))).toBe(CLOSE.idle);
});

test('a player is told at most once a minute that another version tried to join', async () => {
  const code = await server.createRoom();
  const a = await server.join(code);
  await a.next('joined');
  const tryOther = async () => (await server.join(code, undefined, '2')).next('refused');
  const told = async () => {
    // Its own next message comes after all that was sent to it before.
    await beat(a);
    return a.heard.filter((m) => m.t === 'refused').length;
  };
  await tryOther();
  await tryOther();
  expect(await told()).toBe(1);
  await server.later(code, MINUTE - 5000);
  await tryOther();
  expect(await told()).toBe(1);
  await server.later(code, 5000);
  await tryOther();
  await tryOther();
  expect(await told()).toBe(2);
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

onCloudflare('a room survives being taken out of memory with its sockets open', async () => {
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

onCloudflare('a restart of the server leaves no ghosts in the seats', async () => {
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
  // A home has 2^64 IPv6 addresses to choose from.
  for (let i = 1; i <= 10; i++) await server.createRoom(`2001:db8:0:7::${i}`);
  await expect(server.createRoom('2001:db8::7:aaaa:bbbb:cccc:dddd')).rejects.toThrow('429');
  await server.createRoom('2001:db8:0:8::1');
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
  expect((await server.fetch('/api/relay')).status).toBe(405);
});

test('another website cannot make rooms or ask for relay credentials', async () => {
  const headers = (origin?: string): Record<string, string> => ({ [server.addressHeader]: '198.51.100.9', ...(origin && { Origin: origin }) });
  const make = async (origin?: string) => (await server.fetch('/api/rooms', { method: 'POST', headers: headers(origin) })).status;
  expect(await make('http://evil.example')).toBe(403);
  expect(await make()).toBe(403);
  const { code, tokenA: token } = await pair();
  const body = JSON.stringify({ code, token });
  const ask = async (origin?: string) => (await server.fetch('/api/relay', { method: 'POST', headers: headers(origin), body })).status;
  expect(await ask('http://evil.example')).toBe(403);
  expect(await ask('null')).toBe(403);
  expect(await ask()).toBe(403);
  expect(await ask(server.url.origin)).toBe(200);
});

test('only a player who has a seat gets relay credentials', async () => {
  const { code, a, b, tokenA: token } = await pair();
  const answer = await server.relay({ code, token });
  expect(answer.headers.get('Cache-Control')).toBe('no-store');
  // Without keys it names a public STUN server only.
  expect(await answer.json()).toEqual({ iceServers: [{ urls: ['stun:stun.cloudflare.com:3478'] }] });
  const other = await server.createRoom();
  const bad = [{ code, token: 'f'.repeat(32) }, { code }, { token }, { code: other, token }, { code: 'BCDFGH', token }, { code: 'x', token }, { code, token: 5 }, null, 7, '', '{'];
  for (const seat of bad) expect((await server.relay(seat)).status, JSON.stringify(seat)).toBe(403);
  a.close();
  await b.next('room', (m) => !m.seats[0].online);
  expect((await server.relay({ code, token })).status).toBe(403);
});

test('one visitor may ask for relay credentials 10 times a minute, whatever else it does', async () => {
  const from = { [server.addressHeader]: '198.51.100.33' };
  const { code, tokenA: token } = await pair();
  // The wrong ones count too.
  for (let i = 0; i < 5; i++) expect((await server.relay({ code, token: 'x' }, from)).status).toBe(403);
  for (let i = 0; i < 5; i++) expect((await server.relay({ code, token }, from)).status).toBe(200);
  for (let i = 0; i < 20; i++) expect((await server.relay({ code, token }, from)).status).toBe(429);
  await server.createRoom('198.51.100.33');
  expect((await server.relay({ code, token })).status).toBe(200);
});

test('files come with their headers, and one that is missing is said to be', async () => {
  const get = (path: string) => server.fetch(path, { headers: { 'Sec-Fetch-Mode': 'navigate' } });
  for (const path of ['/', '/r/BCDFGH', '/grey.html', '/assets/a.js']) {
    const { headers, status } = await get(path);
    expect(status, path).toBe(200);
    expect(headers.get('Content-Security-Policy'), path).toBe("frame-ancestors 'none'");
    expect(headers.get('X-Content-Type-Options'), path).toBe('nosniff');
    expect(headers.get('Referrer-Policy'), path).toBe('same-origin');
    expect(headers.get('X-Robots-Tag'), path).toBe(path.startsWith('/r/') ? 'noindex' : null);
    const forGood = headers.get('Cache-Control')?.includes('immutable') ?? false;
    expect(forGood, path).toBe(path === '/assets/a.js');
  }
  for (const path of ['/assets/gone.js', '/assets/', '/assets/r/BCDFGH']) {
    const { headers, status } = await get(path);
    expect(status, path).toBe(404);
    if (server.kind === 'cloudflare') expect(headers.get('Cache-Control') ?? '', path).not.toContain('immutable');
  }
});
