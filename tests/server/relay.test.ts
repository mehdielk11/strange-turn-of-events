import { expect, test, vi } from 'vitest';
import { iceServers } from '../../server/relay';

const STUN_ONLY = [{ urls: ['stun:stun.cloudflare.com:3478'] }];
const KEYS = { TURN_KEY_ID: 'key id', TURN_KEY_TOKEN: 'secret token' };
// As in Cloudflare's documentation.
const FROM_CLOUDFLARE = [
  { urls: ['stun:stun.cloudflare.com:3478'] },
  { urls: ['turn:turn.cloudflare.com:3478?transport=udp'], username: 'user', credential: 'password' },
];
const answering = (body: unknown, status = 201) =>
  vi.fn(async (_url: string, _init: RequestInit) => new Response(JSON.stringify(body), { status }));

test('with keys, short-lived credentials are made', async () => {
  const ask = answering({ iceServers: FROM_CLOUDFLARE });
  expect(await iceServers(KEYS, ask)).toEqual(FROM_CLOUDFLARE);
  expect(ask).toHaveBeenCalledTimes(1);
  const [url, init] = ask.mock.calls[0];
  expect(url).toBe('https://rtc.live.cloudflare.com/v1/turn/keys/key%20id/credentials/generate-ice-servers');
  expect(init.method).toBe('POST');
  expect(new Headers(init.headers).get('Authorization')).toBe('Bearer secret token');
  const { ttl, ...more } = JSON.parse(init.body as string);
  expect(ttl).toBeLessThanOrEqual(4 * 60 * 60);
  // Nothing about the player.
  expect(more).toEqual({});
});

test.each([{}, { TURN_KEY_ID: 'key id' }, { TURN_KEY_TOKEN: 'secret token' }, { TURN_KEY_ID: '', TURN_KEY_TOKEN: '' }])(
  'with %j, nobody is asked',
  async (env) => {
    const ask = answering({});
    expect(await iceServers(env, ask)).toEqual(STUN_ONLY);
    expect(ask).not.toHaveBeenCalled();
  },
);

test.each([
  ['refuses', answering({ iceServers: FROM_CLOUDFLARE }, 401)],
  ['answers something else', answering({ iceServers: 'none' })],
  ['answers nothing', answering(null)],
  ['cannot be reached', vi.fn(async () => Promise.reject(new Error('secret token')))],
])('when the relay service %s, the game goes on without a relay', async (_name, ask) => {
  expect(await iceServers(KEYS, ask)).toEqual(STUN_ONLY);
});
