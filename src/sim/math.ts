export type Vec = { x: number; y: number };

const HALF_TURN = 3.141592653589793;

/** How much the path a-b-c turns at b, in radians: 0 when straight (or when points coincide), PI when it doubles back. */
export function turnAngle(a: Vec, b: Vec, c: Vec): number {
  const ux = b.x - a.x;
  const uy = b.y - a.y;
  const vx = c.x - b.x;
  const vy = c.y - b.y;
  const along = ux * vx + uy * vy;
  const across = Math.abs(ux * vy - uy * vx);
  const longer = Math.max(Math.abs(along), across);
  if (longer === 0) return 0;
  // Arctangent by polynomial (Abramowitz & Stegun 4.4.49, within 0.00001), so every machine gets the same bits.
  const r = Math.min(Math.abs(along), across) / longer;
  const s = r * r;
  const small = r * (0.999866 + s * (-0.3302995 + s * (0.180141 + s * (-0.085133 + s * 0.0208351))));
  const sharp = across > Math.abs(along) ? HALF_TURN / 2 - small : small;
  return along < 0 ? HALF_TURN - sharp : sharp;
}

/** FNV-1a, unsigned 32-bit. */
export function fingerprint(bytes: Uint8Array): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) {
    hash = Math.imul(hash ^ bytes[i], 0x01000193);
  }
  return hash >>> 0;
}
