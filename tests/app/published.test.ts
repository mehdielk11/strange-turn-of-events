import { expect, test, vi } from 'vitest';
import { build, type Rolldown } from 'vite';

test('the published game has no test hook', async () => {
  // As `npm run build` sets it.
  vi.stubEnv('NODE_ENV', 'production');
  const { output } = (await build({ logLevel: 'silent', build: { write: false } })) as Rolldown.RolldownOutput;
  const code = output.map((file) => (file.type === 'chunk' ? file.code : '')).join('\n');
  // Part of the game's own code is there, so this looked in the right place.
  expect(code.includes('strange-turn-windows')).toBe(true);
  expect(code.includes('__grey')).toBe(false);
}, 60_000);
