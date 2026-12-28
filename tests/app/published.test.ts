import { afterEach, expect, test, vi } from 'vitest';
import { build, type Rolldown } from 'vite';

afterEach(() => void vi.unstubAllEnvs());

async function buildPage(mode: string) {
  // As the command line sets it.
  vi.stubEnv('NODE_ENV', 'production');
  const { output } = (await build({ mode, logLevel: 'silent', build: { write: false } })) as Rolldown.RolldownOutput;
  return { files: output.map((file) => file.fileName), code: output.map((file) => (file.type === 'chunk' ? file.code : '')).join('\n') };
}

test('the published game has no test hook, no grey room, and nothing of the page for the online checks', async () => {
  const { files, code } = await buildPage('production');
  // Part of the game's own code is there, so this looked in the right place.
  expect(code.includes('strange-turn-seat')).toBe(true);
  expect(code.includes('strange-turn-windows')).toBe(false);
  expect(code.includes('__grey')).toBe(false);
  expect(code.includes('__online')).toBe(false);
  expect(code.includes('__client')).toBe(false);
  expect(files.filter((name) => name.endsWith('.html')).sort()).toEqual(['index.html']);

  // These are the names to look for.
  const checks = await buildPage('e2e');
  for (const hook of ['strange-turn-windows', '__grey', '__online', '__client']) expect(checks.code.includes(hook), hook).toBe(true);
}, 60_000);
