import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

const netDir = new URL('../../src/net/', import.meta.url);

test('src/net reads no clock, sets no timer, rolls no dice and imports only itself and src/sim', () => {
  const files = readdirSync(netDir);
  expect(files).toContain('session.ts');
  for (const file of files) {
    const code = readFileSync(new URL(file, netDir), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    expect(code, file).not.toMatch(/\b(Date|performance|setTimeout|setInterval|requestAnimationFrame|crypto)\b|Math\.random/);
    for (const [, from] of code.matchAll(/\bfrom\s+['"]([^'"]+)['"]/g)) expect(from, file).toMatch(/^(\.|\.\.\/sim)\/\w+$/);
  }
});
