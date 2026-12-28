import { expect, test } from 'vitest';
import { BODKIN, footAt, gripOf, HeroPose, reach, WREN, type Around } from '../../src/render/heroPose';
import { CLIMB_SPEED, DT, PULL_TICKS } from '../../src/sim/tuning';
import type { HeroView } from '../../src/sim/world';

const hero = (change: Partial<HeroView> = {}): HeroView => ({
  pos: { x: 0, y: 0.5 }, vel: { x: 0, y: 0 }, grounded: true, bracing: false, heavy: false, grabbing: false, grip: 1, glowing: false, sinceJump: 30, tugWait: 0, climb: null, edge: null, ...change,
});
const around: Around = { chain: { x: 1, y: 0 }, toHold: 3, taut: false, wall: { side: 1, gap: 0.3, top: 5, bottom: -5 }, partner: { x: 3, y: 0.5 }, cheer: false };

test('two bones reach a place, or as far as they can towards it', () => {
  const { joint, end } = reach({ x: 0, y: 0 }, { x: 10, y: 20 }, 16, 14, 1);
  expect(end.x).toBeCloseTo(10);
  expect(end.y).toBeCloseTo(20);
  expect(Math.hypot(joint.x, joint.y)).toBeCloseTo(16);
  expect(Math.hypot(joint.x - end.x, joint.y - end.y)).toBeCloseTo(14);
  const far = reach({ x: 0, y: 0 }, { x: 0, y: 99 }, 16, 14, 1);
  expect(far.end.y).toBeCloseTo(30, 1);
});

test('a foot on the ground goes back evenly, and one in the air comes to where that began', () => {
  expect(footAt(0, 0.4, 40, 10)).toMatchObject({ x: 20, y: 0 });
  expect(footAt(0.2, 0.4, 40, 10).x).toBeCloseTo(0);
  expect(footAt(0.4, 0.4, 40, 10).x).toBeCloseTo(-20);
  expect(footAt(0.999, 0.4, 40, 10).x).toBeCloseTo(20, 1);
});

test.each([['Wren', WREN], ['Bodkin', BODKIN]])('%s runs on feet that do not slide, on the floor', (_, build) => {
  for (const speed of [1.5, 5]) {
    const pose = new HeroPose(build);
    let x = 0;
    let was: number | null = null;
    let steps = 0;
    for (let i = 0; i < 240; i++) {
      x += speed * DT;
      const body = pose.take(hero({ pos: { x, y: 0.5 }, vel: { x: speed, y: 0 } }), around, DT);
      const { end } = body.nearLeg;
      expect(end.y).toBeLessThan(50 - build.ankle + 0.2);
      const isDown = end.y > 50 - build.ankle - 0.05;
      const place = x * 100 + end.x;
      if (i > 60 && isDown && was !== null) {
        expect(Math.abs(place - was)).toBeLessThan(1);
        steps++;
      }
      was = isDown ? place : null;
    }
    expect(steps).toBeGreaterThan(20);
  }
});

test('who stands or braces has both soles on the floor, and who hangs has both hands on the chain', () => {
  for (const build of [WREN, BODKIN]) {
    const pose = new HeroPose(build);
    for (const change of [{}, { bracing: true }, { heavy: true }]) {
      let body = pose.take(hero(change), around, DT);
      for (let i = 0; i < 90; i++) body = pose.take(hero(change), around, DT);
      for (const leg of [body.nearLeg, body.farLeg]) expect(leg.end.y).toBeCloseTo(50 - build.ankle, 0);
    }
    const hangs = hero({ grounded: false });
    let body = pose.take(hangs, { ...around, chain: { x: 0, y: 1 }, taut: true }, DT);
    for (let i = 0; i < 90; i++) body = pose.take(hangs, { ...around, chain: { x: 0, y: 1 }, taut: true }, DT);
    expect(pose.doing).toBe('hang');
    for (const arm of [body.nearArm, body.farArm]) {
      expect(Math.abs(arm.end.x)).toBeLessThan(2);
      expect(arm.end.y).toBeLessThan(body.shoulder.y - 10);
    }
  }
});

test.each([['Wren', WREN], ['Bodkin', BODKIN]])('%s climbs hand over hand: the hand that holds stays where it is on the chain, and both legs work', (_, build) => {
  for (const wall of [null, { side: 1, gap: 0.27, top: 1, bottom: -5 } as const]) {
    const pose = new HeroPose(build);
    let y = 0;
    const feet: number[] = [];
    const held: number[][] = [];
    // The chain counts as slack all the while: it gets shorter faster than it is pulled tight.
    for (let i = 0; i < 6 * PULL_TICKS; i++) {
      const climb = (i / PULL_TICKS) % 2;
      const share = ((i % PULL_TICKS) + 0.5) / PULL_TICKS;
      const body = pose.take(hero({ pos: { x: 0, y }, grounded: false, climb }), { ...around, chain: { x: 0, y: 1 }, taut: false, wall }, DT);
      expect(pose.doing).toBe('climb');
      const arm = climb < 1 ? body.nearArm : body.farArm;
      if (i >= PULL_TICKS) {
        expect(Math.abs(arm.end.x)).toBeLessThan(3);
        (held[Math.floor(i / PULL_TICKS)] ??= []).push(y * 100 - arm.end.y);
        expect(gripOf(build, climb) * 100).toBeCloseTo(-arm.end.y, -0.7);
      }
      feet.push(body.nearLeg.end.y);
      y += CLIMB_SPEED * 6 * share * (1 - share) * DT;
    }
    for (const places of held.filter(Boolean)) expect(Math.max(...places) - Math.min(...places)).toBeLessThan(4);
    expect(Math.max(...feet) - Math.min(...feet)).toBeGreaterThan(10);
  }
});

test('over an edge the hands are on it, and at the end both feet are', () => {
  for (const build of [WREN, BODKIN]) {
    const pose = new HeroPose(build);
    const edge = { x: 0.27, y: 0 };
    const at = (x: number, y: number) => pose.take(hero({ pos: { x, y }, grounded: false, climb: 0.5, edge }), { ...around, taut: false }, DT);
    let body = at(0, -0.4);
    for (let i = 0; i < 20; i++) body = at(0, -0.4);
    for (const arm of [body.nearArm, body.farArm]) {
      expect(arm.end.y).toBeCloseTo(-40, -1);
      expect(Math.abs(arm.end.x - 27)).toBeLessThan(6);
    }
    for (let i = 0; i < 40; i++) body = at(0.5, 0.52);
    for (const leg of [body.nearLeg, body.farLeg]) expect(leg.end.y).toBeCloseTo(52 - build.ankle, -0.5);
  }
});
