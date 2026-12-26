import { readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

const simDir = fileURLToPath(new URL('../../src/sim', import.meta.url));
const RAPIER = '@dimforge/rapier2d-deterministic-compat';

const banned: [string, RegExp][] = [
  ['clock', /\b(Date|performance)\b/],
  // Anything on Math outside this list may differ between machines (or is random).
  ['Math', /\bMath\b(?!\.(sqrt|abs|min|max|floor|imul)\b)/],
  ['power operator', /\*\*/],
  ['browser', /\b(window|document|navigator|localStorage|requestAnimationFrame|setTimeout|setInterval|fetch|crypto)\b/],
];

/** Lists what `source`, found at `file`, does that `src/sim` must not. */
function violations(source: string, file: string): string[] {
  const code = source.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
  const found = banned.filter(([, re]) => re.test(code)).map(([name]) => name);
  const imports = /\b(?:from|import|require)\s*\(?\s*['"`]([^'"`]+)['"`]/g;
  for (const [, spec] of code.matchAll(imports)) {
    const inside = spec.startsWith('.') && resolve(dirname(file), spec).startsWith(simDir + sep);
    if (!inside && spec !== RAPIER) found.push(`import ${spec}`);
  }
  return found;
}

describe('src/sim stays deterministic', () => {
  test('uses no banned name or import', () => {
    const files = readdirSync(simDir, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.ts'));
    expect(files.length).toBeGreaterThan(0);
    const bad = files.flatMap((f) => {
      const path = resolve(simDir, f);
      return violations(readFileSync(path, 'utf8'), path).map((v) => `${f}: ${v}`);
    });
    expect(bad).toEqual([]);
  });

  test.each([
    'Date.now()',
    'performance.now()',
    'Math.random()',
    'Math.sin(1)',
    'Math.atan2(1, 2)',
    'Math.pow(2, 3)',
    "Math['random']()",
    'const { cos } = Math;',
    '2 ** 3',
    'window.innerWidth',
    "import { x } from '../net/link';",
    "import '../app/main';",
    "export * from '../render/scene';",
    "await import('pixi.js');",
  ])('the check catches %s', (code) => {
    expect(violations(code, resolve(simDir, 'x.ts'))).not.toEqual([]);
  });

  test('the check allows what the constraints allow', () => {
    const ok = `import R from '${RAPIER}';\nimport { a } from './math';\n/** Math.sin */ Math.sqrt(Math.imul(1, 2)); // Date`;
    expect(violations(ok, resolve(simDir, 'x.ts'))).toEqual([]);
  });
});
