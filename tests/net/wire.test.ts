import { beforeAll, expect, test } from 'vitest';
import type { Message } from '../../src/net/link';
import { isMessage } from '../../src/net/link';
import { MAX_STATE_BYTES, PART_BYTES } from '../../src/net/tuning';
import { decode, encode, Joiner, split } from '../../src/net/wire';
import { greyRoom } from '../../src/sim/levels/grey';
import { initSim, SimWorld } from '../../src/sim/world';
import { expectInStep, expectSame, start } from './helpers';

beforeAll(initSim);

/** As it comes out of a data channel. */
const buffer = (bytes: Uint8Array): ArrayBuffer => bytes.slice().buffer as ArrayBuffer;
const there = (m: Message): Message | null => decode(buffer(encode(m)));

/** Whole numbers from 0 up to but not including `below`, the same ones for the same seed. */
function dice(seed: number): (below: number) => number {
  let s = seed >>> 0;
  return (below) => {
    s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0;
    return Math.floor((s / 2 ** 32) * below);
  };
}

function playedWorld(): Uint8Array {
  const world = new SimWorld([greyRoom]);
  for (let i = 0; i < 200; i++) world.step([i % 40 < 20 ? 2 : 6, 1]);
  const data = world.save();
  world.dispose();
  return data;
}

const now = 1_798_000_000_123;
const longInputs: Message = {
  t: 'inputs',
  run: 2 ** 48 - 1,
  last: 2 ** 32 - 1,
  buttons: Array.from({ length: 20 }, (_, i) => (i * 37) % 256),
  ack: 2 ** 32 - 1,
  lead: -1.5,
};
const messages: Message[] = [
  { t: 'hello', run: now, room: 0, way: 'lanterns' },
  { t: 'hello', run: 0, room: 255, way: 'lanterns' },
  { t: 'hello', run: now, room: 3, way: 'lanterns', tale: { seconds: 1234.016666666667, falls: 17, dragged: [0.1, 1e9] } },
  { t: 'inputs', run: now, last: 0, buttons: [0], ack: 1 },
  { t: 'inputs', run: now, last: 4711, buttons: [255, 0, 5], ack: 4700, lead: 0 },
  longInputs,
  { t: 'print', run: now, tick: 30, value: 0 },
  { t: 'print', run: now, tick: 2 ** 32 - 1, value: 0xffff_ffff },
  { t: 'state', run: now, tick: 90, data: new Uint8Array(0) },
  { t: 'pause', run: now, turn: 1, heard: 0, known: false },
  { t: 'signal', run: now, kind: 'point', at: { room: 3, x: -12.25, y: 0.5 } },
  { t: 'signal', run: now, kind: 'count', at: 2 ** 32 - 1 },
  { t: 'names', run: now, names: ['', ''] },
  { t: 'names', run: now, names: ['Zoë 🐉', 'ابن الحديد'] },
  { t: 'signal', run: now, kind: 'cheer' },
  { t: 'signal', run: now, kind: 'panic' },
  { t: 'pause', run: now, turn: 2 ** 32 - 1, heard: 2 ** 32 - 1, known: true },
];

test('every message survives encode and decode', () => {
  for (const m of messages) expect(there(m)).toEqual(m);
  const state: Message = { t: 'state', run: now, tick: 210, data: playedWorld() };
  expect(state.data.length).toBeGreaterThan(4000);
  expect(there(state)).toEqual(state);
});

test('an inputs message is at most 40 bytes', () => {
  expect(encode(longInputs).length).toBe(38);
  for (const m of messages) if (m.t === 'inputs') expect(encode(m).length).toBeLessThanOrEqual(38);
});

test('hello is 10 bytes, with the room and the way before the last, and 38 with a tale', () => {
  expect(encode({ t: 'hello', run: now, room: 3, way: 'lanterns' })).toHaveLength(10);
  expect(encode({ t: 'hello', run: now, room: 3, way: 'lanterns', tale: { seconds: 1, falls: 1, dragged: [1, 1] } })).toHaveLength(38);
  expect(encode({ t: 'hello', run: now, room: 3, way: 'cursed' }).slice(7)).toEqual(new Uint8Array([3, 1, 0]));
});

test('lead is kept to a hundredth of a tick, and to its limit when it is absurd', () => {
  const lead = (value: number) => (there({ t: 'inputs', run: 1, last: 5, buttons: [1], ack: 2, lead: value }) as { lead?: number }).lead!;
  for (const value of [0.123456, -11.98765, 99.99]) expect(Math.abs(lead(value) - value)).toBeLessThan(0.01);
  expect(lead(1e9)).toBeGreaterThan(100);
  expect(lead(-1e9)).toBeLessThan(-100);
});

