import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { loadPhysics } from '../../src/app/game';
import { loadGame } from '../../src/app/loadGame';
import { loadKits } from '../../src/render/heroParts';

const init = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('pixi.js', async (original) => ({
  ...(await original<typeof import('pixi.js')>()),
  Application: class {
    init = init;
    render(): void {}
    destroy(): void {}
  },
}));
vi.mock('../../src/render/heroParts', () => ({ loadKits: vi.fn(async () => ({ wren: {}, bodkin: {} })), artUrl: String }));

// These take seconds, and are not what this is about.
vi.mock('../../src/audio/effects', async (original) => ({ ...(await original<typeof import('../../src/audio/effects')>()), loadSounds: async () => {} }));
vi.mock('../../src/app/warmUp', () => ({ warmUp: () => {} }));

/** All parts of the program and the physics are there, so that only the picture is waited for. */
beforeAll(async () => {
  await import('../../src/app/onlineGame');
  await loadPhysics();
});
beforeEach(() => void vi.useFakeTimers({ toFake: ['setTimeout'] }));
afterEach(() => void vi.useRealTimers());

test('graphics that do not start are told of at once, but a picture of the heroes that got lost on the line is asked for again', async () => {
  init.mockRejectedValueOnce(new Error('This browser does not support WebGL'));
  await expect(loadGame()).rejects.toMatchObject({ cause: 'picture' });
  expect(loadKits).not.toHaveBeenCalled();

  // What `decode` says of a picture that is not there.
  vi.mocked(loadKits).mockRejectedValueOnce(new DOMException('The source image cannot be decoded.', 'EncodingError'));
  const loading = loadGame();
  // The first of the waits before a further try.
  await vi.waitUntil(() => vi.getTimerCount() > 0, { timeout: 20_000 });
  await vi.advanceTimersByTimeAsync(1000);
  await expect(loading).resolves.toBeTypeOf('function');
  expect(loadKits).toHaveBeenCalledTimes(2);
});
