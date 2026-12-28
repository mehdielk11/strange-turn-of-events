import { Texture } from 'pixi.js';
import { expect, test, vi } from 'vitest';
import { Particles } from '../../src/render/particles';
import { DT } from '../../src/sim/tuning';

vi.mock('../../src/render/paint', () => ({ spotTexture: () => Texture.EMPTY }));

test('the shake of the tower’s fall is seen, though the room is new in the same frame, and dies away', () => {
  const particles = new Particles();
  particles.puff({ x: 0, y: 0 }, 5, 1);
  // As the news come before the drawing, which clears away what flew about in the old room.
  particles.happened({ t: 'room', room: 1 });
  particles.happened({ t: 'topple' });
  particles.clear();
  expect(particles.shape.children.some((c) => c.visible)).toBe(false);
  expect(particles.shake).toBeGreaterThan(0.2);
  for (let i = 0; i < 60; i++) particles.draw(DT);
  expect(particles.shake).toBeLessThan(0.01);
});
