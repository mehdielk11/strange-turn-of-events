import { expect, test } from 'vitest';
import { isMessage, LagLink, type Link, type Message } from '../../src/net/link';

/** A lagging link whose far end notes when each message (told apart by its run) comes out. */
function lagging(seed = 1) {
  const clock = { ms: 0 };
  const out: { run: number; at: number }[] = [];
  let receive: ((m: Message) => void) | undefined;
  let closed = false;
  const inner: Link = {
    send: (m) => out.push({ run: m.run, at: clock.ms }),
    onMessage: (cb) => (receive = cb),
    close: () => (closed = true),
  };
  const link = new LagLink(inner, () => clock.ms, seed);
  /** Sends one message per ms, pumping each ms, then waits for the rest. */
  const sendMany = (count: number) => {
    for (let run = 0; run < count + 1000; run++) {
      clock.ms = run;
      if (run < count) link.send({ t: 'hello', run, room: 0, way: 'lanterns' });
      link.pump();
    }
    return out;
  };
  return { link, clock, out, sendMany, receive: (m: Message) => receive?.(m), isClosed: () => closed };
}

test('without lag everything arrives at the next pump, in order', () => {
  const { link, out } = lagging();
  for (let run = 0; run < 5; run++) link.send({ t: 'hello', run, room: 0, way: 'lanterns' });
  expect(out).toEqual([]);
  link.pump();
  expect(out.map((o) => o.run)).toEqual([0, 1, 2, 3, 4]);
});

test('nextDue is the time of the message that comes out first', () => {
  const { link, clock } = lagging();
  expect(link.nextDue).toBeNull();
  link.oneWayMs = 50;
  link.send({ t: 'hello', run: 1, room: 0, way: 'lanterns' });
  link.oneWayMs = 20;
  link.send({ t: 'hello', run: 2, room: 0, way: 'lanterns' });
  expect(link.nextDue).toBe(20);
  clock.ms = 20;
  link.pump();
  expect(link.nextDue).toBe(50);
  clock.ms = 50;
  link.pump();
  expect(link.nextDue).toBeNull();
});

test('messages arrive after the one-way time, not before', () => {
  const { link, clock, out } = lagging();
  link.oneWayMs = 50;
  link.send({ t: 'hello', run: 1, room: 0, way: 'lanterns' });
  clock.ms = 49;
  link.pump();
  expect(out).toEqual([]);
  clock.ms = 50;
  link.pump();
  link.pump();
  expect(out).toEqual([{ run: 1, at: 50 }]);
});

test('jitter adds up to its own length and changes the order', () => {
  const { link, sendMany } = lagging();
  link.oneWayMs = 50;
  link.jitterMs = 30;
  const out = sendMany(1000);
  expect(out).toHaveLength(1000);
  const delays = out.map((o) => o.at - o.run);
  expect(Math.min(...delays)).toBeGreaterThanOrEqual(50);
  expect(Math.min(...delays)).toBeLessThan(53);
  expect(Math.max(...delays)).toBeLessThanOrEqual(80);
  expect(Math.max(...delays)).toBeGreaterThan(77);
  expect(out.map((o) => o.run)).not.toEqual([...out.map((o) => o.run)].sort((a, b) => a - b));
});

test('loss drops that share of the messages, the same ones for the same seed', () => {
  const lost = (seed: number, loss: number) => {
    const { link, sendMany } = lagging(seed);
    link.loss = loss;
    return sendMany(5000).map((o) => o.run);
  };
  expect(lost(1, 0)).toHaveLength(5000);
  expect(lost(1, 1)).toHaveLength(0);
  const some = lost(1, 0.1);
  expect(some.length).toBeGreaterThan(4400);
  expect(some.length).toBeLessThan(4600);
  expect(lost(1, 0.1)).toEqual(some);
  expect(lost(2, 0.1)).not.toEqual(some);
});

