import { crookedSteeple, type Chapter } from '../sim/levels';
import { testClimb } from '../sim/levels/climb';

/** `?climb` in the address: the tall tower, to try out, in place of the chapter. */
const triesClimb = new URLSearchParams(globalThis.location?.search ?? '').has('climb');

/** What is played on this page. */
export const played: Chapter = triesClimb ? testClimb : crookedSteeple;

/** An address on which the same is played, also for the friend. */
export const addressOf = (path: string): string => (triesClimb ? `${path}?climb` : path);
