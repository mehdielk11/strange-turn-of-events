import type { Graphics } from 'pixi.js';
import type { Vec } from '../sim/math';

/** Shapes are drawn at this many pixels per metre and scaled to the camera's zoom. On the screen, y points down. */
export const PX = 100;

export const COLOR = {
  back: 0x232831,
  grid: 0x2e3541,
  box: 0x687182,
  boxEdge: 0xa9b3c2,
  ink: 0x12151a,
  wren: 0xff8c32,
  bodkin: 0x4a9cf5,
  iron: 0x3a4456,
  light: 0xf6f3ea,
  chain: 0xaab4c3,
  tight: 0xffe3a0,
  exit: 0x7bd88f,
  ghost: 0xb9a5ff,
  lamp: 0xffe08a,
  cracked: 0x9a7650,
  crackedEdge: 0xd3ae7f,
  bronze: 0xd9a441,
  danger: 0xff6b5e,
};

export const approach = (from: number, to: number, step: number): number =>
  from < to ? Math.min(to, from + step) : Math.max(to, from - step);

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
