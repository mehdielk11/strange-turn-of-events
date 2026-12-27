import type { GameEvent } from '../app/events';
import { loadSettings, saveSettings } from '../app/settings';
import { EMOTES } from '../net/link';
import type { Session } from '../net/session';
import type { Scene } from '../render/scene';
import type { Signs } from '../render/signalsArt';
import { pathLength } from '../sim/chainPath';
import type { Vec } from '../sim/math';
import { BROKEN } from '../sim/props';
import { distanceTo, type Room } from '../sim/room';
import { CHAIN_LENGTH, DT } from '../sim/tuning';
import type { HeroView, WorldView } from '../sim/world';
import { clipOf, kindsOf, type SoundName } from './effects';
import { listenForPress, pageEngine, setWanted, type Engine, type Voice } from './engine';
import { Music, type Mood } from './music';

const BOTH = [0, 1] as const;
/** Of the way to one side of the screen, how much of it is heard. */
const WIDTH = 0.55;
/** What matters more than steps and notes, and what must never be missing. */
const [SOON, NOW] = [2, 3];

/** Metres from one step to the next. */
const STRIDE = [1.3, 1.6] as const;
const HEAVY_STRIDE = 1;
/** Below this, in m/s, a hero does not walk. */
const WALKS = 0.4;
/** Clinks a second of a chain that whips about, and the speed of its links, in m/s, at which there are two thirds of that. */
const CLINKS = 9;
const CLINKS_AT = 3;
/** Links slower than this make no noise. */
const STIRS = 0.35;
/** From this share of its length on the chain creaks. */
const CREAKS_FROM = 0.86;
/** How long nobody may be there before it gets quiet, in seconds. Shorter gaps happen on any line. */
const WAITING = 0.5;
/** Metres from the exit from which it is near. */
const NEAR_EXIT = 5;
/** Seconds between two ticks for the bell. */
const PUSH_GAP = 0.3;

/** One of the sounds that go on: it begins when it is first heard, and is dropped when it has been silent for a while. */
class Loop {
  private voice: Voice | null = null;
  private silent = 0;

  constructor(private readonly name: SoundName) {}

  /** Call every frame. */
  set(engine: Engine, gain: number, rate: number, pan: number, dt: number): void {
    this.silent = gain > 0.004 ? 0 : this.silent + dt;
    if (!this.voice) {
      if (this.silent === 0) this.voice = engine.play(clipOf(this.name), { gain, rate, pan, rank: NOW });
    } else if (this.silent > 0.6) {
      this.end(engine);
    } else {
      this.voice.set(gain, rate, pan, engine.now);
    }
  }

  end(engine: Engine): void {
    if (this.voice) engine.end(this.voice);
    this.voice = null;
  }
}

type Options = { at?: number; x?: number; gain?: number; rate?: number; rank?: number; kind?: number };

/** All that is heard of one game. It only listens: nothing in the game depends on it, and if it breaks, the game goes on. */
export class Sound {
  private readonly player: 0 | 1;
  private readonly rooms: readonly Room[];
  private readonly listening = new AbortController();
  private readonly engineNow: () => Engine | null;
  private music: Music | null = null;
  private readonly creak = new Loop('creak');
  private readonly hum = new Loop('hum');
  private broken = false;
  private stopped = false;
  private quiet = false;
  /** Seconds for which nobody was there. */
  private waited = 0;
  private sideOf: (x: number) => number = () => 0;
  private heavy = false;
  /** Which kind of each sound comes next. */
  private readonly turns = new Map<SoundName, number>();
  /** For each hero, metres since the last step, and the tick up to which they were counted. */
  private readonly walked = [
    { metres: 0, tick: -1 },
    { metres: 0, tick: -1 },
  ];
  /** Clinks until the next one: below 0 it is due. */
  private clinkIn = 0;
  /** How far each floor had cracked at the last crackle. */
  private cracks: number[] = [];
  private pushedAt = -1;
  /** What was shown at the last frame. */
  private said: Pick<Signs, 'count' | 'emotes'> & { words: string | null } = { count: null, emotes: [null, null], words: null };

