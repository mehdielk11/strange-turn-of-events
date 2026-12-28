/**
 * Cuts the recordings into the sounds of the game: `node tools/makeSounds.mjs <folder with the MP3 files>`.
 * Writes src/audio/sounds.ogg, with all of them one after the other, and src/audio/cuts.ts, which says where each one is.
 */
import { chromium } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { sounds } from './cuts.mjs';
import { ogg } from './ogg.mjs';

const RATE = 48_000;
/** Seconds of silence between two sounds, so that none is heard in the next. */
const GAP = 0.05;
const folder = process.argv[2];
if (!folder) throw new Error('Which folder has the recordings?');

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage();
// The encoder is only there for pages that are safe.
await page.route('https://sounds.test/', (route) => route.fulfill({ contentType: 'text/html', body: '' }));
await page.goto('https://sounds.test/');

const tapes = new Map();
async function tape(id) {
  if (tapes.has(id)) return tapes.get(id);
  const text = await page.evaluate(
    async ([data, rate]) => {
      const file = Uint8Array.from(atob(data), (c) => c.charCodeAt(0)).buffer;
      const buffer = await new OfflineAudioContext(1, 1, rate).decodeAudioData(file);
      const mixed = new Float32Array(buffer.length);
      for (let c = 0; c < buffer.numberOfChannels; c++) buffer.getChannelData(c).forEach((v, i) => (mixed[i] += v / buffer.numberOfChannels));
      const bytes = new Uint8Array(mixed.buffer);
      let text = '';
      for (let i = 0; i < bytes.length; i += 32_768) text += String.fromCharCode(...bytes.subarray(i, i + 32_768));
      return btoa(text);
    },
    [readFileSync(`${folder}/${id}.mp3`).toString('base64'), RATE],
  );
  const bytes = Buffer.from(text, 'base64');
  const samples = new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
  tapes.set(id, samples);
  return samples;
}

const loudest = (x) => x.reduce((most, v) => Math.max(most, Math.abs(v)), 0);

async function layer([id, from, seconds, { gain = 1, rate = 1, in: fadeIn = 0.002, out = 0.02, low, len }]) {
  const source = await tape(id);
  const length = Math.round(((len ?? seconds) * RATE) / rate);
  const x = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const at = from * RATE + i * rate;
    const n = Math.floor(at);
    x[i] = (source[n] ?? 0) + ((source[n + 1] ?? 0) - (source[n] ?? 0)) * (at - n);
  }
  if (low) {
    const share = 1 - Math.exp((-2 * Math.PI * low) / RATE);
    let kept = 0;
    for (let i = 0; i < length; i++) x[i] = kept += (x[i] - kept) * share;
  }
  const [a, b] = [fadeIn * RATE, (out * RATE) / rate];
  const most = loudest(x);
  if (most === 0) throw new Error(`Nothing on ${id} at ${from}`);
  return x.map((v, i) => ((v * gain) / most) * Math.min(1, i / a) * Math.min(1, (length - 1 - i) / b) ** 1.5);
}

/** What goes over the end of a loop is blended with its start, both equally loud together. */
function looped(x, seconds) {
  const over = Math.round(seconds * RATE);
  const y = x.slice(0, x.length - over);
  for (let i = 0; i < over; i++) y[i] = x[i] * Math.sin(((i / over) * Math.PI) / 2) + x[y.length + i] * Math.cos(((i / over) * Math.PI) / 2);
  return y;
}

const parts = [];
const cuts = {};
let at = GAP;
for (const [name, { peak, kinds, loop }] of Object.entries(sounds)) {
  cuts[name] = { peak, ...(loop ? { loop: true } : {}), at: [] };
  for (const layers of kinds) {
    // A loop is not faded, but blended.
    const made = await Promise.all(layers.map((l) => layer(loop ? [...l.slice(0, 3), { ...l[3], in: 1 / RATE, out: 1 / RATE }] : l)));
    const starts = layers.map((l) => Math.round((l[3].at ?? 0) * RATE));
    let x = new Float32Array(Math.max(...made.map((m, i) => m.length + starts[i])));
    made.forEach((m, i) => m.forEach((v, n) => (x[starts[i] + n] += v)));
    if (loop) x = looped(x.slice(1, -1), loop);
    // All equally loud in the file, so that the quiet ones lose nothing.
    const most = loudest(x) / 0.8;
    x = x.map((v) => v / most);
    // A loop is laid down with a little more at both ends: the encoder needs a run-up.
    const lead = loop ? 0.04 : 0;
    at += lead;
    const n = Math.round(lead * RATE);
    const laid = loop ? Float32Array.from({ length: x.length + 2 * n }, (_, i) => x[(i - n + x.length) % x.length]) : x;
    parts.push([at - lead, laid]);
    cuts[name].at.push([+at.toFixed(4), +(x.length / RATE).toFixed(4)]);
    at = Math.ceil((at + x.length / RATE + lead + GAP) * 100) / 100;
  }
}
const all = new Float32Array(Math.ceil(at * RATE));
for (const [from, x] of parts) all.set(x, Math.round(from * RATE));

const { packets, head } = await page.evaluate(
  async ([data, rate]) => {
    const samples = new Float32Array(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)).buffer);
    const text = (bytes) => btoa(String.fromCharCode(...bytes));
    const packets = [];
    let head = null;
    const encoder = new AudioEncoder({
      output: (chunk, info) => {
        const bytes = new Uint8Array(chunk.byteLength);
        chunk.copyTo(bytes);
        packets.push([text(bytes), Math.round((chunk.duration * rate) / 1e6)]);
        const description = info?.decoderConfig?.description;
        if (description) head = text(new Uint8Array(description.buffer ?? description));
      },
      error: (e) => console.error(e),
    });
    encoder.configure({ codec: 'opus', sampleRate: rate, numberOfChannels: 1, bitrate: 72_000 });
    for (let i = 0; i < samples.length; i += rate) {
      const block = samples.slice(i, i + rate);
      encoder.encode(new AudioData({ format: 'f32', sampleRate: rate, numberOfFrames: block.length, numberOfChannels: 1, timestamp: (i / rate) * 1e6, data: block }));
    }
    await encoder.flush();
    return { packets, head };
  },
  [Buffer.from(all.buffer).toString('base64'), RATE],
);
await browser.close();
if (!head) throw new Error('The encoder gave no head');
const file = ogg(Buffer.from(head, 'base64'), packets.map(([data, frames]) => [Buffer.from(data, 'base64'), frames]), all.length);
writeFileSync('src/audio/sounds.ogg', file);
const lines = Object.entries(cuts).map(([name, { peak, loop, at }]) => `  ${name}: { peak: ${peak}, ${loop ? 'loop: true, ' : ''}at: [${at.map(([a, b]) => `[${a}, ${b}]`).join(', ')}] },`);
writeFileSync(
  'src/audio/cuts.ts',
  `/** Made by tools/makeSounds.mjs. Where each sound is in src/audio/sounds.ogg: for each of its kinds, from which second, and how many. */\nexport const cuts = {\n${lines.join('\n')}\n} as const;\n`,
);
console.log(`${at.toFixed(1)} s, ${parts.length} sounds, ${Math.round(file.length / 1024)} KB`);
