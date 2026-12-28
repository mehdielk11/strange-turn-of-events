import { box } from '../room';
import { tallClimb } from './tall';

/** The six climbs, 50 m each. What a room before each has shown, it asks for again, high up, where a fall is real. */

/** Swing, catch, climb: gaps that grow, and nothing else. */
export const cellar = tallClimb({
  name: 'The Long Cellar',
  up: 0,
  half: 8,
  legs: [
    { side: 1, from: 0, stairs: [1.2, 2.5, 3.8, 5.1, 6.4], slab: 7.4 },
    { side: -1, from: 8.6, gap: 3.8, stairs: [10.3, 11.6, 12.9, 14.2, 15.5], slab: 16.5 },
    { side: 1, from: 17.7, gap: 4.2, stairs: [19.4, 20.7, 22, 23.3, 24.6], slab: 25.6 },
    { side: -1, from: 26.8, gap: 4.5, stairs: [28.5, 29.7, 31], slab: 32 },
    { side: 1, from: 33.2, gap: 4.8, stairs: [34.9, 36.2, 37.5, 38.8, 40.1], slab: 41.1 },
    { side: -1, from: 42.3, gap: 5.1, stairs: [44, 45.3, 46.5], slab: 47.5 },
  ],
  chimes: [{ x: 1, y: 11.4 }, { x: 2.6, y: 38.8 }],
  bubbles: [
    { who: 1, words: 'climbStart', when: 'start' },
    { who: 0, words: 'climbFling', when: { inside: box(-0.5, 1.2, 7.4, 9) } },
    { who: 1, words: 'climbAgain', when: { inside: box(-1.2, 0.5, 16.5, 18.1) } },
    { who: 0, words: 'climbMiddle', when: { inside: box(-0.5, 1.2, 25.6, 27.2) } },
    { who: 1, words: 'climbTop', when: { inside: box(-1.2, 0.5, 47.5, 49) } },
  ],
  hint: { x: 4.1, y: 1.2 },
});

/** Bodkin's weight: what he stands on is old wood, and twice the way on is below a floor. */
export const rottenClimb = tallClimb({
  name: 'The Rotten Climb',
  up: 50,
  half: 8,
  legs: [
    { side: 1, from: 0, stairs: [1.2, [2.5, 'wood'], 3.8, [5.1, 'wood'], 6.4], slab: 7.4 },
    { side: -1, from: 8.6, stairs: [10.3, 11.6, 12.8, 14.1, 15.3, 16.6, 17.8], slab: 15.4, gate: 'trapdoor' },
    { side: 1, from: 16.6, gap: 4.7, landing: 'wood', stairs: [18.3, [19.7, 'wood'], [21.1, 'wood'], [22.5, 'wood'], 23.9], slab: 24.9 },
    { side: -1, from: 26.1, gap: 4.9, stairs: [27.8, [29.1, 'wood'], 30.3], slab: [31.3, 'wood'] },
    { side: 1, from: 32.5, gap: 5, stairs: [34.2, 35.5, 36.7, 38, 39.2, 40.5, 41.7], slab: 39.3, gate: 'trapdoor' },
    { side: -1, from: 40.5, gap: 5.1, landing: 'wood', stairs: [42.2, [43.4, 'wood'], [44.7, 'wood'], [46, 'wood'], 47.2], slab: 48.2 },
  ],
  chimes: [{ x: -1, y: 20 }, { x: -2.6, y: 29.1 }],
  bubbles: [
    { who: 1, words: 'rottenStart', when: 'start' },
    { who: 0, words: 'rottenDoor', when: { inside: box(-4.8, -1.2, 17.6, 19.1) } },
    { who: 1, words: 'rottenThrough', when: { inside: box(-3.2, 0.5, 15.4, 16.6) } },
    { who: 0, words: 'rottenHigh', when: { inside: box(-0.5, 1.2, 24.9, 26.4) } },
    { who: 1, words: 'rottenTop', when: { inside: box(-1.2, 0.5, 48.2, 49.8) } },
  ],
  hint: { x: 4.1, y: 1.2 },
  hints: [
    { inside: box(-8, 1, 8.6, 16.6), at: { x: -2.2, y: 17.6 } },
    { inside: box(-1, 8, 32.3, 40.2), at: { x: 2.2, y: 41.5 } },
  ],
});