  /** `engine` is for the checks. */
  constructor(player: 0 | 1, rooms: readonly Room[], engine?: Engine) {
    this.player = player;
    this.rooms = rooms;
    this.engineNow = engine ? () => engine : pageEngine;
    if (engine) return;
    listenForPress();
    setWanted(!document.hidden);
    const { signal } = this.listening;
    // No frames come while the tab is hidden, so nobody else would stop the sound.
    document.addEventListener('visibilitychange', () => setWanted(!document.hidden), { signal });
    window.addEventListener('keydown', (e) => isMuteKey(e) && saveSettings({ muted: !loadSettings().muted }), { signal });
  }

  stop(): void {
    if (this.stopped) return;
    this.stopped = true;
    this.listening.abort();
    setWanted(false, true);
  }

  /** Something has happened. */
  hear(event: GameEvent): void {
    this.attempt(() => this.tell(event));
  }

  /** Call every frame, once it is drawn. */
  frame(view: WorldView, session: Pick<Session, 'status' | 'confirmed'>, scene: Pick<Scene, 'sideOf' | 'chainSpeed'>, dt: number): void {
    this.attempt((engine) => {
      const { status } = session;
      this.waited = status === 'waiting' ? this.waited + dt : 0;
      this.quiet = status === 'paused' || this.waited > WAITING;
      engine.setQuiet(this.quiet);
      if (engine.isSilent) return this.hush(engine);
      this.sideOf = (x) => scene.sideOf(x);
      this.heavy = view.heroes[1].heavy;
      this.chain(engine, view, scene.chainSpeed, dt);
      for (const who of BOTH) this.walk(who, who === this.player ? view : session.confirmed);
      const [wren] = view.heroes;
      this.hum.set(engine, wren.glowing ? 0.5 : 0, 1, this.panOf(wren.pos.x), dt);
      this.crackle(view);
      this.music ??= new Music(engine);
      this.music.frame(this.moodOf(view), dt);
    });
  }

  /** Plays a sound by its name: for what is no event of the game. `x` is where, in metres; in the middle if left out. */
  play(name: SoundName, { at = 0, x, gain = 1, rate = 1, rank = SOON, kind }: Options = {}): void {
    this.attempt((engine) => {
      if (this.quiet) return;
      const next = kind ?? this.turns.get(name) ?? 0;
      this.turns.set(name, (next + 1) % kindsOf(name));
      const pan = x === undefined ? 0 : this.panOf(x);
      engine.play(clipOf(name, next % kindsOf(name)), { gain, rate, pan, rank, at: engine.now + at });
    });
  }

