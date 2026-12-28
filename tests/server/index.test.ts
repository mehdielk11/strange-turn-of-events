import { expect, test } from 'vitest';
import server from '../../server/index';
import { isRoomCode } from '../../server/protocol';

type Env = Parameters<typeof server.fetch>[1];

/** Asks for a room on a site whose objects answer like this. */
function createRoom(visitors: () => Promise<Response>): Promise<Response> {
  const objects = (answer: () => Promise<Response>) => ({ getByName: () => ({ fetch: answer }) });
  const env = { VISITORS: objects(visitors), ROOMS: objects(async () => new Response(null, { status: 201 })) };
  const request = new Request('https://game.example/api/rooms', { method: 'POST', headers: { Origin: 'https://game.example' } });
  return server.fetch(request as never, env as unknown as Env) as Promise<Response>;
}

test('a room is made without the limit when counting the visitors fails', async () => {
  const answer = await createRoom(() => Promise.reject(new Error('out of order')));
  expect(answer.status).toBe(200);
  expect(isRoomCode(((await answer.json()) as { code: string }).code)).toBe(true);
  // The limit holds when it does not fail.
  expect((await createRoom(async () => new Response(null, { status: 429 }))).status).toBe(429);
});

test('without counting, nobody gets relay credentials: they may cost money', async () => {
  const objects = (answer: () => Promise<Response>) => ({ getByName: () => ({ fetch: answer }) });
  const ask = async (visitors: () => Promise<Response>) => {
    const env = { VISITORS: objects(visitors), ROOMS: objects(async () => new Response(null, { status: 204 })) };
    const body = JSON.stringify({ code: 'BCDFGH', token: 'a token' });
    const request = new Request('https://game.example/api/relay', { method: 'POST', headers: { Origin: 'https://game.example' }, body });
    return (await (server.fetch(request as never, env as unknown as Env) as Promise<Response>)).status;
  };
  expect(await ask(async () => new Response(null, { status: 204 }))).toBe(200);
  expect(await ask(() => Promise.reject(new Error('out of order')))).toBe(429);
});
