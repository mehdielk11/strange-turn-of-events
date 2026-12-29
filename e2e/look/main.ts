import { Application, Container, Graphics, Text } from 'pixi.js';
import type { Buttons } from '../../src/sim/buttons';
import { HeroArt } from '../../src/render/heroArt';
import { loadKits } from '../../src/render/heroParts';
import type { Around } from '../../src/render/heroPose';
import type { GameEvent } from '../../src/app/events';
import { RoomChange } from '../../src/render/roomChange';
import { Scene } from '../../src/render/scene';
import { tower } from '../../src/sim/levels';
import { climbs } from '../../src/sim/levels/climbs';
import { quarterTurn, type Room } from '../../src/sim/room';
import { DT } from '../../src/sim/tuning';
import { initSim, SimWorld, type HeroView, type WorldView } from '../../src/sim/world';
import { goAllTheWay } from '../../tests/sim/rooms/climbing';
import { solved } from '../../tests/sim/rooms/solutions';
import { Pair } from '../../tests/sim/steps';

/**
 * For look.spec.ts and for looking: one room of the tower, played by its recorded solution without a partner's window.
 * `?room=2` is the second room, `&on=1` goes on into the next one, `&turned=1` shows it on its side, `&play=1` plays at normal
 * speed. `?poses=1` shows what the heroes do, large.
 */
export type Look = {
  /** Plays on by so many ticks, drawing each, and waits for the screen. False once the room is done. */
  advance(ticks: number): Promise<boolean>;
  /** What both press from now on, instead of the recorded solution; null goes back to that. */
  press: [Buttons, Buttons] | null;
  readonly view: WorldView;
  /** Where the middles of both heroes are on the screen, in CSS pixels. */
  heroes(): { x: number; y: number }[];
  /** How long each drawing took, in ms. */
  readonly times: number[];
  readonly scene: Scene;
};
declare global {
  interface Window {
    __look?: Look;
    __poses?: boolean;
  }
}

const asked = new URLSearchParams(location.search);
const stage = document.getElementById('stage')!;
async function showRoom(n: number): Promise<void> {
  await initSim();
  const room = tower.rooms[n];
  const isTurned = asked.has('turned');
  const played = [room, ...(asked.has('on') ? [tower.rooms[n + 1]] : [])];
  const rooms = isTurned ? [quarterTurn(room)] : played;
  const scene = await Scene.create(stage, rooms);
  const world = new SimWorld(played);
  const pairs = played.map(playersOf);
  const change = new RoomChange(rooms);
  const times: number[] = [];
  let was = world.view();
  let done = false;
  const draw = (dt: number): void => {
    const view = world.view();
    const picture = change.draw(isTurned ? { ...view, heroes: turnedHeroes(view) } : view, 0, view.tick, dt);
    const from = performance.now();
    scene.draw(picture, dt);
    times.push(performance.now() - from);
  };
  const step = (): void => {
    if (!done && !isTurned) {
      world.step(look.press ?? pairs[was.room].press(was));
      const is = world.view();
      for (const event of eventsOf(was, is)) scene.happened(event);
      done = is.finished;
      was = is;
    }
    draw(DT);
  };
  const frame = (): Promise<void> => new Promise((resolve) => requestAnimationFrame(() => resolve()));
  for (let i = 0; i < 30; i++) draw(DT);
  times.length = 0;
  const look: Look = {
    press: null,
    advance: async (ticks) => {
      for (let i = 0; i < ticks; i++) step();
      await frame();
      return !done;
    },
    get view() {
      return world.view();
    },
    heroes: () => scene['heroes'].map((h) => h.figure.getGlobalPosition()).map(({ x, y }) => ({ x, y })),
    times,
    scene,
  };
  window.__look = look;
  if (asked.has('play')) {
    for (;;) {
      await frame();
      step();
    }
  }
}

/** Those who know the way: in a climb, they have been up there once already. */
function playersOf({ name }: Room): { press(view: WorldView): [Buttons, Buttons] } {
  const climb = climbs.find(({ room }) => room.name === name);
  if (!climb) return new Pair(Object.values(solved).find(({ room }) => room.name === name)!.legs());
  const { script } = goAllTheWay(climb);
  return { press: ({ since }) => script[since] ?? [0, 0] };
}

/** In a turned room nobody has a solution yet: both just stand in it. */
function turnedHeroes(view: WorldView): WorldView['heroes'] {
  const put = ({ pos, ...hero }: HeroView): HeroView => ({ ...hero, pos: { x: pos.y + 0.6, y: 0.75 - pos.x } });
  return [put(view.heroes[0]), put(view.heroes[1])];
}

