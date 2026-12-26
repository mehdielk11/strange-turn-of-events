import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

const netDir = new URL('../../src/net/', import.meta.url);

/** These talk to other computers, and so need a clock and a browser. */
const online = ['rtcLink.ts', 'roomClient.ts'];

test('src/net reads no clock, sets no timer, rolls no dice and imports only itself and src/sim', () => {
  const files = readdirSync(netDir).filter((file) => !online.includes(file));
  for (const file of ['session.ts', 'wire.ts']) expect(files).toContain(file);
  for (const file of files) {
    const code = readFileSync(new URL(file, netDir), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    expect(code, file).not.toMatch(/\b(Date|performance|setTimeout|setInterval|requestAnimationFrame|crypto)\b|Math\.random/);
    for (const [, from] of code.matchAll(/\bfrom\s+['"]([^'"]+)['"]/g)) expect(from, file).toMatch(/^(\.|\.\.\/sim)\/\w+$/);
  }
});

test('what goes online imports nothing of the page, and nothing of the rest of src/net depends on it', () => {
  const importsOf = (file: string) =>
    [...readFileSync(new URL(file, netDir), 'utf8').matchAll(/\b(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)].map(([, from]) => from);
  for (const file of online) {
    expect(importsOf(file)).not.toEqual([]);
    for (const from of importsOf(file)) expect(from, file).toMatch(/^(\.\/\w+|\.\.\/\.\.\/server\/protocol)$/);
  }
  for (const file of readdirSync(netDir).filter((f) => !online.includes(f))) {
    for (const from of importsOf(file)) expect(from, file).not.toMatch(/rtcLink|roomClient/);
  }
});
