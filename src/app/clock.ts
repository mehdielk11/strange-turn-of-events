/** Milliseconds since 1970, evenly. The same for all pages on this computer, and across reloads. */
export const now = (): number => performance.timeOrigin + performance.now();