  /** A hero says something: as many syllables as `words` has, more or less, always the same for the same words. For speech bubbles. */
  mumble(who: 0 | 1, words: string, x?: number): void {
    const name = who === 0 ? 'mumbleWren' : 'mumbleBodkin';
    const beats = words.toLowerCase().match(/[aeiouy]+|[^\p{L}\s'’]+/gu)?.slice(0, 12) ?? [];
    // A question goes up at its end.
    const asks = /\?\s*$/.test(words) ? beats.findLast((beat) => /[a-z]/.test(beat)) : undefined;
    const last = asks === undefined ? -1 : beats.lastIndexOf(asks);
    let at = 0;
    for (const [i, beat] of beats.entries()) {
      // A pause for a comma or a full stop.
      if (!/[a-z]/.test(beat)) {
        at += 0.12;
        continue;
      }
      const code = beat.charCodeAt(0) + 3 * beat.length + Math.round(at * 100);
      this.play(name, { at, x, kind: code % kindsOf(name), rate: i === last ? 1.24 : 0.94 + (code % 5) * 0.03 });
      at += who === 0 ? 0.115 : 0.15;
    }
  }

  /** What the players and the heroes say to each other, each once. Call every frame. */
  signs({ count, emotes, bubble }: Pick<Signs, 'count' | 'emotes' | 'bubble'>, { heroes }: Pick<WorldView, 'heroes'>): void {
    const { said } = this;
    if (count !== null && count !== said.count) this.play('count', { kind: count === 'GO!' ? 1 : 0 });
    for (const who of BOTH) {
      const emote = emotes[who];
      if (emote && emote !== said.emotes[who]) this.play('emote', { kind: EMOTES.indexOf(emote), x: heroes[who].pos.x });
    }
    if (bubble && bubble.words !== said.words) this.mumble(bubble.who, bubble.words, heroes[bubble.who].pos.x);
    this.said = { count, emotes, words: bubble?.words ?? null };
  }

  /** The melody is upside down for as long as this is so. The Topple's event turns it over; the next room turns it back. */
  setUpsideDown(upsideDown: boolean): void {
    if (this.music) this.music.upsideDown = upsideDown;
  }

  private tell(event: GameEvent): void {
    const some = (low: number, high: number): number => low + Math.random() * (high - low);
    const at = 'at' in event ? { x: event.at.x } : {};
    const strength = 'strength' in event ? event.strength : 1;
    const isWren = 'who' in event && event.who === 0;
    switch (event.t) {
      case 'jump':
        return this.play(isWren ? 'jumpWren' : 'jumpBodkin', { ...at, gain: 0.5 + 0.5 * strength, rate: some(0.95, 1.05) });
      case 'land': {
        const gain = 0.14 + 0.86 * strength ** 0.8;
        if (!isWren && this.heavy) return this.play('thud', { ...at, gain: 0.45 + 0.55 * strength, rank: NOW });
        // The harder, the lower.
        return this.play(isWren ? 'landWren' : 'landBodkin', { ...at, gain, rate: some(0.97, 1.03) * (1.15 - 0.22 * strength) });
      }
      case 'brace':
      case 'grab':
        return this.play(event.t, { ...at, rate: isWren ? 1.14 : 0.94 });
      case 'tug':
        return this.play('tug', { ...at, gain: 0.45 + 0.55 * strength, rate: (isWren ? 1.06 : 0.95) * (0.9 + 0.1 * strength) });
      case 'slip':
        return this.play('slip', { ...at, rate: isWren ? 1.1 : 0.92 });
      case 'fall':
      case 'return':
        return this.play(event.t === 'fall' ? 'fall' : 'back', { ...at, kind: event.who });
      case 'heavy':
      case 'glow':
      case 'crack':
      case 'ring':
        return this.play(event.t, { ...at, rank: NOW });
      case 'snap':
        return this.play('snap', { ...at, rank: NOW });
      case 'push': {
        const now = this.engineNow()?.now ?? 0;
        if (now - this.pushedAt < PUSH_GAP) return;
        this.pushedAt = now;
        // In time it is a clear tick, and against the clapper a dull one.
        return this.play('push', { ...at, gain: 0.55 + 0.45 * strength, rate: 0.7 + 0.3 * strength });
      }
      case 'ghostSolid':
        return this.play('ghost', at);
      case 'chainTight':
        if (strength < 0.22) return this.play('tightSoft', { x: this.middle, gain: 0.35 + 2.5 * strength, rate: some(0.94, 1.06), rank: NOW });
        return this.play('tight', { x: this.middle, gain: 0.4 + 0.6 * strength, rate: some(0.96, 1.04), rank: NOW });
      case 'chainSlack':
        return this.play('slack', { x: this.middle, gain: 0.45 + 0.55 * strength, rate: some(0.95, 1.08) });
      case 'topple':
        this.setUpsideDown(!this.music?.upsideDown);
        return this.play('topple', { rank: NOW });
      case 'room':
        this.setUpsideDown(false);
        return this.play('room', { rank: NOW });
      case 'finished':
        return this.play('finished', { rank: NOW });
    }
  }

  /** The middle of the chain, for the ears. */
  private middle = 0;

  private chain(engine: Engine, view: WorldView, speed: number, dt: number): void {
    const { heroes, bends, taut, chained } = view;
    const [a, b] = heroes;
    this.middle = (a.pos.x + b.pos.x) / 2;
    const share = chained ? pathLength([a.pos, ...bends, b.pos]) / CHAIN_LENGTH : 0;
    const near = Math.max(0, Math.min(1, (share - CREAKS_FROM) / (1 - CREAKS_FROM)));

    // Slack: single clinks, by chance, as many and as loud as the links are fast.
    if (chained && !taut && speed > STIRS) {
      this.clinkIn -= dt * CLINKS * (1 - Math.exp((STIRS - speed) / CLINKS_AT));
      if (this.clinkIn <= 0) {
        const loud = Math.min(1, speed / 9);
        this.clinkIn = -Math.log(1 - Math.random() * 0.98);
        const x = a.pos.x + (b.pos.x - a.pos.x) * Math.random();
        this.play('clink', { x, gain: (0.22 + 0.78 * loud) * (0.7 + 0.3 * Math.random()), rate: 0.86 + 0.3 * Math.random() + 0.1 * loud, rank: 0 });
      }
    }

    // Tightening: iron groans, higher and louder the less there is left. Held still, it is silent.
    const stir = Math.min(1, (Math.hypot(a.vel.x, a.vel.y) + Math.hypot(b.vel.x, b.vel.y)) / 6);
    const gain = near * near * (stir < 0.03 ? 0 : 0.2 + 0.8 * stir) * (taut ? 0.75 : 1);
    this.creak.set(engine, gain, 0.7 + 0.55 * near + 0.2 * stir, this.panOf(this.middle), dt);
  }

  private walk(who: 0 | 1, { heroes, tick }: WorldView): void {
    const [hero, walked] = [heroes[who], this.walked[who]];
    const ticks = tick - walked.tick;
    walked.tick = tick;
    if (ticks < 0 || ticks > 60) return;
    if (!hero.grounded || hero.bracing || Math.abs(hero.vel.x) < WALKS) {
      // So that the first step comes soon after setting off.
      walked.metres = STRIDE[who] * 0.7;
      return;
    }
    walked.metres += Math.abs(hero.vel.x) * ticks * DT;
    const stride = hero.heavy ? HEAVY_STRIDE : STRIDE[who];
    if (walked.metres < stride) return;
    walked.metres %= stride;
    const gain = 0.7 + 0.3 * Math.random();
    this.play(who === 0 ? 'stepWren' : 'stepBodkin', { x: hero.pos.x, gain: hero.heavy ? 2 : gain, rate: (hero.heavy ? 0.7 : 0.94) + 0.12 * Math.random(), rank: 0 });
  }

  private crackle({ cracked, room }: WorldView): void {
    cracked.forEach((crack, f) => {
      const last = this.cracks[f] ?? 0;
      if (crack === BROKEN || crack === 0) this.cracks[f] = 0;
      // Closer and closer together.
      else if (crack - last > 0.24 - 0.16 * crack) {
        this.cracks[f] = crack;
        this.play('crackle', { x: this.rooms[room].cracked[f].x, gain: 0.4 + 0.6 * crack, rate: 1.1 - 0.25 * crack });
      }
    });
  }

  private moodOf({ heroes, taut, chained, room, finished }: WorldView): Mood {
    const { exit } = this.rooms[room];
    const hangs = ({ grounded }: HeroView): boolean => !grounded;
    return {
      tight: chained && taut,
      hang: chained && heroes.every(hangs) && (taut || heroes.some((h) => h.grabbing)),
      exit: !finished && heroes.every(({ pos }) => distanceTo(exit, pos as Vec) < NEAR_EXIT),
    };
  }

  /** The loops are not heard now, and need not run. */
  private hush(engine: Engine): void {
    this.creak.end(engine);
    this.hum.end(engine);
  }

  private panOf(x: number): number {
    return WIDTH * Math.max(-1, Math.min(1, this.sideOf(x)));
  }

  /** Does something with the engine, if there is one. A fault here must not end the game. */
  private attempt(job: (engine: Engine) => void): void {
    const engine = this.broken ? null : this.engineNow();
    if (!engine) return;
    try {
      job(engine);
    } catch (error) {
      this.broken = true;
      console.warn('The sound had a problem and stopped:', error);
      engine.setQuiet(true);
    }
  }
}

/** M, wherever the keyboard has it. Where it has other letters, the key at that place. */
const isMuteKey = ({ key, code, ctrlKey, metaKey, altKey, repeat }: KeyboardEvent): boolean =>
  !ctrlKey && !metaKey && !altKey && !repeat && (key.toLowerCase() === 'm' || (code === 'KeyM' && key.charCodeAt(0) > 127));
