import { tower, type Chapter } from '../sim/levels';
import { WAYS, type Way } from '../sim/world';

/** What is played on this page. */
export const played: Chapter = tower;

/** The way that an address asks for: `?way=cursed`. Without one, or with one that does not exist, it is the first. */
export const wayIn = (search: string): Way => WAYS.find((way) => way === new URLSearchParams(search).get('way')) ?? WAYS[0];

/** The way of playing on this page. It is only in the address, so that a link and a page loaded again have it too. */
export const way = (): Way => wayIn(globalThis.location?.search ?? '');

/** An address on which the same is played, also for the friend. */
export const addressOf = (path: string, how = way()): string => (how === WAYS[0] ? path : `${path}?way=${how}`);