/** Wren's light: to walk by, to be held up by, and to land in. */
export const ghostClimb = tallClimb({
  name: 'The Ghost Climb',
  up: 100,
  half: 10,
  legs: [
    { side: -1, from: 0, stairs: [1.2, [2.5, 'ghost'], 3.8, [5.1, 'ghost'], 6.4], slab: 7.4 },
    { side: 1, from: 8.6, gap: 5, stairs: [10.3, [11.6, 'ghost'], [12.8, 'ghost'], [14.1, 'ghost'], 15.3], slab: [16.3, 'ghost'] },
    { side: -1, from: 17.5, gap: 5.5, stairs: [19.2, [20.4, 'ghost'], 21.6, [22.8, 'ghost'], 24], slab: 25 },
    { side: 1, from: 26.2, gap: 5, landing: 'ghost', stairs: [27.9, [29.1, 'ghost'], 30.3], slab: 31.3 },
    { side: -1, from: 32.5, gap: 6, stairs: [34.2, [35.4, 'ghost'], [36.7, 'ghost'], [37.9, 'ghost'], [39.2, 'ghost']], slab: [40.2, 'ghost'] },
    { side: 1, from: 41.4, landing: 'ghost', gap: 5.5, stairs: [43.1, [44.4, 'ghost'], [45.6, 'ghost'], [46.9, 'ghost'], 48.1], slab: 49.1 },
  ],
  chimes: [{ x: -4.6, y: 5.1 }, { x: 1, y: 28.8 }],
  bubbles: [
    { who: 0, words: 'ghostlyStart', when: 'start' },
    { who: 1, words: 'ghostlySlab', when: { inside: box(1.3, 3.3, 16.3, 17.8) } },
    { who: 0, words: 'ghostlyLanding', when: { inside: box(-3.3, -1.3, 25, 26.6) } },
    { who: 1, words: 'ghostlyAgain', when: { inside: box(5, 10, 27.9, 29.4) } },
    { who: 0, words: 'ghostlyTop', when: { inside: box(1.3, 3.3, 49.1, 50.7) } },
  ],
  hint: { x: -9, y: 2.5 },
  hints: [{ inside: box(-3.3, -1.3, 25, 26.8), at: { x: 7.5, y: 26.2 } }],
});

/** The hoists for the bells: he goes down, and she goes up. */
export const bellLoft = tallClimb({
  name: 'The Bell Loft',
  up: 150,
  half: 10,
  legs: [
    { side: 1, from: 0, stairs: [1.3, 2.6, 3.9, 5.1, 6.4, 7.7, 9, 10.2, 11.5], slab: 9.3, gate: 'hoist' },
    { side: -1, from: 10.5, stairs: [12.2, 13.5, 14.8, 16.1, 17.4], slab: 18.4 },
    { side: 1, from: 19.6, gap: 5.5, stairs: [21.3, 22.5, 23.8], slab: 24.8 },
    { side: -1, from: 26, gap: 5.5, stairs: [27.7, 29, 30.2, 31.5, 32.7, 34, 35.2], slab: 33, gate: 'hoist' },
    { side: 1, from: 34.2, gap: 4.7, stairs: [35.9, 37.2, 38.5, 39.8, 41], slab: 42 },
    { side: -1, from: 43.2, gap: 6, stairs: [44.9, 46.2, 47.4], slab: 48.4 },
  ],
  chimes: [{ x: -4.6, y: 16.1 }, { x: 1, y: 37 }],
  bubbles: [
    { who: 0, words: 'loftStart', when: 'start' },
    { who: 1, words: 'loftFloor', when: { inside: box(2.6, 7.2, 11.3, 12.8) } },
    { who: 0, words: 'loftWall', when: { inside: box(3.2, 4.2, 9.5, 10.8) } },
    { who: 1, words: 'loftAgain', when: { inside: box(-7.2, -2.6, 35, 36.5) } },
    { who: 0, words: 'loftTop', when: { inside: box(-3.3, -1.3, 48.4, 50) } },
  ],
  hint: { x: 6.5, y: 1.3 },
  hints: [
    { inside: box(2, 10, 9.2, 13.2), at: { x: 3.6, y: 11.3 } },
    { inside: box(-10, -2, 30.4, 37.2), at: { x: -3.6, y: 35 } },
  ],
});

