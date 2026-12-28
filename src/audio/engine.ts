import { followSettings } from '../app/settings';
import { RATE, secondsOf, type Clip } from './effects';

/** Most sounds at once, those of the music included. */
export const MOST_VOICES = 24;
/** Seconds in which a sound that has to make room is gone. */
const CUT = 0.004;
/** Seconds in which volumes change: quick, but without a click. */
const TURN = 0.02;
/** Up to here the sum of all sounds is left as it is; what is louder is rounded off, below LOUDEST. */
const KNEE = 0.6;
const LOUDEST = 0.97;
/** The rounding takes in sums of up to this. */
const WIDEST = 8;
/** How much of each goes through the echo of the tower. */
const ECHO = { effects: 0.16, music: 0.34 };
const ECHO_SECONDS = 1.7;

export type Volumes = { music: number; effects: number; muted: boolean };
export type Play = {
  bus?: 'effects' | 'music';
  gain?: number;
  /** How much faster and higher. */
  rate?: number;
  /** From -1, left, to 1. */
  pan?: number;
  /** When, by the engine's clock; at once if left out. */
  at?: number;
  /** When there are too many, those of the lowest rank go first. */
  rank?: number;
};

/** Ears hear steps of loudness, not of pressure. */
const gainOf = (volume: number): number => volume * volume;

/** What a sound goes through. Making one takes longer than anything else here, so they are used again. */
type Channel = {
  bus: 'effects' | 'music';
  gain: GainNode;
  panner: StereoPannerNode;
  /** When what it was last used for has died away. */
  free: number;
};

/** A sound that is playing. */
export class Voice {
  /** What was last set: gain, rate and pan. */
  private last = [-1, 0, 0];
  private cutOff = false;

  constructor(
    private readonly source: AudioBufferSourceNode,
    private readonly channel: Channel,
    /** When it is over; endless for a loop. */
    readonly ends: number,
    readonly rank: number,
  ) {}

  /** Whether it was ended. Its channel may be used for another sound by now. */
  get isCut(): boolean {
    return this.cutOff;
  }

  /** For loops: changes smoothly. Call it as often as you like: what nobody would hear is left out. */
  set(gain: number, rate: number, pan: number, at: number): void {
    const { last } = this;
    if (this.cutOff) return;
    if (Math.abs(gain - last[0]) < 0.01 && Math.abs(rate - last[1]) < 0.01 && Math.abs(pan - last[2]) < 0.03 && (gain > 0 || last[0] === 0)) return;
    this.last = [gain, rate, pan];
    const { channel } = this;
    channel.gain.gain.setTargetAtTime(gain, at, 0.05);
    this.source.playbackRate.setTargetAtTime(rate, at, 0.08);
    channel.panner.pan.setTargetAtTime(pan, at, 0.08);
  }

  cut(at: number, over = CUT): void {
    if (this.cutOff) return;
    this.cutOff = true;
    const { gain } = this.channel.gain;
    gain.cancelScheduledValues(at);
    gain.setTargetAtTime(0, at, over);
    this.source.stop(at + over * 7);
    this.channel.free = at + over * 7;
  }
}

/** Plays clips in one audio context: a player's loudspeakers, or a recording in the checks. */
export class Engine {
  private readonly buses: Record<'effects' | 'music', GainNode>;
  /** Everything goes through this: at 0 when the game is quiet. */
  private readonly all: GainNode;
  private readonly buffers = new Map<Clip, AudioBuffer>();
  private voices: Voice[] = [];
  private readonly channels: Channel[] = [];
  private volumes: Volumes = { music: 1, effects: 1, muted: false };
  private quiet = false;

  constructor(readonly context: BaseAudioContext) {
    const { destination } = context;
    this.all = context.createGain();
    const [before, limit] = [context.createGain(), context.createWaveShaper()];
    before.gain.value = 1 / WIDEST;
    limit.curve = rounding();
    this.all.connect(before).connect(limit).connect(destination);
    const echo = context.createConvolver();
    echo.normalize = false;
    echo.buffer = this.tower();
    echo.connect(this.all);
    const bus = (share: number): GainNode => {
      const [gain, send] = [context.createGain(), context.createGain()];
      send.gain.value = share;
      gain.connect(this.all);
      gain.connect(send).connect(echo);
      return gain;
    };
    this.buses = { effects: bus(ECHO.effects), music: bus(ECHO.music) };
  }

