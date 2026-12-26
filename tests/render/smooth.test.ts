import { beforeAll, describe, expect, test } from 'vitest';
import { Motion } from '../../src/render/motion';
import { Btn, type Buttons } from '../../src/sim/buttons';
import type { Vec } from '../../src/sim/math';
import { greyRoom } from '../../src/sim/levels/grey';
import { flatRoom, type Box, type Room } from '../../src/sim/room';
import { HERO_HALF_HEIGHT, HERO_RADIUS } from '../../src/sim/tuning';
import { initSim } from '../../src/sim/world';
import { start } from '../net/helpers';
import { randomButtons } from '../sim/helpers';

beforeAll(initSim);

test.each([60, 144, 240])('on a %i Hz screen a hero runs evenly and jumps in a smooth curve', (hz) => {
  const d = start({}, 1, [flatRoom]);
  for (const side of d.sides) side.holds(() => 0);
  d.run(500);
  const [a, b] = d.sides;
  const motion = new Motion(() => flatRoom.boxes);
  const frames = (count: number) =>
    Array.from({ length: count }, () => {
      d.ms += 1000 / hz;
      b.frame();
      a.frame();
      return motion.draw(a.world.view(), a.session.ahead, 1 / hz).heroes[0].pos;
    });

  a.holds(() => Btn.Right);
  frames(Math.ceil(hz * 0.3));
  // Not so far that the chain tightens.
  const run = frames(hz / 2);
  // 5 m/s, in equal steps (within the 0.001 mm that positions are rounded to), although most frames run no tick at all.
  run.slice(1).forEach((p, i) => expect(p.x - run[i].x).toBeCloseTo(5 / hz, 5));

  a.holds(() => Btn.Right | Btn.Jump);
  const jump = frames(Math.ceil(hz * 0.6)).filter((p) => p.y > 0.7);
  expect(jump.length).toBeGreaterThan(hz * 0.4);
  // Gravity takes 0.42 m/s a tick. From frame to frame the speed changes by no more than that.
  const rise = jump.slice(1).map((p, i) => (p.y - jump[i].y) * hz);
  rise.slice(1).forEach((v, i) => expect(Math.abs(v - rise[i])).toBeLessThan(0.43));
});

/** One frame of player 0: Wren, their own hero, as drawn, as it is at that moment, and whether the frame corrected her. */
type Frame = { shown: Vec; real: Vec; corrected: boolean; tick: number };

/** What player 0 sees with these buttons for each tick, at this ping. */
function watch(room: Room, ping: number, ms: number, wren: (tick: number) => Buttons, bodkin: (tick: number) => Buttons): Frame[] {
  const d = start({ oneWayMs: ping / 2 }, 5, [room]);
  const [a, b] = d.sides;
  a.holds(wren);
  b.holds(bodkin);
  const motion = new Motion(() => room.boxes);
  let corrected = false;
  a.onCorrected = (was, is) => {
    corrected ||= was.heroes[0].pos.x !== is.heroes[0].pos.x || was.heroes[0].pos.y !== is.heroes[0].pos.y;
    motion.correct(was, is);
  };
  const frames: Frame[] = [];
  d.run(ms, (player) => {
    if (player !== 0) return;
    const view = a.world.view();
    const shown = motion.draw(view, a.session.ahead, 1 / 60).heroes[0].pos;
    // A drawing that knows of nothing earlier has nothing to smooth.
    const real = new Motion(() => room.boxes).draw(view, a.session.ahead, 1 / 60).heroes[0].pos;
    frames.push({ shown, real, corrected, tick: view.tick });
    corrected = false;
  });
  return frames;
}

const apart = (a: Vec, b: Vec): number => Math.hypot(a.x - b.x, a.y - b.y);

