import { afterEach, expect, test, vi } from 'vitest';
import { loadGame } from '../../src/app/loadGame';
import { loadParts } from '../../src/app/onlineGame';

vi.mock('../../src/app/onlineGame', () => ({ OnlineGame: class {}, loadParts: vi.fn() }));

afterEach(() => void vi.useRealTimers());

test('what does not come over the line is asked for again; a picture that can’t start is told at once', async () => {
  vi.useFakeTimers();
  const parts = vi.mocked(loadParts);
  parts.mockRejectedValue(new Error('No picture', { cause: 'picture' }));
  await expect(loadGame()).rejects.toMatchObject({ cause: 'picture' });
  expect(parts).toHaveBeenCalledTimes(1);

  parts.mockReset();
  parts.mockRejectedValueOnce(new TypeError('Failed to fetch dynamically imported module: x.js'));
  const loading = loadGame();
  await vi.advanceTimersByTimeAsync(1000);
  await expect(loading).resolves.toBeTypeOf('function');
  expect(parts).toHaveBeenCalledTimes(2);
});