  /** Seconds on the clock that everything goes by. It stands still while the sound is suspended. */
  get now(): number {
    return this.context.currentTime;
  }

  /** How many sounds there are at the moment, with those that were handed over and are not due yet. */
  get playing(): number {
    this.voices = this.voices.filter((v) => v.ends > this.now);
    return this.voices.length;
  }

  setVolumes(volumes: Volumes): void {
    this.volumes = volumes;
    for (const bus of ['music', 'effects'] as const) this.turn(this.buses[bus], gainOf(volumes[bus]));
    this.turn(this.all, this.isSilent ? 0 : 1);
  }

  /** Everything is quiet, for a pause, until it is told otherwise. */
  setQuiet(quiet: boolean): void {
    if (quiet === this.quiet) return;
    this.quiet = quiet;
    this.turn(this.all, this.isSilent ? 0 : 1);
  }

  get isSilent(): boolean {
    return this.quiet || this.volumes.muted;
  }

  private turn({ gain }: GainNode, to: number): void {
    if (this.now === 0) gain.value = to;
    else gain.setTargetAtTime(to, this.now, TURN);
  }

  /** Null if it cannot be heard, if there is no such clip yet, or if there are too many that matter more. */
  play(clip: Clip | null, { bus = 'effects', gain = 1, rate = 1, pan = 0, at = this.now, rank = 1 }: Play = {}): Voice | null {
    if (!clip || this.isSilent || this.volumes[bus] === 0) return null;
    if (this.playing >= MOST_VOICES && !this.makeRoom(rank)) return null;
    const { context } = this;
    const source = new AudioBufferSourceNode(context, { buffer: this.bufferOf(clip), loop: clip.loop, playbackRate: rate });
    const channel = this.channelFor(bus);
    channel.gain.gain.value = clip.loop ? 0 : gain;
    channel.panner.pan.value = pan;
    channel.free = clip.loop ? Infinity : at + secondsOf(clip) / rate;
    source.connect(channel.gain);
    source.start(at);
    const voice = new Voice(source, channel, channel.free, rank);
    if (clip.loop) voice.set(gain, rate, pan, at);
    this.voices.push(voice);
    return voice;
  }

  private channelFor(bus: Channel['bus']): Channel {
    const { context, channels, now } = this;
    // A little later, as what is handed over is played in blocks.
    let channel = channels.find((c) => c.bus === bus && c.free < now - 0.02);
    if (!channel) {
      channel = { bus, gain: context.createGain(), panner: context.createStereoPanner(), free: 0 };
      channel.gain.connect(channel.panner).connect(this.buses[bus]);
      channels.push(channel);
    }
    channel.gain.gain.cancelScheduledValues(0);
    channel.panner.pan.cancelScheduledValues(0);
    return channel;
  }

  /** Ends a loop. */
  end(voice: Voice): void {
    this.voices = this.voices.filter((v) => v !== voice);
    voice.cut(this.now, 0.06);
  }

  /** Ends all sounds. */
  endAll(): void {
    for (const voice of this.voices) if (voice.ends > this.now) voice.cut(this.now, 0.03);
    this.voices = [];
  }

  /** Cuts off the sound that matters least, and of those the one that is over soonest. */
  private makeRoom(rank: number): boolean {
    const [least] = [...this.voices].sort((a, b) => a.rank - b.rank || a.ends - b.ends);
    if (least.rank > rank) return false;
    this.voices = this.voices.filter((v) => v !== least);
    least.cut(this.now);
    return true;
  }

  private bufferOf(clip: Clip): AudioBuffer {
    let buffer = this.buffers.get(clip);
    if (!buffer) {
      buffer = this.context.createBuffer(1, clip.samples.length, RATE);
      buffer.copyToChannel(clip.samples, 0);
      this.buffers.set(clip, buffer);
    }
    return buffer;
  }

