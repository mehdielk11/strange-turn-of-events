import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { BEAT, BEAT_EVERY_MS, CLOSE, PROTOCOL } from '../../server/protocol';
import type { Message } from '../../src/net/link';
import { RoomClient, type RoomState } from '../../src/net/roomClient';
import { FakePeer, Tab, World } from './browser';

const CODE = 'BCDFGH';

let world: World;
beforeEach(() => {
  vi.useFakeTimers();
  world = new World();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

/** A page in a tab, with all that it was told. */
class Page {
  readonly client: RoomClient;
  readonly states: RoomState[] = [];
  readonly heard: Message[] = [];
  /** Sends as a game does. */
  private readonly game = setInterval(() => this.playing && this.state.link?.send({ t: 'print', run: 1, tick: 30, value: 1 }), 16);
  playing = true;

  constructor(readonly tab = new Tab(), opts = { hideAddress: false }) {
    this.client = tab.open(() => new RoomClient(CODE, opts));
    this.client.onChange((s) => {
      if (s.link && s.link !== this.states.at(-1)?.link) s.link.onMessage((m) => this.heard.push(m));
      this.states.push(s);
    });
  }

  get state(): RoomState {
    return this.client.state;
  }

  get phases(): string[] {
    return this.states.map((s) => s.phase).filter((phase, i, all) => phase !== all[i - 1]);
  }

  /** The page is loaded again: nothing is said to anyone, and what was kept in the tab is there. */
  reload(): Page {
    this.vanish();
    const again = new Page(this.tab);
    again.client.join();
    return again;
  }

  vanish(): void {
    clearInterval(this.game);
    const { client } = this;
    // As a browser does it: scripts stop, sockets and connections end without a code.
    const socket = client['socket'] as unknown as { end(code: number): void } | null;
    const link = client['current']?.link;
    client['stop']();
    socket?.end(1001);
    link?.close();
  }
}

/** Two players in the lobby. */
async function pair(): Promise<[Page, Page]> {
  const pages: [Page, Page] = [new Page(), new Page()];
  pages[0].client.join();
  await pass(100);
  pages[1].client.join();
  await pass(100);
  return pages;
}

async function begin([a, b]: [Page, Page]): Promise<void> {
  a.client.chooseHero(0);
  b.client.chooseHero(1);
  for (const p of [a, b]) p.client.setReady(true);
  await pass(100);
}

/** Two players in the game. */
async function playing(): Promise<[Page, Page]> {
  const pages = await pair();
  await begin(pages);
  await pass(1000);
  expect(pages.map((p) => p.state.phase)).toEqual(['open', 'open']);
  return pages;
}

/** That what either sends from now on gets to the other. */
async function expectTalking(pages: Page[]): Promise<void> {
  expect(pages.map((p) => p.state.phase)).toEqual(['open', 'open']);
  const before = pages.map((p) => p.heard.length);
  await pass(200);
  pages.forEach((p, i) => expect(p.heard.length).toBeGreaterThan(before[i]));
}

test('two players meet, choose, and are connected', async () => {
  const pages = await playing();
  for (const [i, p] of pages.entries()) {
    expect(p.phases).toEqual(['joining', 'lobby', 'connecting', 'open']);
    expect(p.state).toMatchObject({ seat: i, started: true, online: true });
    expect(p.state.seats?.map((s) => s.hero)).toEqual([0, 1]);
  }
  await expectTalking(pages);
  // Only one of them made an offer, so that they could not collide; and one connection each was enough.
  expect(world.used).toHaveLength(2);
  const { said } = world.sockets[0];
  expect(JSON.parse(said[0])).toEqual({ t: 'join', version: expect.stringMatching(new RegExp(`^${PROTOCOL}\\..+`)) });
  expect(world.sockets[0].url).toBe(`wss://game.example/api/rooms/${CODE}/socket`);
});

test('nothing happens before join, and calls in the wrong phase are harmless', async () => {
  const p = new Page();
  p.client.chooseHero(1);
  p.client.setReady(true);
  await pass(1000);
  expect(world.sockets).toHaveLength(0);
  p.client.join();
  p.client.chooseHero(1);
  p.client.join();
  await pass(100);
  p.client.join();
  await pass(100);
  expect(world.sockets).toHaveLength(1);
  expect(p.state).toMatchObject({ phase: 'lobby', seats: [{ hero: null }, {}] });
  p.client.leave();
  p.client.leave();
  p.client.chooseHero(0);
  p.client.join();
  await pass(1000);
  expect(world.sockets).toHaveLength(1);
});

test('a hero can be let go', async () => {
  const [a] = await pair();
  a.client.chooseHero(1);
  await pass(50);
  expect(a.state.seats![0].hero).toBe(1);
  a.client.chooseHero(null);
  await pass(50);
  expect(a.state.seats![0].hero).toBeNull();
});

test('the token is kept for this room, and brings the page back to its seat after a reload', async () => {
  const [a, b] = await playing();
  expect([...a.tab.kept.values()].map((kept) => JSON.parse(kept).token)).toEqual(['token 1']);
  expect([...a.tab.kept.keys()][0]).toContain(CODE);
  const link = b.state.link;
  const again = a.reload();
  await pass(2000);
  expect(again.state.seat).toBe(0);
  expect(again.phases).toEqual(['joining', 'connecting', 'open']);
  expect(b.phases).toEqual(['joining', 'lobby', 'connecting', 'open', 'lost', 'open']);
  // The game has to begin anew, and can tell by this.
  expect(b.state.link).not.toBe(link);
  await expectTalking([again, b]);
});

test('either player can reload, also again before the last connection stands, or both at once', async () => {
  let [a, b] = await playing();
  b = b.reload();
  await pass(2000);
  await expectTalking([a, b]);
  a = a.reload();
  await pass(90);
  a = a.reload();
  await pass(3000);
  await expectTalking([a, b]);
  b = b.reload();
  a = a.reload();
  await pass(3000);
  await expectTalking([a, b]);
  // Nothing is left of the earlier ones.
  expect(world.used.filter((p) => p.signalingState !== 'closed')).toHaveLength(2);
});

test('signals from an older attempt that arrive late change nothing', async () => {
  const early: { data: unknown; to: 0 | 1 }[] = [];
  world.tap = (data, from) => {
    early.push({ data, to: from === 0 ? 1 : 0 });
    return [data];
  };
  let [a, b] = await playing();
  a = a.reload();
  b = b.reload();
  await pass(3000);
  // And one more attempt between the same two pages.
  world.used.at(-1)!.close();
  await pass(3000);
  await expectTalking([a, b]);
  const links = [a.state.link, b.state.link];
  const made = world.used.length;
  expect(early.length).toBeGreaterThan(10);
  for (const { data, to } of [...early, ...early.toReversed()]) world.seats[to]!.socket!.hear({ t: 'signal', data });
  await pass(5000);
  for (const [i, p] of [a, b].entries()) expect(p.state.link).toBe(links[i]);
  expect(world.used).toHaveLength(made);
  await expectTalking([a, b]);
});

test('nonsense from the partner changes nothing', async () => {
  const pages = await playing();
  const real: any[] = [];
  world.tap = (data) => (real.push(data), [data]);
  pages[1] = pages[1].reload();
  await pass(2000);
  const damaged = real.flatMap((data) =>
    Object.keys(data).flatMap((key) => [null, -1, 1e99, 'x', {}, [], undefined].map((bad) => ({ ...data, [key]: bad }))),
  );
  const nested = real.flatMap((data) => (data.signal ? [null, 1, {}, { sdp: 5 }, { offer: 9, sdp: 'junk' }, { answer: 1, sdp: '{' }].map((signal) => ({ ...data, signal })) : []));
  for (const seat of world.seats) for (const data of [null, 1, 'x', [], {}, ...damaged, ...nested]) seat!.socket!.hear({ t: 'signal', data });
  await pass(10_000);
  await expectTalking(pages);
});

test('a signal that gets lost does not keep them apart', async () => {
  const pages = await pair();
  // The first of each kind.
  const lost = new Set<string>();
  world.tap = (data) => {
    const kind = JSON.stringify(Object.keys((data as any).signal ?? data));
    if (lost.has(kind)) return [data];
    lost.add(kind);
    return [];
  };
  await begin(pages);
  await pass(8000);
  expect(lost.size).toBeGreaterThan(2);
  await expectTalking(pages);
});

test('a break is lost after 5 seconds without data, and open again when data returns', async () => {
  const pages = await playing();
  const links = pages.map((p) => p.state.link);
  world.directUp = false;
  await pass(4900);
  expect(pages.map((p) => p.state.phase)).toEqual(['open', 'open']);
  await pass(400);
  expect(pages.map((p) => p.state.phase)).toEqual(['lost', 'lost']);
  expect(pages[0].state.link!.state).toBe('lost');
  await pass(30_000);
  expect(pages.map((p) => p.state.phase)).toEqual(['lost', 'lost']);
  world.directUp = true;
  await pass(1100);
  await expectTalking(pages);
  // The game goes on where it was.
  for (const [i, p] of pages.entries()) expect(p.state.link).toBe(links[i]);
});

test('a line that does not come back by itself does with an ICE restart, though the server was out of reach as well', async () => {
  const pages = await playing();
  const links = pages.map((p) => p.state.link);
  for (const peer of world.used) peer.loseWay();
  await pass(4500);
  await expectTalking(pages);
  expect(pages.every((p) => !p.phases.includes('lost'))).toBe(true);

  for (const peer of world.used) peer.loseWay();
  world.directUp = world.serverUp = false;
  // The next heartbeats would only show it later.
  await pass(16_000);
  expect(pages.map((p) => p.state.online)).toEqual([false, false]);
  await pass(24_000);
  expect(pages.map((p) => p.state.phase)).toEqual(['lost', 'lost']);
  expect(pages.map((p) => p.state.online)).toEqual([false, false]);
  world.directUp = world.serverUp = true;
  // It can take 10 s until a socket that was opened in the meantime is given up, 4 s to open the next and 4 s to restart.
  await pass(18_500);
  await expectTalking(pages);
  for (const [i, p] of pages.entries()) expect(p.state.link).toBe(links[i]);
});

test('when only one of them hears nothing, both still find another way', async () => {
  const pages = await playing();
  // The one that makes the offers hears all, and has no reason of its own for a new one.
  world.used[0].loseWay();
  await pass(4500);
  await expectTalking(pages);
});

test.each([0, 1])('when the connection of player %i ends though both pages are there, they make a new one', async (broken) => {
  const pages = await playing();
  world.used[broken].close();
  await pass(1000);
  expect(world.used).toHaveLength(4);
  await expectTalking(pages);
});

test('a late answer to an earlier offer is not taken for one to the latest', async () => {
  const answers: unknown[] = [];
  world.tap = (data) => {
    if ((data as any).signal?.answer) answers.push(data);
    return [data];
  };
  const pages = await playing();
  for (const peer of world.used) peer.loseWay();
  world.tap = (data) => ((data as any).signal?.offer ? (world.seats[0]!.socket!.hear({ t: 'signal', data: answers[0] }), [data]) : [data]);
  await pass(4500);
  await expectTalking(pages);
});

test('introductions that were lost with the socket are made up for when it is back', async () => {
  const pages = await pair();
  world.directUp = false;
  await begin(pages);
  await pass(500);
  world.directUp = true;
  await pass(3000);
  expect(pages.map((p) => p.state.phase)).toEqual(['connecting', 'connecting']);
  world.seats[1]!.socket!.end(1006);
  await pass(1500);
  await expectTalking(pages);
});

test('a reload finds the partner though the clock was set back', async () => {
  const [a, b] = await playing();
  vi.setSystemTime(Date.now() - 3_600_000);
  const again = b.reload();
  await pass(2000);
  await expectTalking([a, again]);
});

test('after an hour, new passwords for the relay are used', async () => {
  const pages = await playing();
  for (const p of pages) p.playing = false;
  world.iceServers = [{ urls: ['stun:new.example'] }];
  await pass(3_600_000);
  for (const peer of world.used) peer.loseWay();
  await pass(6000);
  for (const p of pages) p.playing = true;
  await expectTalking(pages);
  for (const peer of world.used) expect(peer.config.iceServers).toEqual(world.iceServers);
});

test('a hidden page, in which no game runs, is not lost', async () => {
  const pages = await playing();
  pages[0].playing = false;
  await pass(60_000);
  expect(pages[1].phases).toEqual(['joining', 'lobby', 'connecting', 'open']);
});

test('buttons are not queued behind a slow line, and hellos do not pile up', async () => {
  const [a, b] = await playing();
  for (const p of [a, b]) p.playing = false;
  await pass(100);
  const link = a.state.link!;
  const heard = (t: Message['t']) => b.heard.filter((m) => m.t === t).length;
  const inputs: Message = { t: 'inputs', run: 1, last: 5, buttons: [1], ack: 2 };
  const fast = world.used[0].channels[0];
  fast.bufferedAmount = 5000;
  link.send(inputs);
  await pass(1);
  expect(heard('inputs')).toBe(0);
  fast.bufferedAmount = 0;
  link.send(inputs);
  await pass(1);
  expect(heard('inputs')).toBe(1);

  // A session says hello with every frame until it is answered; a new run is news at once.
  for (let ms = 0; ms < 1000; ms += 16) (link.send({ t: 'hello', run: 7 }), await pass(16));
  expect(heard('hello')).toBeGreaterThanOrEqual(8);
  expect(heard('hello')).toBeLessThanOrEqual(10);
  link.send({ t: 'hello', run: 8 });
  await pass(1);
  expect(b.heard.at(-1)).toEqual({ t: 'hello', run: 8 });

  expect(() => link.send({ t: 'state', run: 1, tick: 30, data: new Uint8Array(2 ** 20 + 1) })).toThrow('too large');
  // Nothing can be sent any more, which must not trouble a game that has not heard yet.
  a.client.leave();
  for (const m of [inputs, { t: 'hello', run: 9 } as const]) link.send(m);
});

test('two hidden pages, whose timers run once a second, keep each other', async () => {
  const { setInterval: real } = globalThis;
  vi.stubGlobal('setInterval', (then: () => void, ms: number) => real(then, Math.max(ms, 1000)));
  const pages = await playing();
  for (const p of pages) p.playing = false;
  await pass(60_000);
  for (const p of pages) expect(p.phases).toEqual(['joining', 'lobby', 'connecting', 'open']);
  // A break is noticed all the same.
  world.directUp = false;
  await pass(6100);
  expect(pages.map((p) => p.state.phase)).toEqual(['lost', 'lost']);
});

test('the first connection is made ready for while joining, not when the game starts', async () => {
  const p = new Page();
  p.client.join();
  expect(p.state.phase).toBe('joining');
  await pass(1);
  expect(world.peers).toHaveLength(1);
  expect(world.peers[0].signalingState).toBe('closed');
});

test('a page that stood still does not take its partner for lost when it goes on', async () => {
  const pages = await playing();
  // Then the first to come when it goes on is the check, not a message.
  for (const p of pages) p.playing = false;
  await pass(500);
  // Its clock went on, and no timer ran: as in a computer that was very busy, or asleep.
  vi.setSystemTime(Date.now() + 60_000);
  const { now } = performance;
  vi.spyOn(performance, 'now').mockImplementation(() => now.call(performance) + 60_000);
  await pass(3000);
  for (const p of pages) expect(p.phases).toEqual(['joining', 'lobby', 'connecting', 'open']);
  vi.restoreAllMocks();
});

test('failed after 20 seconds without a first connection, and joining again tries again', async () => {
  world.directUp = false;
  const pages = await pair();
  await begin(pages);
  await pass(19_500);
  expect(pages.map((p) => p.state.phase)).toEqual(['connecting', 'connecting']);
  await pass(1000);
  for (const p of pages) {
    expect(p.state.phase).toBe('failed');
    expect(p.state.why).toBeUndefined();
    expect(p.state.link).toBeUndefined();
  }
  expect(world.used.every((p) => p.signalingState === 'closed')).toBe(true);
  world.directUp = true;
  for (const p of pages) p.client.join();
  await pass(2000);
  expect(pages.map((p) => p.state.seat)).toEqual([0, 1]);
  await expectTalking(pages);
});

test('the 20 seconds count only while the partner is there', async () => {
  let [a, b] = await playing();
  b.vanish();
  await pass(100);
  a = a.reload();
  await pass(40_000);
  expect(a.state.phase).toBe('connecting');
  b = b.reload();
  await pass(2000);
  await expectTalking([a, b]);
});

test('no answer from the server for 20 seconds is a failure of its own', async () => {
  world.serverUp = false;
  const p = new Page();
  p.client.join();
  await pass(19_500);
  expect(p.state.phase).toBe('joining');
  await pass(1000);
  expect(p.state).toMatchObject({ phase: 'failed', why: 'server' });
  const tries = world.sockets.length;
  await pass(60_000);
  expect(world.sockets).toHaveLength(tries);
});

test('a lost socket is opened again after 0.5, 1, 2, then 4 seconds, and comes back to its seat', async () => {
  const [a] = await pair();
  const from = world.sockets.length;
  // It opens, and is closed before it could join.
  const seats = world.seats;
  const { join } = world as unknown as { join: () => void };
  Object.assign(world, { join: (socket: { end(code: number): void }) => socket.end(1006) });
  const lostAt = Date.now();
  seats[0]!.socket!.end(1006);
  await pass(17_000);
  const opened = world.sockets.slice(from).map((s) => s.openedAt - lostAt);
  // Each try takes 60 ms: open, join, closed.
  const waits = opened.map((at, i) => at - (i === 0 ? 20 : opened[i - 1] + 60));
  expect(waits.slice(0, 6)).toEqual([500, 1000, 2000, 4000, 4000, 4000]);
  expect(a.state).toMatchObject({ phase: 'lobby', online: false });

  Object.assign(world, { join });
  await pass(4100);
  expect(a.state).toMatchObject({ phase: 'lobby', online: true, seat: 0 });
  // Once it has worked, the waits begin anew.
  const next = world.sockets.length;
  const again = Date.now();
  seats[0]!.socket!.end(1006);
  await pass(1000);
  expect(world.sockets[next].openedAt - again).toBe(520);
});

test('losing only the socket does not touch the game', async () => {
  const pages = await playing();
  const links = pages.map((p) => p.state.link);
  world.seats[0]!.socket!.end(1006);
  world.seats[1]!.socket!.end(CLOSE.silent);
  await pass(300);
  expect(pages.map((p) => p.state.online)).toEqual([false, false]);
  await expectTalking(pages);
  await pass(2000);
  expect(pages.map((p) => p.state.online)).toEqual([true, true]);
  await expectTalking(pages);
  for (const [i, p] of pages.entries()) expect(p.state.link).toBe(links[i]);
  expect(world.used).toHaveLength(2);
  for (const p of pages) expect(p.phases).toEqual(['joining', 'lobby', 'connecting', 'open']);
});

test('the heart beats every 25 seconds, also after coming back, and an unanswered beat means the line is dead', async () => {
  const [a] = await pair();
  const beats = (socket: number) => world.sockets[socket].said.filter((text) => text === BEAT).length;
  await pass(BEAT_EVERY_MS * 4);
  expect(beats(0)).toBeGreaterThanOrEqual(3);
  expect(beats(0)).toBeLessThanOrEqual(4);
  world.seats[0]!.socket!.end(CLOSE.silent);
  await pass(BEAT_EVERY_MS + 1000);
  expect(world.sockets).toHaveLength(3);
  expect(beats(2)).toBe(1);

  // Nothing closes the socket when the network goes away.
  world.serverUp = false;
  await pass(BEAT_EVERY_MS + 11_000);
  expect(a.state.online).toBe(false);
  world.serverUp = true;
  await pass(15_000);
  expect(a.state).toMatchObject({ phase: 'lobby', online: true, seat: 0 });
});

test('a page replaced by a copy of itself never comes back', async () => {
  const [a, b] = await playing();
  // A copied tab has what was kept.
  const copy = new Tab();
  for (const [key, value] of a.tab.kept) copy.kept.set(key, value);
  const other = new Page(copy);
  other.client.join();
  await pass(2000);
  expect(a.state).toMatchObject({ phase: 'failed', why: 'replaced' });
  await expectTalking([other, b]);
  const sockets = world.sockets.length;
  await pass(120_000);
  expect(world.sockets).toHaveLength(sockets);
  expect(world.used.filter((p) => p.signalingState !== 'closed')).toHaveLength(2);
});

test.each(['full', 'gone', 'version'] as const)('refused as %s: says so, and does not try again', async (why) => {
  world.refuseNext = why;
  const p = new Page();
  p.client.join();
  await pass(60_000);
  expect(p.state).toMatchObject({ phase: 'refused', why });
  expect(world.sockets).toHaveLength(1);
  // But the player can.
  p.client.join();
  await pass(100);
  expect(p.state.phase).toBe('lobby');
  expect(p.state.why).toBeUndefined();
});

test('misuse does not come back either', async () => {
  const [a] = await pair();
  world.seats[0]!.socket!.end(CLOSE.misuse);
  await pass(60_000);
  expect(a.state).toMatchObject({ phase: 'failed', why: 'server' });
  expect(world.sockets).toHaveLength(2);
});

test('a socket closed as idle before it could join is opened again, and it is no error', async () => {
  const p = new Page();
  p.client.join();
  await pass(10);
  world.sockets[0].end(CLOSE.idle);
  await pass(1000);
  expect(p.phases).toEqual(['joining', 'lobby']);
  expect(world.sockets).toHaveLength(2);
});

test('a player who has a seat is told of a friend with another version, and keeps the seat', async () => {
  const [a, b] = await pair();
  b.client.leave();
  await pass(100);
  world.seats[0]!.socket!.hear({ t: 'refused', why: 'version' });
  await pass(100);
  expect(a.state).toMatchObject({ phase: 'lobby', why: 'version', online: true });
  // Until a friend is there who fits.
  const c = new Page();
  c.client.join();
  await pass(100);
  expect(a.state.why).toBeUndefined();
});

test('when the partner leaves, the player is back in the lobby and the next game works', async () => {
  const [a, b] = await playing();
  b.client.leave();
  await pass(100);
  expect(a.state).toMatchObject({ phase: 'lobby', started: false });
  expect(a.state.link).toBeUndefined();
  expect(world.used.every((p) => p.signalingState === 'closed')).toBe(true);
  const c = new Page();
  c.client.join();
  await pass(100);
  c.client.chooseHero(1);
  c.client.setReady(true);
  await pass(2000);
  await expectTalking([a, c]);
});

test.each([0, 10, 30, 50, 70, 110, 130, 150, 170, 190, 210, 2000])('leaving %i ms after joining, at any point, ends everything', async (ms) => {
  const b = new Page();
  b.client.join();
  await pass(1000);
  b.client.chooseHero(1);
  b.client.setReady(true);
  await pass(100);
  const a = new Page();
  a.client.join();
  // Chooses as soon as it can.
  const eager = setInterval(() => (a.client.chooseHero(0), a.client.setReady(true)), 10);
  await pass(ms);
  clearInterval(eager);
  const told = a.states.length;
  const sockets = world.sockets.length;
  a.client.leave();
  b.client.leave();
  for (const p of [a, b]) clearInterval(p['game']);
  // One round trip for the farewells.
  await pass(200);
  expect(vi.getTimerCount()).toBe(0);
  await pass(60_000);
  expect(a.states).toHaveLength(told);
  expect(world.sockets).toHaveLength(sockets);
  expect(world.sockets.every((s) => s.closedWith === CLOSE.left)).toBe(true);
  expect(world.used.every((p) => p.signalingState === 'closed')).toBe(true);
  expect(a.tab.kept.size).toBe(0);
});

test('hiding the address uses the relay only', async () => {
  world.iceServers = [{ urls: ['stun:stun.example'] }, { urls: ['turns:relay.example:443'], username: 'u', credential: 'c' }];
  const pages: [Page, Page] = [new Page(new Tab(), { hideAddress: true }), new Page()];
  for (const p of pages) p.client.join();
  await pass(100);
  await begin(pages);
  await pass(1000);
  await expectTalking(pages);
  const policies = world.used.map((p: FakePeer) => p.config.iceTransportPolicy);
  expect(policies.sort()).toEqual(['all', 'relay']);
  for (const p of world.used) expect(p.config.iceServers).toEqual(world.iceServers);
});

test('hiding the address without a relay fails at once, before taking a seat', async () => {
  const p = new Page(new Tab(), { hideAddress: true });
  p.client.join();
  await pass(10);
  expect(p.state).toMatchObject({ phase: 'failed', why: 'relay' });
  expect(world.sockets).toHaveLength(0);
});

test('a relay that is not there for a while later on does not end a game with a hidden address', async () => {
  const withRelay = [{ urls: ['turn:relay.example'], username: 'u', credential: 'c' }];
  world.iceServers = withRelay;
  const pages: [Page, Page] = [new Page(new Tab(), { hideAddress: true }), new Page()];
  for (const p of pages) p.client.join();
  await pass(100);
  await begin(pages);
  await pass(1000);
  for (const p of pages) p.playing = false;
  world.iceServers = [{ urls: ['stun:stun.example'] }];
  await pass(3_600_000);
  for (const peer of world.used) peer.loseWay();
  await pass(6000);
  for (const p of pages) p.playing = true;
  await expectTalking(pages);
  expect(world.used.find((p) => p.config.iceTransportPolicy === 'relay')!.config.iceServers).toEqual(withRelay);
});

test('a relay list that does not come at first is asked for again', async () => {
  world.relayRoute = 'down';
  const pages = await pair();
  await begin(pages);
  await pass(5000);
  expect(pages[0].state.phase).toBe('connecting');
  world.relayRoute = 'ok';
  await pass(3000);
  await expectTalking(pages);
});

test('blocked storage does not keep anyone from playing', async () => {
  vi.stubGlobal('sessionStorage', undefined);
  const refuse = () => {
    throw new DOMException('Denied', 'SecurityError');
  };
  const tab = new Tab();
  Object.assign(tab.storage, { getItem: refuse, setItem: refuse, removeItem: refuse });
  const p = new Page(tab);
  p.client.join();
  await pass(100);
  expect(p.state.phase).toBe('lobby');
  p.client.leave();
});

test('a room is made by asking the server', async () => {
  const asked: unknown[] = [];
  vi.stubGlobal('fetch', async (...args: unknown[]) => (asked.push(args), Response.json({ code: CODE })));
  expect(await RoomClient.create()).toBe(CODE);
  expect(asked).toEqual([['/api/rooms', { method: 'POST' }]]);
  vi.stubGlobal('fetch', async () => new Response(null, { status: 429 }));
  await expect(RoomClient.create()).rejects.toMatchObject({ cause: 429 });
});
