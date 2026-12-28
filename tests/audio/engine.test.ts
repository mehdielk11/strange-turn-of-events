import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Clip } from '../../src/audio/effects';

/** What a browser gives of audio, as far as the engine uses it. This one lets no sound begin but in a press. */
const browser = { pressing: false, contexts: [] as FakeContext[], refused: 0 };
const param = () => ({ value: 0, setTargetAtTime: vi.fn(), cancelScheduledValues: vi.fn() });
const node = () => ({ gain: param(), pan: param(), connect: (to: unknown) => to });
class FakeContext {
  state = 'suspended';
  currentTime = 1;
  sampleRate = 1000;
  destination = {};
  createGain = node;
  createStereoPanner = node;
  createWaveShaper = node;
  createConvolver = node;
  createBuffer = (_: number, length: number) => ({ getChannelData: () => new Float32Array(length), copyToChannel: () => {} });
  constructor() {
    browser.contexts.push(this);
  }
  async resume(): Promise<void> {
    if (!browser.pressing) {
      browser.refused++;
      throw new DOMException('Not allowed', 'NotAllowedError');
    }
    this.state = 'running';
  }
  async suspend(): Promise<void> {
    this.state = 'suspended';
  }
}

let page: EventTarget;
beforeEach(() => {
  vi.resetModules();
  Object.assign(browser, { pressing: false, contexts: [], refused: 0 });
  page = new EventTarget();
  vi.stubGlobal('window', page);
  vi.stubGlobal('navigator', {});
  vi.stubGlobal('AudioContext', FakeContext);
  vi.stubGlobal('AudioBufferSourceNode', class {
    playbackRate = param();
    connect(): void {}
    start(): void {}
    stop(): void {}
  });
});
afterEach(() => void vi.unstubAllGlobals());

const press = async (): Promise<void> => {
  browser.pressing = true;
  page.dispatchEvent(new Event('pointerup'));
  browser.pressing = false;
  await Promise.resolve();
};

test('where sound begins only in a press, the first one in the game wakes it, though there were some in the lobby, and so does each after a break', async () => {
  const { listenForPress, pageEngine, setWanted } = await import('../../src/audio/engine');
  listenForPress();
  await press();
  await press();
  expect(pageEngine()).toBeNull();
  // The game begins with the friend's coming, and not with a press.
  for (let i = 1; i <= 3; i++) {
    setWanted(true);
    await Promise.resolve();
    expect(browser.refused).toBe(i);
    expect(pageEngine()).toBeNull();
    await press();
    expect(pageEngine()).not.toBeNull();
    // As a phone call does.
    browser.contexts[0].state = 'suspended';
  }
  expect(browser.contexts).toHaveLength(1);
});

test('a press while nobody wants to hear anything does not wake the sound', async () => {
  const { listenForPress, pageEngine } = await import('../../src/audio/engine');
  listenForPress();
  for (let i = 0; i < 3; i++) await press();
  expect(pageEngine()).toBeNull();
});

test('a sound that had to make room does nothing any more to the channel that another one has now', async () => {
  const { Engine, MOST_VOICES } = await import('../../src/audio/engine');
  const engine = new Engine(new FakeContext() as unknown as BaseAudioContext);
  const clip = (loop: boolean): Clip => ({ samples: new Float32Array(10), loop }) as Clip;
  const loop = engine.play(clip(true), { rank: 0 })!;
  const { gain } = loop['channel'].gain;
  for (let i = 1; i < MOST_VOICES; i++) engine.play(clip(true), { rank: 1 });
  expect(loop.isCut).toBe(false);
  expect(engine.play(clip(true), { rank: 1 })).not.toBeNull();
  expect(loop.isCut).toBe(true);
  vi.mocked(gain.setTargetAtTime).mockClear();
  loop.set(1, 1, 0, 2);
  engine.end(loop);
  expect(gain.setTargetAtTime).not.toHaveBeenCalled();
});