  /** How a tower of stone answers: what is played in it comes back a thousandfold, duller and duller, and other on each side. */
  private tower(): AudioBuffer {
    const { sampleRate } = this.context;
    const length = Math.round(ECHO_SECONDS * sampleRate);
    const buffer = this.context.createBuffer(2, length, sampleRate);
    for (const side of [0, 1]) {
      const chance = chances(900 + side);
      const data = buffer.getChannelData(side);
      let [dull, energy] = [0, 0];
      for (let i = Math.round(0.011 * sampleRate); i < length; i++) {
        const t = i / length;
        dull += (chance() * 2 - 1 - dull) * (0.5 - 0.42 * t);
        data[i] = dull * Math.exp(-5.5 * t) * (1 - t);
        energy += data[i] ** 2;
      }
      for (let i = 0; i < length; i++) data[i] /= Math.sqrt(energy);
    }
    return buffer;
  }
}

/** Straight up to KNEE, and then bent so that nothing comes over LOUDEST. */
function rounding(): Float32Array<ArrayBuffer> {
  const half = 8192;
  return Float32Array.from({ length: 2 * half + 1 }, (_, i) => {
    const x = (i / half - 1) * WIDEST;
    const over = Math.abs(x) - KNEE;
    return over <= 0 ? x : Math.sign(x) * (KNEE + (LOUDEST - KNEE) * Math.tanh(over / (LOUDEST - KNEE)));
  });
}

/** The same numbers from 0 to 1 every time, for the same seed. */
function chances(seed: number): () => number {
  let a = Math.imul(seed + 1, 0x6d2b79f5);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** What browsers take for a sign that somebody is there. Before that they let no page make a sound. */
const PRESSES = ['mousedown', 'pointerup', 'touchend', 'keydown'] as const;
let page: Engine | null = null;
let listening = false;
/** Whether a game wants to be heard. Without one the audio is suspended, and costs nothing. */
let wanted = false;

/**
 * From the first press on this page there is an engine for its loudspeakers. Call it as soon as the page is there, as that
 * press may come long before the game. Without Web Audio, or if it fails, there never is one, and all stays quiet.
 */
export function listenForPress(): void {
  if (listening || typeof AudioContext === 'undefined') return;
  listening = true;
  const press = (): void => {
    // Some keys, such as Escape, are no such sign.
    if (navigator.userActivation && !navigator.userActivation.isActive) return;
    try {
      if (!page) {
        page = new Engine(new AudioContext({ latencyHint: 'interactive' }));
        const engine = page;
        followSettings((settings) => engine.setVolumes(settings));
        if (!wanted) sleep();
      }
      // At every press, for as long as the page is there: a browser may refuse to go on with the sound without one, as
      // when the game begins long after the last press, or after a call has interrupted it.
      if (wanted && page.context.state !== 'running') wake();
    } catch (error) {
      console.warn('No sound:', error);
      page = null;
      for (const type of PRESSES) window.removeEventListener(type, press, true);
    }
  };
  for (const type of PRESSES) window.addEventListener(type, press, { capture: true, passive: true });
}

/** The engine of this page, while it can be heard. */
export const pageEngine = (): Engine | null => (page?.context.state === 'running' ? page : null);

const wake = (): void => void (page?.context as AudioContext | undefined)?.resume().catch(() => {});
const sleep = (): void => void (page?.context as AudioContext | undefined)?.suspend().catch(() => {});
/** Milliseconds until all has faded. */
const FADED = 150;

/**
 * The page is to be heard from now on, or not. The clock of the engine, and with it the music, stands still meanwhile.
 * `forGood`: what still sounds will not be wanted again.
 */
export function setWanted(on: boolean, forGood = false): void {
  wanted = on;
  if (on) return wake();
  page?.setQuiet(true);
  if (forGood) page?.endAll();
  // Not at once, which would click.
  setTimeout(() => !wanted && sleep(), FADED);
}
