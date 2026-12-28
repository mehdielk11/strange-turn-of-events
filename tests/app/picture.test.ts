import { afterEach, beforeEach, expect, test, vi } from 'vitest';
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

beforeEach(() => void vi.useFakeTimers({ toFake: ['setTimeout'] }));
afterEach(() => void vi.useRealTimers());

test('graphics that do not start are told of at once, but a picture of the heroes that got lost on the line is asked for again', async () => {
  init.mockRejectedValueOnce(new Error('This browser does not support WebGL'));
  await expect(loadGame()).rejects.toMatchObject({ cause: 'picture' });
  expect(loadKits).not.toHaveBeenCalled();

  // What `decode` says of a picture that is not there.
  vi.mocked(loadKits).mockRejectedValueOnce(new DOMException('The source image cannot be decoded.', 'EncodingError'));
  const loading = loadGame();
  loading.catch(() => {});
  await vi.waitFor(() => expect(loadKits).toHaveBeenCalledTimes(1), { timeout: 20_000 });
  await vi.waitFor(async () => {
    await vi.advanceTimersByTimeAsync(1000);
    expect(loadKits).toHaveBeenCalledTimes(2);
  });
  await expect(loading).resolves.toBeTypeOf('function');
});
