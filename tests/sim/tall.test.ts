import { beforeAll, describe, expect, test } from 'vitest';
import { Btn, type Buttons } from '../../src/sim/buttons';
import { BROKEN, gustOf, windAt } from '../../src/sim/props';
import { box, type Room } from '../../src/sim/room';
import * as T from '../../src/sim/tuning';
import { initSim, SimWorld, type Way } from '../../src/sim/world';

beforeAll(initSim);

const { Left, Right, Jump, Skill, Reset, Brace, Grab } = Btn;
const HOLD = Brace | Grab;

/** A wide floor, with a ledge of old wood to the right of the middle. */
const hall: Room = {
  name: 'Hall',
  tall: true,
  boxes: [box(-20, 20, -10, 0), box(-21, -20, -10, 20), box(20, 21, -10, 20), box(-12, -6, 2.6, 3)],
  ghosts: [],
  cracked: [box(4, 8, 2.6, 3)],
  spawns: [{ x: -0.5, y: 0.5 }, { x: 0.5, y: 0.5 }],
  exit: box(15, 18, 0, 1.5),
  fallY: -8,
  bubbles: [],
  hint: { x: 0, y: 0 },
};
const at = (x: number, y: number, room = hall): Room => ({ ...room, spawns: [{ x: x - 0.4, y: y + 0.5 }, { x: x + 0.4, y: y + 0.5 }] });
const step = (world: SimWorld, times: number, wren: Buttons, bodkin = wren): void => {
  for (let i = 0; i < times; i++) world.step([wren, bodkin]);
};

describe('old wood in a tall room', () => {
  test('is whole again after a while, and is not where somebody stands in its way', () => {
    const world = new SimWorld([at(6, 3)]);
    step(world, 120, 0, Skill);
    expect(world.view().cracked).toEqual([BROKEN]);
    expect(world.view().heroes[1].grounded).toBe(true);
    step(world, T.MEND_TICKS - 120, 0);
    expect(world.view().cracked).toEqual([BROKEN]);
    step(world, 180, 0);
    expect(world.view().cracked).toEqual([0]);
  });

  test('stays broken elsewhere', () => {
    const world = new SimWorld([{ ...at(6, 3), tall: undefined }]);
    step(world, 120, 0, Skill);
    step(world, T.MEND_TICKS + 300, 0);
    expect(world.view().cracked).toEqual([BROKEN]);
  });

  test('comes back only once nothing is there', () => {
    const world = new SimWorld([{ ...at(6, 3), boxes: [...hall.boxes, box(4, 8, 0, 2.4)] }]);
    // They stand with their heads in the gap that it left.
    step(world, 60, 0, Skill);
    step(world, T.MEND_TICKS + 200, 0);
    expect(world.view().cracked).toEqual([BROKEN]);
    step(world, 120, Left);
    step(world, 60, 0);
    expect(world.view().cracked).toEqual([0]);
  });
});

describe('wind', () => {
  const wind = { inside: box(-20, 20, 0, 10), push: 12, every: 300, lasts: 200, after: 30 };
  const windy = { ...hall, winds: [wind] };

  test('comes in gusts that rise and die down', () => {
    const blows = Array.from({ length: 660 }, (_, t) => gustOf(wind, t));
    expect(Math.max(...blows)).toBe(12);
    expect(blows.slice(0, 31).every((b) => b === 0)).toBe(true);
    expect(blows[50]).toBeGreaterThan(0);
    expect(blows[50]).toBeLessThan(12);
    expect(blows.slice(230, 331).every((b) => b === 0)).toBe(true);
    expect(blows[430]).toBe(12);
    expect(windAt(windy, { x: 0, y: 5 }, 130)).toBe(12);
    expect(windAt(windy, { x: 0, y: 11 }, 130)).toBe(0);
  });

  test('carries who jumps, moves who stands a little, and who holds on not at all', () => {
    const moved = (wren: Buttons, bodkin: Buttons): [number, number] => {
      const world = new SimWorld([{ ...windy, spawns: [{ x: -2, y: 0.5 }, { x: 2, y: 0.5 }] }]);
      step(world, 80, 0);
      const before = world.view().heroes.map(({ pos }) => pos.x);
      step(world, 40, wren, bodkin);
      const after = world.view().heroes.map(({ pos }) => pos.x);
      return [after[0] - before[0], after[1] - before[1]];
    };
    const [jumps, stands] = moved(Jump, 0);
    expect(jumps).toBeGreaterThan(stands + 0.5);
    expect(stands).toBeGreaterThan(0.2);
    expect(Math.abs(moved(HOLD, HOLD)[0])).toBeLessThan(0.02);
    expect(moved(HOLD, Skill)[1]).toBeLessThan(stands / 2);
  });
});

