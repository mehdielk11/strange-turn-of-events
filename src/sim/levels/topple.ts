import { toppled, type Room } from '../room';
import { greatBell } from './greatBell';

const lying = toppled(greatBell);
/** What was the right wall. */
const floor = lying.exit.y - lying.exit.hh;

/**
 * The same tower on its side: up became right, so its skylight is a door now. The two tumble out of the last room into it,
 * get up and walk out. The places to start from are for who asks for a reset.
 */
export const topple: Room = {
  ...lying,
  name: 'The Topple',
  spawns: [
    { x: 2.5, y: floor + 0.5 },
    { x: 3.5, y: floor + 0.5 },
  ],
  bubbles: [
    { who: 0, words: 'toppleDone', when: 'start' },
    { who: 1, words: 'toppleSorry', when: { inside: { ...lying.exit, x: lying.exit.x - 2.6 } } },
  ],
  hint: { x: lying.exit.x, y: floor + 0.5 },
};