/** By hand, until `src/app/events.ts` tells of them. */
function eventsOf(was: WorldView, is: WorldView): GameEvent[] {
  const events: GameEvent[] = [];
  is.heroes.forEach((hero, i) => {
    const before = was.heroes[i];
    const tell = (t: 'jump' | 'land' | 'brace' | 'grab' | 'slip' | 'heavy' | 'glow', strength = 1): void =>
      void events.push({ t, who: i as 0 | 1, at: hero.pos, strength });
    if (hero.grounded && !before.grounded && before.vel.y < -2) tell('land', Math.min(1, -before.vel.y / 12));
    if (!hero.grounded && before.grounded && hero.vel.y > 4) tell('jump');
    if (hero.bracing && !before.bracing) tell('brace');
    if (hero.grabbing && !before.grabbing) tell('grab');
    if (hero.heavy && !before.heavy) tell('heavy');
    if (hero.glowing && !before.glowing) tell('glow');
  });
  if (is.taut && !was.taut) events.push({ t: 'chainTight', strength: 0.6 });
  return events;
}

type Show = { name: string; hero?: Partial<HeroView>; around?: Partial<Around>; runs?: number; climbs?: number };
const POSES: Show[] = [
  { name: 'stands' },
  { name: 'looks round', around: { partner: { x: -3, y: 1 } } },
  { name: 'walks', runs: 1.5 },
  { name: 'runs', runs: 5 },
  { name: 'jumps', hero: { grounded: false, vel: { x: 3, y: 6 } } },
  { name: 'falls', hero: { grounded: false, vel: { x: 1, y: -10 } } },
  { name: 'braces', hero: { bracing: true }, around: { taut: true, chain: { x: 0.8, y: -0.6 } } },
  { name: 'hangs', hero: { grounded: false, vel: { x: 0.2, y: 0 } }, around: { taut: true, chain: { x: 0.1, y: 0.99 } } },
  { name: 'swings', hero: { grounded: false, vel: { x: 4, y: 0 } }, around: { taut: true, chain: { x: 0.3, y: 0.95 } } },
  { name: 'climbs', climbs: 2, hero: { grounded: false, vel: { x: 0, y: 2 } }, around: { taut: true, chain: { x: 0, y: 1 } } },
  { name: 'holds an edge', hero: { grounded: false, grabbing: true, grip: 0.7 }, around: { wall: { side: 1, gap: 0.27, top: 0.3, bottom: -5 } } },
  { name: 'slips', hero: { grounded: false, grabbing: true, grip: 0, vel: { x: 0, y: -1.2 } }, around: { wall: { side: 1, gap: 0.27, top: 1, bottom: -5 } } },
  { name: 'skill', hero: { heavy: true, glowing: true } },
  { name: 'cheers', around: { cheer: true } },
];

async function showPoses(): Promise<void> {
  const app = new Application();
  await app.init({ background: 0x2d5a66, antialias: true, resizeTo: stage, autoDensity: true, preference: 'webgl' });
  stage.append(app.canvas);
  const kits = await loadKits();
  const scale = Number(asked.get('scale') ?? 2);
  const across = Math.floor(innerWidth / (125 * scale));
  let i = 0;
  const all = POSES.flatMap((show) =>
    (['wren', 'bodkin'] as const).map((who) => {
      const art = new HeroArt(who, kits[who]);
      const cell = new Container({ scale, x: (62 + 125 * (i % across)) * scale, y: (85 + 165 * Math.floor(i / across)) * scale });
      i++;
      const words = new Text({ text: show.name, style: { fontSize: 9, fill: 0xffffff }, anchor: { x: 0.5, y: 0 }, y: 56, resolution: 3 });
      cell.addChild(new Graphics().rect(-55, 50, 110, 3).fill(0x0b1019), art.figure, words);
      app.stage.addChild(cell);
      let [x, up] = [0, 3];
      const draw = (dt: number): void => {
        x += (show.runs ?? 0) * dt;
        up = up < 1 ? 3 : up - (show.climbs ?? 0) * dt;
        const skill = show.hero?.heavy ? { heavy: who === 'bodkin', glowing: who === 'wren' } : {};
        const hero: HeroView = { pos: { x, y: 0 }, vel: { x: show.runs ?? 0, y: 0 }, grounded: true, bracing: false, heavy: false, grabbing: false, grip: 1, glowing: false, sinceJump: 30, tugWait: 0, climb: null, edge: null, ...show.hero, ...skill };
        const around: Around = { chain: { x: 1, y: 0 }, toHold: up, taut: false, wall: { side: 1, gap: 0.27, top: 1, bottom: -5 }, partner: { x: x + 3, y: 0 }, cheer: false, ...show.around };
        art.draw(hero, around, false, dt);
        art.figure.position.set(0, 0);
      };
      return draw;
    }),
  );
  for (let n = 0; n < Number(asked.get('ticks') ?? 100); n++) for (const draw of all) draw(DT);
  app.render();
  if (asked.has('play')) app.ticker.add(({ deltaMS }) => all.forEach((draw) => draw(deltaMS / 1000)));
  else app.ticker.stop();
  window.__poses = true;
}

if (asked.has('poses')) await showPoses();
else await showRoom(Number(asked.get('room') ?? 1) - 1);
