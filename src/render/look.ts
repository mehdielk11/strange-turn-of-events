import type { Graphics } from 'pixi.js';
import type { Vec } from '../sim/math';

export { COLOR } from './palette';

/** Shapes are drawn at this many pixels per metre and scaled to the camera's zoom. On the screen, y points down. */
export const PX = 100;

export const approach = (from: number, to: number, step: number): number =>
  from < to ? Math.min(to, from + step) : Math.max(to, from - step);

/** Goes most of the way to `to` in `time` seconds, fast at first. */
export const ease = (from: number, to: number, dt: number, time: number): number => to + (from - to) * Math.exp(-dt / time);

export const clamp = (n: number, low: number, high: number): number => Math.max(low, Math.min(high, n));

/** Adds dashes along a closed line to `g`; places are in pixels. */
export function dashes(g: Graphics, corners: Vec[], dash: number, gap: number): Graphics {
  corners.forEach((a, i) => {
    const b = corners[(i + 1) % corners.length];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    // As many as fit, with a dash at both ends of each side.
    const count = Math.max(1, Math.round((length + gap) / (dash + gap)));
    const step = (length + gap) / count;
    const at = (s: number): [number, number] => [a.x + ((b.x - a.x) * s) / length, a.y + ((b.y - a.y) * s) / length];
    for (let n = 0; n < count; n++) g.moveTo(...at(n * step)).lineTo(...at(Math.min(length, n * step + step - gap)));
  });
  return g;
}
