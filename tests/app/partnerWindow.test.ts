import { expect, test } from 'vitest';
import { PartnerWindow, type Channel } from '../../src/app/partnerWindow';
import { Btn } from '../../src/sim/buttons';

/** Windows joined as by a BroadcastChannel: each hears all but itself. */
function setUp() {
  const clock = { ms: 0 };
  const channels: Channel[] = [];
  const open = (player: 0 | 1) => {
    const channel: Channel = {
      onmessage: null,
      postMessage: (data) => {
        const e = { data: structuredClone(data) } as MessageEvent;
        for (const c of channels) if (c !== channel) c.onmessage?.call(c as BroadcastChannel, e);
      },
      close: () => void channels.splice(channels.indexOf(channel), 1),
    };
    channels.push(channel);
    const heard: string[] = [];
    const window = new PartnerWindow(channel, player, () => clock.ms, {
      lag: (lag) => heard.push(`lag ${lag.pingMs} ${lag.lossPercent}`),
      won: () => heard.push('won'),
      failed: () => heard.push('failed'),
      replaced: () => heard.push('replaced'),
    });
    return { window, heard };
  };
  return { clock, open };
}

test('the focused window reads for the other, whose keys go up when the focus is lost', () => {
  const { open } = setUp();
  const [a, b] = [open(0).window, open(1).window];
  a.tell(true, Btn.Right);
  expect(b.focused).toBe(true);
  expect([b.read(), b.read()]).toEqual([Btn.Right, Btn.Right]);
  a.tell(false, 0);
  expect(b.focused).toBe(false);
  expect(b.read()).toBe(0);
});

test('a tap that came and went between two frames is read once', () => {
  const { open } = setUp();
  const [a, b] = [open(0).window, open(1).window];
  a.tell(true, Btn.Jump);
  a.tell(true, 0);
  expect([b.read(), b.read()]).toEqual([Btn.Jump, 0]);
});

test('a tap from while this window ran no frames is not played back when it returns', () => {
  const { clock, open } = setUp();
  const [a, b] = [open(0).window, open(1).window];
  a.tell(true, Btn.Jump);
  // Hidden for 5 s, while the other window goes on.
  for (let i = 0; i < 300; i++) {
    clock.ms += 16;
    a.tell(true, i === 295 ? Btn.Tug : 0);
  }
  expect([b.read(), b.read()]).toEqual([Btn.Tug, 0]);
});

test('keys do not stay held when the focused window is closed, or dies without a word', () => {
  const { clock, open } = setUp();
  const [a, b] = [open(0).window, open(1).window];
  a.tell(true, Btn.Right);
  b.read();
  a.close();
  expect(b.focused).toBe(false);
  expect(b.read()).toBe(0);

  open(0).window.tell(true, Btn.Right);
  clock.ms += 200;
  expect(b.read()).toBe(Btn.Right);
  clock.ms += 200;
  expect(b.focused).toBe(false);
  expect(b.read()).toBe(0);
});

test('lag set in one window reaches the other, also one opened later', () => {
  const { open } = setUp();
  const [a, b] = [open(0), open(1)];
  b.window.setLag({ pingMs: 120, lossPercent: 3 });
  expect(a.heard).toEqual(['lag 120 3']);
  b.window.close();
  expect(open(1).heard).toEqual(['lag 120 3']);
});

test('reaching the flag is told to the other window', () => {
  const { open } = setUp();
  const [a, b] = [open(0), open(1)];
  a.window.tellWon();
  expect(a.heard).not.toContain('won');
  expect(b.heard).toContain('won');
});

test('an error in one window is told to the other', () => {
  const { open } = setUp();
  const [a, b] = [open(0), open(1)];
  a.window.tellFailed();
  a.window.close();
  expect(a.heard).not.toContain('failed');
  expect(b.heard).toContain('failed');
});

test('a second window of the same player takes over from the first', () => {
  const { open } = setUp();
  const [a, b, again] = [open(0), open(1), open(0)];
  expect(a.heard).toContain('replaced');
  expect(b.heard).not.toContain('replaced');
  expect(again.heard).not.toContain('replaced');
});