describe('the own hero when the partner acts late', () => {
  const room: Room = { ...flatRoom, spawns: [{ x: 0, y: 0.5 }, { x: 4, y: 0.5 }] };
  const tugAt = 60;
  const tugs = (tick: number): Buttons => (tick >= tugAt && tick < tugAt + 6 ? Btn.Tug : 0);

  test.each([100, 150, 200])('a tug moves an idle hero without a jump at %i ms ping', (ping) => {
    const frames = watch(room, ping, 2000, () => 0, tugs);
    const at = frames.findIndex((f) => f.corrected);
    expect(at).toBeGreaterThan(0);
    const steps = frames.slice(1).map((f, i) => apart(f.shown, frames[i].shown));
    // 4 m/s is 0.067 m a frame: no more than that when the news comes,
    expect(steps[at - 1]).toBeLessThan(0.068);
    // and what was missed on top, spread over 100 ms.
    const missed = apart(frames[at].shown, frames[at].real);
    expect(missed).toBeGreaterThan(0.1);
    expect(Math.max(...steps)).toBeLessThan(0.068 + missed / 6);
    const later = frames[at + 8];
    expect(apart(later.shown, later.real)).toBeLessThan(1e-9);
  });

  test.each([0, 50, 100, 150, 200, 300])('own presses show in full in the frame in which they act, at %i ms ping', (ping) => {
    let duringCorrection = 0;
    // At all moments around the tug, so also in the very frame that corrects it and while the hero still slides.
    const idle = watch(room, ping, 1700, () => 0, tugs);
    for (let pressAt = tugAt; pressAt < tugAt + 24; pressAt++) {
      for (const press of [Btn.Jump, Btn.Left]) {
        const name = `button ${press} at tick ${pressAt}`;
        const pressed = watch(room, ping, 1700, (tick) => (tick >= pressAt ? press : 0), tugs);
        const first = pressed.findIndex((f, i) => apart(f.real, idle[i].real) > 1e-9);
        // A jump first shows in the frame that runs tick `pressAt` + 2: the delay that every press has. While she slides
        // or brakes, Left may change nothing for a while.
        if (press === Btn.Jump) {
          expect(pressed[first].tick, name).toBeGreaterThanOrEqual(pressAt + 3);
          expect(pressed[first - 1].tick, name).toBeLessThan(pressAt + 3);
        }
        for (let i = 0; i < first; i++) expect(pressed[i].shown, name).toEqual(idle[i].shown);
        const moved = { x: pressed[first].shown.x - idle[first].shown.x, y: pressed[first].shown.y - idle[first].shown.y };
        expect(moved.x, name).toBeCloseTo(pressed[first].real.x - idle[first].real.x, 4);
        expect(moved.y, name).toBeCloseTo(pressed[first].real.y - idle[first].real.y, 4);
        if (apart(pressed[first].shown, pressed[first].real) > 0.01) duringCorrection++;
      }
    }
    // At 50 ms and less the partner's presses, which also wait 2 ticks, come early enough.
    if (ping >= 100) expect(duringCorrection).toBeGreaterThan(5);
  }, 60_000);

  test('is never drawn inside a box when it is not in one', () => {
    /** How far a hero's outline reaches into the box. */
    const into = (p: Vec, b: Box): number =>
      HERO_RADIUS - Math.hypot(Math.max(0, Math.abs(p.x - b.x) - b.hw), Math.max(0, Math.abs(p.y - b.y) - b.hh - HERO_HALF_HEIGHT));
    let smoothed = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const places = [{ x: -3.5, y: 3.1 }, { x: -0.5, y: 4.5 }, { x: 6.3, y: 3.1 }, { x: 8, y: 4.4 }];
      const { x, y } = places[seed % places.length];
      const random = randomButtons(seed);
      const script = Array.from({ length: 1200 }, random);
      const from = { ...greyRoom, spawns: [{ x: x - 0.1, y }, { x: x + 0.1, y }] } satisfies Room;
      const frames = watch(from, 200, 15_000, (t) => script[t]?.[0] ?? 0, (t) => script[t]?.[1] ?? 0);
      for (const { shown, real } of frames) {
        if (apart(shown, real) > 0.05) smoothed++;
        for (const b of greyRoom.boxes) expect(into(shown, b)).toBeLessThan(Math.max(0, into(real, b)) + 0.001);
      }
    }
    expect(smoothed).toBeGreaterThan(100);
  }, 60_000);
});