test('incoming messages pass straight through; closing drops what is under way', () => {
  const { link, receive, out, isClosed } = lagging();
  const got: Message[] = [];
  link.onMessage((m) => got.push(m));
  receive({ t: 'hello', run: 3, room: 0, way: 'lanterns' });
  expect(got).toEqual([{ t: 'hello', run: 3, room: 0, way: 'lanterns' }]);
  link.send({ t: 'hello', run: 4, room: 0, way: 'lanterns' });
  link.close();
  link.pump();
  expect(out).toEqual([]);
  expect(isClosed()).toBe(true);
});

test.each<[string, unknown, boolean]>([
  ['hello', { t: 'hello', run: 1, room: 0, way: 'lanterns' }, true],
  ['inputs', { t: 'inputs', run: 1, last: 3, buttons: [0, 255], ack: 2 }, true],
  ['inputs with a lead', { t: 'inputs', run: 1, last: 3, buttons: [0], ack: 2, lead: -1.5 }, true],
  ['print', { t: 'print', run: 1, tick: 30, value: 0xffffffff }, true],
  ['state', { t: 'state', run: 1, tick: 30, data: new Uint8Array(3) }, true],
  ['a point', { t: 'signal', run: 1, kind: 'point', at: { room: 255, x: -3.5, y: 1e4 } }, true],
  ['a count', { t: 'signal', run: 1, kind: 'count', at: 400 }, true],
  ['an emote', { t: 'signal', run: 1, kind: 'sorry' }, true],
  ['an unknown signal', { t: 'signal', run: 1, kind: 'bye' }, false],
  ['a signal from what every object has', { t: 'signal', run: 1, kind: 'constructor' }, false],
  ['a point nowhere', { t: 'signal', run: 1, kind: 'point' }, false],
  ['a point that is no place', { t: 'signal', run: 1, kind: 'point', at: { room: 0, x: NaN, y: 0 } }, false],
  ['a point beyond everything', { t: 'signal', run: 1, kind: 'point', at: { room: 0, x: 0, y: 1e30 } }, false],
  ['a point in no room', { t: 'signal', run: 1, kind: 'point', at: { room: 256, x: 0, y: 0 } }, false],
  ['a count to half a tick', { t: 'signal', run: 1, kind: 'count', at: 0.5 }, false],
  ['a count to nothing', { t: 'signal', run: 1, kind: 'count' }, false],
  ['an emote with more to it', { t: 'signal', run: 1, kind: 'cheer', at: 3 }, false],
  ['nothing', undefined, false],
  ['null', null, false],
  ['text', 'hello', false],
  ['an unknown kind', { t: 'bye', run: 1 }, false],
  ['hello from the last room there can be', { t: 'hello', run: 1, room: 255, way: 'lanterns' }, true],
  ['hello with a tale', { t: 'hello', run: 1, room: 0, way: 'lanterns', tale: { seconds: 1.5, falls: 2, dragged: [0, 3.25] } }, true],
  ['a tale of endless time', { t: 'hello', run: 1, room: 0, way: 'lanterns', tale: { seconds: Infinity, falls: 2, dragged: [0, 3] } }, false],
  ['a tale of far too much time', { t: 'hello', run: 1, room: 0, way: 'lanterns', tale: { seconds: 1e12, falls: 2, dragged: [0, 3] } }, false],
  ['a tale of less than nothing', { t: 'hello', run: 1, room: 0, way: 'lanterns', tale: { seconds: 1, falls: 2, dragged: [0, -3] } }, false],
  ['a tale of NaN', { t: 'hello', run: 1, room: 0, way: 'lanterns', tale: { seconds: 1, falls: 2, dragged: [NaN, 3] } }, false],
  ['a tale of half a fall', { t: 'hello', run: 1, room: 0, way: 'lanterns', tale: { seconds: 1, falls: 2.5, dragged: [0, 3] } }, false],
  ['a tale of one hero', { t: 'hello', run: 1, room: 0, way: 'lanterns', tale: { seconds: 1, falls: 2, dragged: [3] } }, false],
  ['a tale that is none', { t: 'hello', run: 1, room: 0, way: 'lanterns', tale: 'long ago' }, false],
  ['hello in a way that there is not', { t: 'hello', run: 1, room: 0, way: 'sideways' }, false],
  ['hello without a way', { t: 'hello', run: 1, room: 0 }, false],
  ['hello without a room', { t: 'hello', run: 1 }, false],
  ['a room beyond a byte', { t: 'hello', run: 1, room: 256, way: 'lanterns' }, false],
  ['a room before the first', { t: 'hello', run: 1, room: -1, way: 'lanterns' }, false],
  ['half a room', { t: 'hello', run: 1, room: 1.5, way: 'lanterns' }, false],
  ['a room in words', { t: 'hello', run: 1, room: '1', way: 'lanterns' }, false],
  ['no run', { t: 'hello', room: 0 }, false],
  ['a run that is no number', { t: 'hello', run: NaN, room: 0, way: 'lanterns' }, false],
  ['a run with no next one', { t: 'hello', run: Number.MAX_SAFE_INTEGER, room: 0, way: 'lanterns' }, false],
  ['a negative run', { t: 'hello', run: -1, room: 0 }, false],
  ['no buttons', { t: 'inputs', run: 1, last: 3, buttons: [], ack: 2 }, false],
  ['more buttons than 20', { t: 'inputs', run: 1, last: 30, buttons: Array(21).fill(0), ack: 2 }, false],
  ['buttons before tick 0', { t: 'inputs', run: 1, last: 1, buttons: [0, 0, 0], ack: 2 }, false],
  ['an unknown button', { t: 'inputs', run: 1, last: 3, buttons: [256], ack: 2 }, false],
  ['half a button', { t: 'inputs', run: 1, last: 3, buttons: [0.5], ack: 2 }, false],
  ['buttons that are no list', { t: 'inputs', run: 1, last: 3, buttons: 'ab', ack: 2 }, false],
  ['a hole in the list', { t: 'inputs', run: 1, last: 3, buttons: Array(2), ack: 2 }, false],
  ['no ack', { t: 'inputs', run: 1, last: 3, buttons: [0] }, false],
  ['an endless lead', { t: 'inputs', run: 1, last: 3, buttons: [0], ack: 2, lead: Infinity }, false],
  ['half a tick', { t: 'print', run: 1, tick: 1.5, value: 1 }, false],
  ['too large a print', { t: 'print', run: 1, tick: 30, value: 2 ** 32 }, false],
  ['pause', { t: 'pause', run: 1, turn: 1, heard: 0, known: false }, true],
  ['half a turn', { t: 'pause', run: 1, turn: 0.5, heard: 0, known: false }, false],
  ['too large a turn', { t: 'pause', run: 1, turn: 2 ** 32, heard: 0, known: false }, false],
  ['less than nothing heard', { t: 'pause', run: 1, turn: 1, heard: -1, known: false }, false],
  ['known in words', { t: 'pause', run: 1, turn: 1, heard: 0, known: 'no' }, false],
  ['names', { t: 'names', run: 1, names: ['Mia', ''] }, true],
  ['no names', { t: 'names', run: 1 }, false],
  ['one name', { t: 'names', run: 1, names: ['Mia'] }, false],
  ['a hole for a name', { t: 'names', run: 1, names: Array(2) }, false],
  ['a name that is too long', { t: 'names', run: 1, names: ['Mia', 'x'.repeat(13)] }, false],
  ['a name of two lines', { t: 'names', run: 1, names: ['Mi\na', ''] }, false],
  ['a name written backwards', { t: 'names', run: 1, names: ['\u202eaiM', ''] }, false],
  ['a state that is no bytes', { t: 'state', run: 1, tick: 30, data: [1, 2] }, false],
])('%s: a proper message or not', (_name, m, ok) => {
  expect(isMessage(m)).toBe(ok);
});