test('truncated, oversized and random bytes decode to null', () => {
  for (const m of [...messages, { t: 'state', run: 1, tick: 30, data: playedWorld().slice(0, 300) } as Message]) {
    const bytes = encode(m);
    for (let length = 0; length < bytes.length; length++) expect(decode(buffer(bytes.subarray(0, length)))).toBeNull();
    for (const more of [1, 2, 100]) expect(decode(buffer(new Uint8Array([...bytes, ...new Uint8Array(more)])))).toBeNull();
  }
  expect(decode(buffer(encode({ t: 'state', run: 1, tick: 1, data: new Uint8Array(MAX_STATE_BYTES + 1) })))).toBeNull();
  const roll = dice(1);
  for (let i = 0; i < 10_000; i++) {
    const bytes = Uint8Array.from({ length: roll(1000) }, () => roll(256));
    expect(decode(buffer(bytes)), `[${bytes}]`).toBeNull();
  }
});

test('whatever the bytes are, only true messages come out', () => {
  const roll = dice(2);
  let accepted = 0;
  for (let i = 0; i < 50_000; i++) {
    // A true message with a few bytes changed.
    const bytes = encode(messages[roll(messages.length)]).slice();
    for (let n = roll(4); n >= 0; n--) bytes[roll(bytes.length)] = roll(256);
    const m = decode(buffer(bytes));
    if (m === null) continue;
    accepted++;
    expect(isMessage(m), JSON.stringify(m)).toBe(true);
  }
  expect(accepted).toBeGreaterThan(1000);
});

test.each<[string, Message]>([
  ['no buttons', { t: 'inputs', run: 1, last: 5, buttons: [], ack: 1 }],
  ['too many buttons', { t: 'inputs', run: 1, last: 50, buttons: Array(21).fill(0), ack: 1 }],
  ['buttons from before the start', { t: 'inputs', run: 1, last: 1, buttons: [0, 0, 0], ack: 1 }],
])('inputs with %s decode to null', (_, m) => {
  expect(there(m)).toBeNull();
});

test('a large state goes in parts and comes together again', () => {
  const roll = dice(3);
  const data = Uint8Array.from({ length: 100_000 }, () => roll(256));
  const m: Message = { t: 'state', run: now, tick: 300, data };
  const parts = split(encode(m));
  expect(parts.length).toBeGreaterThan(5);
  for (const part of parts) expect(part.length).toBeLessThanOrEqual(PART_BYTES);
  const joiner = new Joiner();
  const whole = parts.map((part) => joiner.take(buffer(part)));
  expect(whole.slice(0, -1).every((w) => w === null)).toBe(true);
  expect(decode(whole.at(-1)!)).toEqual(m);
  // What is small goes as it is, also in between.
  expect(split(encode(messages[0]))).toEqual([encode(messages[0])]);
  expect(decode(joiner.take(buffer(encode(messages[0])))!)).toEqual(messages[0]);
});

test('parts that do not fit are dropped, and never add up to more than a state', () => {
  const data = new Uint8Array(50_000);
  const parts = split(encode({ t: 'state', run: 1, tick: 30, data })).map(buffer);
  const joiner = new Joiner();
  const joined = (list: ArrayBuffer[]) => list.map((p) => joiner.take(p)).filter((w) => w !== null).length;
  // One missing, one twice, the wrong way round, only the end.
  expect(joined([parts[0], parts[2], parts[3]])).toBe(0);
  expect(joined([parts[0], parts[1], parts[1], parts[2], parts[3]])).toBe(0);
  expect(joined(parts.toReversed())).toBe(0);
  expect(joined([parts[3]])).toBe(0);
  // Begun again, which is no harm.
  expect(joined([parts[0], parts[1], ...parts])).toBe(1);

  // Says that it is the first of far too many.
  const huge = new Uint8Array(parts[0].slice(0));
  new DataView(huge.buffer).setUint32(1, 2 ** 32 - 1);
  expect(joiner.take(huge.buffer)).toBeNull();
  expect(joiner['size']).toBe(0);
  // Empty ones and stumps.
  for (let length = 0; length <= 9; length++) expect(joiner.take(parts[0].slice(0, length))?.byteLength ?? 0).toBe(0);
  expect(joiner['size']).toBe(0);
});

test.each([
  [0, 0],
  [50, 0.02],
  [150, 0.1],
])('sessions play the same with packed messages as without: one-way %i ms, loss %f', (oneWayMs, loss) => {
  const play = (packed: boolean) => {
    const d = start({ oneWayMs, loss, jitterMs: oneWayMs / 5 }, 7);
    if (packed) d.tap = (m) => [there(m)];
    // One window that was away for a while has to be let catch up: this is what lead is for.
    d.run(3000);
    d.sides[1].paused = true;
    d.run(150);
    d.sides[1].paused = false;
    if (loss === 0) expectInStep(d, 1800);
    else expectSame(d, 1800);
    return { ms: d.ms, ticks: d.sides.map((s) => s.world.tick), stats: d.sides.map((s) => ({ ...s.session.stats })) };
  };
  expect(play(true)).toEqual(play(false));
}, 30_000);
