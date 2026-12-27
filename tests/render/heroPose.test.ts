import { expect, test } from 'vitest';
import { BODKIN, footAt, HeroPose, reach, WREN, type Around } from '../../src/render/heroPose';
import { DT } from '../../src/sim/tuning';
import type { HeroView } from '../../src/sim/world';

const hero = (change: Partial<HeroView> = {}): HeroView => ({
  pos: { x: 0, y: 0.5 }, vel: { x: 0, y: 0 }, grounded: true, bracing: false, heavy: false, grabbing: false, grip: 1, glowing: false, sinceJump: 30, tugWait: 0, ...change,
});
const around: Around = { chain: { x: 1, y: 0 }, toHold: 3, taut: false, wall: { side: 1, gap: 0.3, top: 5 }, partner: { x: 3, y: 0.5 }, cheer: false };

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
