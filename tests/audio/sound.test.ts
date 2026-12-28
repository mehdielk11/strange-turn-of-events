import { beforeAll, expect, test } from 'vitest';
import type { GameEvent } from '../../src/app/events';
import { News } from '../../src/app/news';
import { NAMES, clipOf, kindsOf, type Clip, type SoundName } from '../../src/audio/effects';
import type { Engine, Play, Voice } from '../../src/audio/engine';
import { Sound } from '../../src/audio/sound';
import { Btn, type Buttons } from '../../src/sim/buttons';
import { DT } from '../../src/sim/tuning';
import { initSim, SimWorld, type WorldView } from '../../src/sim/world';
import { block, roomOf } from '../sim/helpers';

beforeAll(initSim);

const nameOf = new Map<Clip, SoundName>();
beforeAll(() => {
  for (const name of NAMES) for (let kind = 0; kind < kindsOf(name); kind++) nameOf.set(clipOf(name, kind), name);
});

/** An engine that only writes down what it is to play. */
function deaf() {
  const played: { name: SoundName; at: number; play: Play }[] = [];
  /** The loops that nobody has ended yet. */
  const going = new Map<unknown, SoundName>();
  const engine = {
    now: 0,
    isSilent: false,
    setQuiet: (quiet: boolean) => (engine.isSilent = quiet),
    play: (clip: Clip, play: Play) => {
      if (engine.isSilent) return null;
      played.push({ name: nameOf.get(clip)!, at: play.at ?? engine.now, play });
      const voice = { set: () => {}, isCut: false };
      if (clip.loop) going.set(voice, nameOf.get(clip)!);
      return voice;
    },
    end: (voice: Voice) => void going.delete(voice),
  };
  return { engine, played, loops: () => [...going.values()].sort(), going, count: (name: SoundName) => played.filter((p) => p.name === name).length };
}

const flat = roomOf([block(-40, 40, -1, 0)], [{ x: -1, y: 0.5 }, { x: 1, y: 0.5 }], { name: 'Flat' });
/** One player's game, without a partner to wait for. */
function play(script: [Buttons, Buttons, ticks: number][], chainSpeed: (view: WorldView) => number = () => 0) {
  const ears = deaf();
  const world = new SimWorld([flat]);
  const sound = new Sound(0, [flat], ears.engine as unknown as Engine);
  const news = new News(0, [flat]);
  news.listeners.push((event) => sound.hear(event));
  const session = { status: 'playing', confirmed: world.view(), confirmedTick: 0, takeConfirmed: () => [session.confirmed] };
  const frame = (): void => {
    const view = world.view();
    session.confirmed = view;
    session.confirmedTick = view.tick;
    news.tell(view, session as never);
    sound.frame(view, session as never, { sideOf: (x) => x / 6, chainSpeed: chainSpeed(view) }, DT);
    ears.engine.now += DT;
  };
  const run = (steps: typeof script): void => {
    for (const [wren, bodkin, ticks] of steps) {
      for (let i = 0; i < ticks; i++) {
        world.step([wren, bodkin]);
        frame();
      }
    }
  };
  run(script);
  return { ...ears, sound, session, run };
}

test('both walk with steps as long as their legs, and make none as they stand', () => {
  const { count, run } = play([[Btn.Right, Btn.Right, 180]]);
  // Nearly 15 m.
  expect(count('stepWren')).toBeGreaterThanOrEqual(10);
  expect(count('stepWren')).toBeLessThanOrEqual(12);
  expect(count('stepBodkin')).toBeLessThan(count('stepWren'));
  expect(count('stepBodkin')).toBeGreaterThanOrEqual(8);
  run([[0, 0, 40]]);
  const steps = count('stepWren');
  run([[0, 0, 120]]);
  expect(count('stepWren')).toBe(steps);
});

test('a jump and its landing sound once each, to the side where they are', () => {
  const { played, count } = play([[0, Btn.Jump, 5], [0, 0, 80]]);
  expect([count('jumpBodkin'), count('landBodkin'), count('landWren')]).toEqual([1, 1, 0]);
  const pan = played.find((p) => p.name === 'landBodkin')!.play.pan!;
  expect(pan).toBeGreaterThan(0);
  expect(pan).toBeLessThan(0.3);
});

test('the chain clinks as fast as its links move while it is slack, and is heard to be pulled as it tightens', () => {
  const clinks = (speed: number): number => play([[0, 0, 600]], () => speed).count('clink');
  expect(clinks(0.2)).toBe(0);
  expect(clinks(1)).toBeGreaterThan(5);
  expect(clinks(6)).toBeGreaterThan(1.8 * clinks(1));
  expect(clinks(20)).toBeLessThan(120);
  const apart = play([[Btn.Left, Btn.Right, 60]]);
  expect(apart.count('pull')).toBe(1);
  expect(apart.count('tight') + apart.count('tightSoft')).toBe(1);
  expect(play([[0, 0, 60]]).count('pull')).toBe(0);
});

