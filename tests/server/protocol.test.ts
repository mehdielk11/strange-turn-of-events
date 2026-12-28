import { expect, test } from 'vitest';
import { BEAT, isRoomCode, parseToClient, parseToServer } from '../../server/protocol';

const seat = { taken: true, online: false, hero: 1, ready: false };

test.each([
  { t: 'join', version: '1' },
  { t: 'join', version: '1', token: 'abc' },
  { t: 'join', version: '1', token: 'abc', ifUnused: true },
  { t: 'stop' },
  { t: 'here' },
  { t: 'hero', hero: 0 },
  { t: 'hero', hero: 1 },
  { t: 'hero', hero: null },
  { t: 'ready', ready: false },
  { t: 'signal', data: { sdp: 'x', list: [1, null] } },
  { t: 'signal', data: null },
])('the server understands %j', (m) => {
  expect(parseToServer(JSON.stringify(m))).toEqual(m);
});

test.each([
  '',
  '{',
  'null',
  '[]',
  '"join"',
  '{}',
  '{"t":"leave"}',
  '{"t":"toString"}',
  '{"t":"join"}',
  '{"t":"join","version":1}',
  '{"t":"join","version":""}',
  '{"t":"join","version":"1","token":null}',
  '{"t":"join","version":"1","token":"a","ifUnused":false}',
  '{"t":"join","version":"1","ifUnused":true}',
  '{"t":"hero","hero":2}',
  '{"t":"hero","hero":"0"}',
  '{"t":"hero"}',
  '{"t":"ready"}',
  '{"t":"ready","ready":1}',
  '{"t":"signal"}',
  JSON.stringify({ t: 'join', version: 'v'.repeat(101) }),
  JSON.stringify({ t: 'join', version: '1', token: 'k'.repeat(101) }),
])('the server does not accept %s', (text) => {
  expect(parseToServer(text)).toBeNull();
});

test.each([
  { t: 'joined', seat: 1, token: 'abc' },
  { t: 'room', seats: [seat, { taken: false, online: false, hero: null, ready: false }], started: true },
  { t: 'signal', data: [1] },
  { t: 'there' },
  { t: 'refused', why: 'full' },
  { t: 'refused', why: 'gone' },
  { t: 'refused', why: 'version' },
])('the browser understands %j', (m) => {
  expect(parseToClient(JSON.stringify(m))).toEqual(m);
});

test.each([
  'x',
  'null',
  '{"t":"joined","seat":2,"token":"a"}',
  '{"t":"joined","seat":0}',
  '{"t":"refused","why":"tired"}',
  '{"t":"signal"}',
  JSON.stringify({ t: 'room', seats: [seat], started: true }),
  JSON.stringify({ t: 'room', seats: [seat, seat, seat], started: true }),
  JSON.stringify({ t: 'room', seats: [seat, { ...seat, hero: 5 }], started: true }),
  JSON.stringify({ t: 'room', seats: [seat, { ...seat, online: 'yes' }], started: true }),
  JSON.stringify({ t: 'room', seats: [seat, null], started: true }),
  JSON.stringify({ t: 'room', seats: [seat, seat] }),
])('the browser does not accept %s', (text) => {
  expect(parseToClient(text)).toBeNull();
});

test('the heartbeat is a message to both sides', () => {
  expect(parseToServer(BEAT)).toEqual({ t: 'beat' });
  expect(parseToClient(BEAT)).toEqual({ t: 'beat' });
  // The runtime answers this very text only, and this is how a browser writes it.
  expect(JSON.stringify({ t: 'beat' })).toBe(BEAT);
});

test('only what a message is made of is kept', () => {
  expect(parseToServer('{"t":"hero","hero":1,"seat":0}')).toEqual({ t: 'hero', hero: 1 });
});

test('a room code is 6 of the 28 characters', () => {
  expect(isRoomCode('BCDFGH')).toBe(true);
  expect(isRoomCode('234789')).toBe(true);
  for (const bad of ['', 'BCDFG', 'BCDFGHJ', 'bcdfgh', 'BCDFGA', 'BCDFG1', 'BCDFG0', 'BCDFGH\n', 'BC FGH', 'BCD%20']) {
    expect(isRoomCode(bad), JSON.stringify(bad)).toBe(false);
  }
});