/** The tower lies on its side, so it is wide: from ledge to ledge in the air, three flings and no stairs between. */
export const fallenClimb = tallClimb({
  name: 'The Fallen Hall',
  up: 200,
  half: 14,
  turns: 1,
  legs: [
    { side: -1, from: 0, stairs: [1.2, 2.5, [3.8, 'wood'], 5.1, 6.4], slab: 7.4, perches: [8.6, 9.8] },
    { side: 1, from: 11, stairs: [12.7, [13.9, 'ghost'], 15.2, [16.4, 'ghost'], 17.7], slab: 18.7, perches: [[19.9, 'ghost'], 21.1] },
    { side: -1, from: 22.3, stairs: [24, [25.2, 'wood'], [26.5, 'wood'], 27.7, 29], slab: 30, perches: [[31.2, 'wood'], [32.4, 'wood']] },
    { side: 1, from: 33.6, stairs: [35.3, [36.6, 'ghost'], [37.9, 'ghost'], [39.2, 'ghost'], 40.4], slab: 41.4, perches: [42.6, [43.8, 'ghost']] },
    { side: -1, from: 45, stairs: [46.7], slab: 47.7 },
  ],
  chimes: [{ x: 8.6, y: 16.5 }, { x: -5, y: 25 }],
  bubbles: [
    { who: 1, words: 'fallenStart', when: 'start' },
    { who: 0, words: 'fallenHall', when: { inside: box(-7.2, -5.5, 7.4, 9) } },
    { who: 1, words: 'fallenGhost', when: { inside: box(5.5, 7.2, 18.7, 20.3) } },
    { who: 0, words: 'fallenWood', when: { inside: box(-7.2, -5.5, 30, 31.6) } },
    { who: 1, words: 'fallenTop', when: { inside: box(-14, -9.4, 46.7, 48.2) } },
  ],
  hint: { x: -10, y: 1.2 },
});

/** Out of doors, up to the peak: wind, and all of it together. */
export const stormClimb = tallClimb({
  name: 'The Storm',
  up: 250,
  half: 13,
  legs: [
    { side: 1, from: 0, stairs: [1.2, 2.5, 3.8, 5.1, 6.4], slab: 7.4 },
    { side: -1, from: 8.6, gap: 5.5, stairs: [10.3, [11.5, 'wood'], 12.8, [14, 'wood'], 15.3], slab: 16.3 },
    { side: 1, from: 17.5, gap: 9.6, stairs: [19.2, [20.4, 'ghost'], 21.6, [22.8, 'ghost'], 24], slab: 25 },
    { side: -1, from: 26.2, landing: 'ghost', gap: 6, stairs: [27.9, 29.1, 30.3], slab: 31.3 },
    { side: 1, from: 32.5, gap: 9.6, stairs: [34.2, 35.5, 36.7, 38, 39.2, 40.5, 41.7], slab: 39.3, gate: 'trapdoor' },
    { side: -1, from: 40.5, gap: 6.5, stairs: [42.2, [43.4, 'ghost'], 44.7, [46, 'wood'], 47.2], slab: 48.2 },
  ],
  winds: [
    // Against them: wait for it to die down.
    { inside: box(-6, 4.3, 7.5, 12.8), push: 10, every: 420, lasts: 220, after: 60 },
    // With them: too far without it.
    { inside: box(-5, 13, 11.8, 21.1), push: 13, every: 480, lasts: 280, after: 120 },
    // On the stairs: hold on.
    { inside: box(7, 13, 21.2, 24.6), push: -14, every: 360, lasts: 150 },
    { inside: box(-6, 4.3, 24.6, 30.4), push: 10, every: 420, lasts: 200 },
    { inside: box(-5, 13, 26.9, 36.2), push: 13, every: 480, lasts: 280, after: 200 },
    { inside: box(-13, -6, 42.5, 47), push: 12, every: 360, lasts: 150 },
  ],
  chimes: [{ x: -7.6, y: 14.1 }, { x: -4, y: 43.2 }],
  bubbles: [
    { who: 0, words: 'stormStart', when: 'start' },
    { who: 1, words: 'stormWait', when: { inside: box(4.3, 6.3, 7.4, 9) } },
    { who: 0, words: 'stormWith', when: { inside: box(-6.3, -4.3, 16.3, 17.8) } },
    { who: 1, words: 'stormHold', when: { inside: box(8, 13, 21.6, 23.1) } },
    { who: 0, words: 'stormPeak', when: { inside: box(-6.3, -4.3, 48.2, 49.8) } },
    { who: 1, words: 'stormTop', when: { inside: box(1.7, 7, 49.2, 50.8) } },
  ],
  hint: { x: 9.1, y: 1.2 },
});

export const climbs = [cellar, rottenClimb, ghostClimb, bellLoft, fallenClimb, stormClimb];
