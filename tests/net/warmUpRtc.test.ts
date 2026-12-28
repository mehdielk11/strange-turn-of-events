import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { World } from './browser';

let world: World;
beforeEach(() => {
  vi.useFakeTimers();
  // What was asked once is not asked again as long as the page is there.
  vi.resetModules();
  world = new World();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** A browser that takes some time to answer, or never does. */
function videoEncoder(answer: () => Promise<unknown>) {
  const isConfigSupported = vi.fn(answer);
  vi.stubGlobal('VideoEncoder', { isConfigSupported });
  return isConfigSupported;
}

const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const after = (ms: number) => () => new Promise((resolve) => setTimeout(resolve, ms));
async function newClient() {
  vi.stubGlobal('sessionStorage', undefined);
  const { RoomClient } = await import('../../src/net/roomClient');
  return new RoomClient('BCDFGH', { hideAddress: false });
}

test('the page asks for the encoders as soon as there is a client, once, and joining does not wait for the answer', async () => {
  const asked = videoEncoder(after(3000));
  const client = await newClient();
  await newClient();
  expect(asked.mock.calls).toEqual([[{ codec: 'vp8', width: 640, height: 480 }]]);
  client.join();
  await pass(100);
  expect(client.state.phase).toBe('lobby');
  // Making one now would freeze the page.
  expect(world.peers).toHaveLength(0);
  await pass(3000);
  expect(world.peers).toHaveLength(1);
  expect(world.peers[0].signalingState).toBe('closed');
  client.leave();
});

test('a connection that is needed before the answer waits for it', async () => {
  // As long as it was ever seen to take, and more.
  videoEncoder(after(8000));
  await newClient();
  const { RtcLink } = await import('../../src/net/rtcLink');
  const link = new RtcLink({ offers: true, servers: async () => ({}), signal: () => {}, changed: () => {} });
  await pass(7900);
  expect(world.peers).toHaveLength(0);
  await pass(200);
  expect(world.peers).toHaveLength(1);
  link.close();
});

test('a link closed while waiting for the answer does nothing more', async () => {
  videoEncoder(after(3000));
  await newClient();
  const { RtcLink } = await import('../../src/net/rtcLink');
  const servers = vi.fn(async () => ({}));
  new RtcLink({ offers: true, servers, signal: () => {}, changed: () => {} }).close();
  await pass(4000);
  expect(servers).not.toHaveBeenCalled();
  expect(world.peers).toHaveLength(0);
});

test.each<[string, () => void]>([
  ['has no VideoEncoder', () => {}],
  ['refuses', () => videoEncoder(() => Promise.reject(new Error('no')))],
  ['throws', () => videoEncoder(() => { throw new Error('no'); })],
  ['never answers', () => videoEncoder(() => new Promise(() => {}))],
])('a browser that %s can still connect', async (_, prepare) => {
  prepare();
  const client = await newClient();
  client.join();
  await pass(100);
  expect(client.state.phase).toBe('lobby');
  const { RtcLink } = await import('../../src/net/rtcLink');
  const link = new RtcLink({ offers: true, servers: async () => ({}), signal: () => {}, changed: () => {} });
  await pass(10_000);
  expect(world.used).toHaveLength(1);
  link.close();
  client.leave();
});