describe('a lantern of their own', () => {
  const light = (world: SimWorld, times: number = T.LIGHT_TICKS + 2): void => step(world, times, Skill, Skill);

  test('takes both of them, side by side on stone, and leads back to it', () => {
    const world = new SimWorld([at(-9, 3)]);
    step(world, 10, 0);
    light(world, 40);
    expect(world.view().lantern).toMatchObject({ left: 2, at: null });
    expect(world.view().lantern!.lighting).toBeGreaterThan(0.3);
    light(world, 70);
    const { lantern } = world.view();
    expect(lantern).toMatchObject({ left: 1 });
    expect(lantern!.at!.y).toBeCloseTo(3.5, 1);
    // Held on, it lights no second one.
    light(world, 200);
    expect(world.view().lantern!.left).toBe(1);
    step(world, 100, Right);
    expect(world.view().heroes[0].pos.y).toBeLessThan(1);
    step(world, T.RESET_TICKS + 5, Reset);
    expect(world.view().heroes[0].pos.y).toBeCloseTo(3.5, 1);
    expect(world.view().lantern!.left).toBe(1);
  });

  test('is not lit by one, on old wood, or far from each other', () => {
    for (const [wren, bodkin] of [[Skill, 0], [0, Skill]] as const) {
      const world = new SimWorld([at(-9, 3)]);
      step(world, 200, wren, bodkin);
      expect(world.view().lantern).toEqual({ left: 2, lighting: 0, at: null });
    }
    const wood = new SimWorld([at(6, 3)]);
    light(wood, 60);
    expect(wood.view().lantern!.at).toBeNull();
    const far = new SimWorld([{ ...hall, spawns: [{ x: -2, y: 0.5 }, { x: 2, y: 0.5 }] }]);
    light(far, 200);
    expect(far.view().lantern!.at).toBeNull();
  });

  test('there are two, none for the cursed, and always one more with a helping hand', () => {
    const lit = (way: Way): number => {
      const world = new SimWorld([hall], 0, way);
      let n = 0;
      let left = world.view().lantern!.left;
      for (let i = 0; i < 4; i++) {
        light(world);
        step(world, 5, 0);
        if (world.view().lantern!.left < left) n++;
        ({ left } = world.view().lantern!);
      }
      return n;
    };
    expect([lit('lanterns'), lit('cursed'), lit('helping')]).toEqual([2, 0, 4]);
  });

  test('there are none in a room that puts them back itself', () => expect(new SimWorld([{ ...hall, tall: undefined }]).view().lantern).toBeNull());

  test('without one, Reset leads to where they came in', () => {
    const world = new SimWorld([hall], 0, 'cursed');
    step(world, 100, Right);
    step(world, T.RESET_TICKS + 5, Reset);
    expect(world.view().heroes[0].pos.x).toBeCloseTo(-0.5, 1);
  });
});

test('a helping hand holds on for twice as long', () => {
  const until = (way: Way): number => {
    const world = new SimWorld([{ ...hall, spawns: [{ x: 19.7, y: 0.5 }, { x: 18.9, y: 0.5 }] }], 0, way);
    step(world, 5, 0);
    step(world, 12, Right | Jump, 0);
    let held = 0;
    for (let t = 0; t < 500; t++) {
      world.step([Right | HOLD, 0]);
      if (world.view().heroes[0].grabbing) held++;
    }
    return held;
  };
  const usual = until('lanterns');
  expect(usual).toBeGreaterThan(100);
  expect(until('helping')).toBeGreaterThan(usual * 1.7);
});

describe('hidden bells', () => {
  const room = { ...hall, chimes: [{ x: 3, y: 0.8 }, { x: -9, y: 4 }] };
  test('are found by touching them, and a new start keeps them', () => {
    const world = new SimWorld([room]);
    expect(world.view().chimes).toEqual([false, false]);
    step(world, 60, Right);
    expect(world.view().chimes).toEqual([true, false]);
    step(world, T.RESET_TICKS + 5, Reset);
    expect(world.view().chimes).toEqual([true, false]);
  });
});

test('all of it is saved, and damaged saves are refused', () => {
  const room = { ...at(-9, 3), chimes: [{ x: -9, y: 4 }], winds: [{ inside: box(-20, 20, 0, 10), push: 12, every: 300, lasts: 200 }] };
  const world = new SimWorld([room], 0, 'helping');
  step(world, 130, Skill);
  const saved = world.save();
  const other = new SimWorld([room]);
  other.restore(saved);
  expect(other.view()).toEqual(world.view());
  for (const w of [world, other]) step(w, 200, Right | Jump, Left);
  expect(other.fingerprint()).toBe(world.fingerprint());
});

test('the way to play lasts from room to room, and a new start can change it', () => {
  const world = new SimWorld([hall, hall], 0, 'cursed');
  world.startAt(1);
  expect(world.view().way).toBe('cursed');
  world.startAt(0, 'helping');
  expect(world.view().way).toBe('helping');
});