test('in a pause nothing sounds, and the music goes on where it was', () => {
  const { played, session, run, engine, sound } = play([[0, 0, 300]]);
  const notes = (): number => played.filter((p) => p.play.bus === 'music').length;
  expect(notes()).toBeGreaterThan(3);
  session.status = 'paused';
  run([[Btn.Right, Btn.Jump, 1]]);
  const before = played.length;
  run([[Btn.Right, Btn.Jump, 300]]);
  sound.play('count');
  expect(played.length).toBe(before);
  session.status = 'playing';
  engine.now += 60;
  const had = notes();
  run([[0, 0, 60]]);
  // Not all that it has missed at once.
  expect(notes() - had).toBeLessThan(5);
});

/** Both are about to pull the chain tight, and Wren holds up her lantern: all that there is of loops. */
const STRAIN: [Buttons, Buttons, number][] = [[Btn.Left | Btn.Skill, Btn.Right, 20]];

test('the loops end in a pause and when the game stops, and begin again after a pause', () => {
  const { session, run, loops, sound } = play(STRAIN);
  expect(loops()).toEqual(['hum', 'pull']);
  session.status = 'paused';
  run([[Btn.Left | Btn.Skill, Btn.Right, 1]]);
  expect(loops()).toEqual([]);
  session.status = 'playing';
  run([[Btn.Left | Btn.Skill, Btn.Right, 2]]);
  expect(loops()).toEqual(['hum', 'pull']);
  sound.stop();
  expect(loops()).toEqual([]);
});

test('a loop that had to make room is let go, and begins anew', () => {
  const { run, loops, going } = play(STRAIN);
  for (const voice of [...going.keys()]) {
    (voice as { isCut: boolean }).isCut = true;
    going.delete(voice);
  }
  run([[Btn.Left | Btn.Skill, Btn.Right, 1]]);
  expect(loops()).toEqual(['hum', 'pull']);
});

test('the music is upside down in the room that fell, also for who comes in only then, and in no other', () => {
  const lying = { ...flat, turns: 1 as const };
  const ears = deaf();
  const world = new SimWorld([flat]);
  const sound = new Sound(0, [flat, lying, flat], ears.engine as unknown as Engine);
  const isTurned = (room: number): boolean => {
    const view = { ...world.view(), room };
    sound.frame(view, { status: 'playing', confirmed: view } as never, { sideOf: () => 0, chainSpeed: 0 }, DT);
    return (sound as unknown as { music: { upsideDown: boolean } }).music.upsideDown;
  };
  expect(isTurned(1)).toBe(true);
  expect(isTurned(2)).toBe(false);
  expect(isTurned(0)).toBe(false);
  expect(isTurned(1)).toBe(true);
  sound.hear({ t: 'topple' });
  expect(ears.count('topple')).toBe(1);
  expect(isTurned(1)).toBe(true);
});

test('a count and an emote are heard once each, and nobody talks', () => {
  const { played, sound, session } = play([[0, 0, 1]]);
  const before = played.length;
  const signs = { marks: [], count: '3', emotes: [null, 'laugh'] as [null, 'laugh'], made: [0, 1] as [number, number], bubble: { who: 0 as const, words: 'Oh dear. Must we?' }, crow: false };
  for (let i = 0; i < 30; i++) sound.signs(signs, session.confirmed);
  expect(played.slice(before).map((p) => p.name)).toEqual(['count', 'emote']);
  // The same once more, before it has gone.
  for (let i = 0; i < 30; i++) sound.signs({ ...signs, made: [0, 2] }, session.confirmed);
  expect(played.slice(before).map((p) => p.name)).toEqual(['count', 'emote', 'emote']);
});

test('a fault in the sound does not end the game', () => {
  const { sound, session, engine } = play([[0, 0, 1]]);
  engine.play = () => {
    throw new Error('broken');
  };
  const { warn } = console;
  const told: unknown[] = [];
  console.warn = (...args) => void told.push(args);
  sound.hear({ t: 'chainSlack', strength: 1 });
  sound.hear({ t: 'chainSlack', strength: 1 });
  sound.frame(session.confirmed, session as never, { sideOf: () => 0, chainSpeed: 5 }, DT);
  console.warn = warn;
  expect(told).toHaveLength(1);
});
