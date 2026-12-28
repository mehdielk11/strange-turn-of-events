import { firstSteps } from '../../../src/sim/levels/firstSteps';
import { ghostStairs } from '../../../src/sim/levels/ghostStairs';
import { lastBeam } from '../../../src/sim/levels/lastBeam';
import { rottenFloors } from '../../../src/sim/levels/rottenFloors';
import { sidewaysStair } from '../../../src/sim/levels/sidewaysStair';
import { Btn } from '../../../src/sim/buttons';
import type { Gap } from '../swings';

/** Every gap of the chapter that one crosses by swinging while the other braces. */
export const gaps: Gap[] = [
  { name: 'First Steps, first gap', room: firstSteps, edge: 0, top: 1.2, side: 1, way: 1, far: 2, anchors: [0, 1] },
  { name: 'First Steps, second gap', room: firstSteps, edge: 6.9, top: 1.7, side: 1, way: 1, far: 8.9, anchors: [0, 1] },
  { name: 'Rotten Floors, over the pit', room: rottenFloors, edge: 4, top: -2.8, side: 1, way: 1, far: 6, anchors: [0], breaks: { at: 1, until: -2.9 } },
  { name: 'Rotten Floors, down the shaft', room: rottenFloors, edge: 13.6, top: -1.1, side: 1, way: -1, far: 12.3, anchors: [0], breaks: { at: 1, until: -2.4 } },
  { name: 'Ghost Stairs, over the pit', room: ghostStairs, edge: 5, top: 3.75, side: 1, way: 1, far: 6.9, anchors: [0, 1], holds: [Btn.Skill, 0] },
  { name: 'Sideways Stair, first window', room: sidewaysStair, edge: 0, top: 1.2, side: 1, way: 1, far: 2, anchors: [0, 1] },
  // Only she can go first: the other side is there in her light.
  { name: 'Sideways Stair, last window', room: sidewaysStair, edge: 20.5, top: 1.7, side: 1, way: 1, far: 22.5, anchors: [1], holds: [Btn.Skill, 0] },
  { name: 'Last Beam, the end of the tower', room: lastBeam, edge: 23, top: -3.4, side: 1, way: 1, far: 25, anchors: [0, 1] },
];
