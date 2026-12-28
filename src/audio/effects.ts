import { cuts } from './cuts';
import recording from './sounds.ogg?url';

/** Samples a second in all clips. */
export const RATE = 44_100;

export type SoundName = keyof typeof cuts;
/** All sounds. Those with several kinds take turns, so that nothing that comes often is quite the same twice. */
export const SOUNDS: Readonly<Record<SoundName, { peak: number; loop?: boolean; at: readonly (readonly [from: number, seconds: number])[] }>> = cuts;
export const NAMES = Object.keys(cuts) as SoundName[];
export const kindsOf = (name: SoundName): number => SOUNDS[name].at.length;

export type Clip = { samples: Float32Array<ArrayBuffer>; loop: boolean };
let clips: Map<string, Clip> | null = null;

/** A sound; null as long as the recording is not there. */
export const clipOf = (name: SoundName, kind = 0): Clip | null => clips?.get(`${name} ${kind}`) ?? null;

/** Seconds over which both ends of a clip are faded, as the file is not exact to the sample. */
const FADE = 0.002;

/** Cuts the recording, which has all sounds one after the other, equally loud, into its clips. */
export function cutUp(all: Float32Array): void {
  const cut = new Map<string, Clip>();
  for (const name of NAMES) {
    const { peak, loop = false, at } = SOUNDS[name];
    at.forEach(([from, seconds], kind) => {
      const start = Math.round(from * RATE);
      const samples = all.slice(start, start + Math.round(seconds * RATE)) as Float32Array<ArrayBuffer>;
      const most = samples.reduce((a, v) => Math.max(a, Math.abs(v)), 0) || 1;
      const last = samples.length - 1;
      for (let i = 0; i <= last; i++) samples[i] *= (peak / most) * (loop ? 1 : Math.min(1, i / (FADE * RATE), (last - i) / (FADE * RATE)));
      cut.set(`${name} ${kind}`, { samples, loop });
    });
  }
  clips = cut;
}

let loading: Promise<void> | undefined;

/** Fetches the recording. Until it is there, and if it never comes, the game is silent. */
export function loadSounds(): Promise<void> {
  return (loading ??= (async () => {
    if (typeof OfflineAudioContext === 'undefined') return;
    try {
      const file = await fetch(recording);
      if (!file.ok) throw new Error(`Answer ${file.status}`);
      cutUp((await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await file.arrayBuffer())).getChannelData(0));
    } catch (error) {
      console.warn('No sounds:', error);
      // The next game tries again.
      loading = undefined;
    }
  })());
}

/** Seconds that a clip takes. */
export const secondsOf = ({ samples }: Clip): number => samples.length / RATE;
