/**
 * Every sound of the game, cut from recordings of BigSoundBank (see docs/sounds.md). None is made by a computer.
 *
 * A layer is [recording, from second, seconds, { gain, rate, at, in, out, low }]: `rate` plays it slower and lower or faster and higher,
 * `at` is when it comes in, `in` and `out` fade it, `low` takes away what is above so many Hz. Each kind of a sound is a list of
 * layers; kinds take turns, so that nothing that comes often is quite the same twice. `peak` is the loudest moment.
 */
const step = (from, more = {}) => ['0606', from, 0.17, { out: 0.08, ...more }];
const clink = (id, from, seconds = 0.12, more = {}) => [id, from, seconds, { out: seconds * 0.5, ...more }];
const stone = (from, seconds, more = {}) => ['1022', from, seconds, { out: Math.min(0.15, seconds * 0.4), ...more }];

export const sounds = {
  clink: { peak: 0.24, kinds: [['0615', 0.12], ['0615', 1.69], ['0615', 3.49], ['0615', 4.9], ['0615', 6.6], ['0615', 7.85], ['0619', 8.6], ['0619', 10.46]].map(([id, at]) => [clink(id, at)]) },
  pull: { peak: 0.2, loop: 0.25, kinds: [[['1133', 6, 3.2, { rate: 0.85, low: 7000 }]]] },
  tight: {
    peak: 0.5,
    kinds: [
      [['0359', 2.22, 0.75, { out: 0.3 }]],
      [['0359', 3.38, 0.45, { out: 0.2 }], clink('0619', 7.45, 0.2, { gain: 0.4, at: 0.05 })],
      [['0619', 23.9, 0.6, { out: 0.3 }]],
      [['0619', 35.62, 0.6, { out: 0.3 }]],
    ],
  },
  tightSoft: { peak: 0.24, kinds: [[['0359', 1.2, 0.3, { out: 0.15 }]], [clink('0619', 7.45, 0.2)], [clink('0619', 0.33, 0.2)], [clink('0619', 11.24, 0.18)]] },
  slack: { peak: 0.28, kinds: [[['0361', 0.05, 1.5, { out: 0.4 }]], [['0360', 0.15, 1.15, { out: 0.4 }]], [['0619', 2.05, 0.7, { out: 0.3 }]], [['0619', 10.15, 0.55, { out: 0.2 }]]] },
  snap: { peak: 0.5, kinds: [[['0359', 2.2, 1.5, { out: 0.4 }], stone(4.64, 0.3, { gain: 0.7, rate: 0.7 }), ['0357', 1, 0.45, { gain: 0.4, at: 0.35, out: 0.2 }]]] },
  stepWren: { peak: 0.13, kinds: [0.7, 1.52, 2.3, 3.79, 8.29, 12].map((at) => [step(at, { rate: 1.08 })]) },
  stepBodkin: {
    peak: 0.17,
    kinds: [[11.69, 0.33], [12.85, 9.24], [14.3, 8.6], [15.06, 7.45], [6.76, 11.24]].map(([at, link]) => [step(at, { rate: 0.8 }), clink('0619', link, 0.1, { gain: 0.16, at: 0.02 })]),
  },
  jumpWren: { peak: 0.16, kinds: [0.1, 0.47, 0.82].map((at) => [['0013', at, 0.17, { out: 0.08 }], step(2.3, { gain: 0.4 })]) },
  jumpBodkin: { peak: 0.2, kinds: [[2.2, 0.12], [0.47, 4.9], [0.82, 1.69]].map(([at, link]) => [['0013', at, 0.24, { rate: 0.75, out: 0.1 }], clink('0615', link, 0.14, { gain: 0.35, at: 0.03 }), step(3.79, { rate: 0.8, gain: 0.5 })]) },
  landWren: { peak: 0.3, kinds: [11.18, 0.7, 3.79].map((at, i) => [step(at, { rate: 0.85, len: 0.2 }), ['0013', [0.47, 0.82, 0.1][i], 0.16, { gain: 0.3, out: 0.08 }]]) },
  landBodkin: { peak: 0.42, kinds: [[6.2, 7.45], [8.28, 0.33], [3.1, 11.24]].map(([at, link]) => [stone(at, 0.22, { rate: 0.7, low: 3500 }), clink('0619', link, 0.2, { gain: 0.35, at: 0.015 }), step(11.18, { rate: 0.7, gain: 0.6 })]) },
  thud: { peak: 0.6, kinds: [[stone(14.95, 0.35, { rate: 0.5, low: 2500 }), stone(4.64, 0.4, { rate: 0.55, gain: 0.7 }), ['0359', 2.22, 0.6, { gain: 0.3, at: 0.02, out: 0.3 }]]] },
  brace: { peak: 0.24, kinds: [[step(10.7, { len: 0.3 }), clink('0619', 9.24, 0.16, { gain: 0.5, at: 0.04 })], [step(15.05, { len: 0.3 }), clink('0619', 7.45, 0.16, { gain: 0.5, at: 0.04 })]] },
  tug: { peak: 0.34, kinds: [[['0360', 0.36, 0.7, { out: 0.3 }]], [['0361', 0.2, 0.55, { out: 0.2 }]]] },
  grab: { peak: 0.24, kinds: [[step(3.79, { rate: 0.9 }), ['0013', 4.64, 0.25, { gain: 0.5, out: 0.1 }]], [step(8.29, { rate: 0.9 }), ['0013', 5.2, 0.25, { gain: 0.5, out: 0.1 }]]] },
  slip: { peak: 0.26, kinds: [[['0013', 4.6, 0.8, { out: 0.3 }], stone(17.03, 0.45, { gain: 0.5, at: 0.1 })]] },
  heavy: { peak: 0.4, kinds: [[['0616', 12.4, 0.6, { rate: 0.7, out: 0.3 }], stone(14.95, 0.35, { rate: 0.5, gain: 0.9, at: 0.3, low: 2500 })]] },
  glow: { peak: 0.2, kinds: [[['0013', 4.6, 0.5, { gain: 0.5, in: 0.1, out: 0.3, rate: 0.8 }], ['2857', 8.3, 1, { gain: 0.8, at: 0.1, out: 0.5 }]]] },
  hum: { peak: 0.12, loop: 0.4, kinds: [[['2857', 18.4, 5.5, { low: 6000 }]]] },
  crackle: { peak: 0.24, kinds: [0.24, 1.12, 2.77, 3.73].map((at) => [['1299', at, 0.09, { rate: 0.7, out: 0.04 }]]) },
  crack: { peak: 0.55, kinds: [[stone(16.53, 1.3, { rate: 0.75 }), ['1299', 3.72, 0.4, { rate: 0.6, gain: 0.7 }], stone(8.27, 0.9, { rate: 0.7, gain: 0.7, at: 0.22 }), stone(10.08, 0.6, { rate: 0.8, gain: 0.5, at: 0.5 })]] },
  ghost: { peak: 0.2, kinds: [[['0147', 54.6, 2, { in: 0.5, out: 1.1 }]]] },
  ring: { peak: 0.6, kinds: [[['0135', 10, 6.5, { rate: 0.8, out: 3 }]]] },
  push: { peak: 0.24, kinds: [[['0135', 2, 0.8, { rate: 1.6, out: 0.5 }], clink('0619', 24, 0.15, { gain: 0.5 })]] },
  topple: {
    peak: 0.62,
    kinds: [[stone(14.94, 1, { rate: 0.5 }), ['0616', 30.4, 1.4, { rate: 0.55, gain: 0.45, in: 0.1, out: 0.5 }], stone(16.53, 1.5, { rate: 0.6, at: 0.9 }), stone(27.7, 1.4, { rate: 0.6, at: 1.6 }), stone(10.08, 1, { rate: 0.6, at: 2.3 }), ['0135', 10, 2.6, { rate: 0.6, at: 1.4, gain: 0.55, out: 1.6 }]]],
  },
  fall: { peak: 0.2, kinds: [[['0013', 4.4, 1.6, { in: 0.1, out: 0.5, rate: 1.1 }]], [['0013', 7.2, 2.2, { in: 0.1, out: 0.6, rate: 0.95 }], ['0619', 2.05, 0.8, { gain: 0.6, out: 0.3 }]]] },
  back: { peak: 0.24, kinds: [[step(11.18, { rate: 0.9 }), ['0356', 0.02, 0.7, { gain: 0.5, at: 0.05, out: 0.2 }]], [stone(6.2, 0.2, { rate: 0.7, low: 3500 }), ['0357', 1, 0.5, { gain: 0.5, at: 0.05, out: 0.2 }]]] },
  room: { peak: 0.2, kinds: [[['0135', 4, 1.98, { rate: 0.7, out: 1.4, low: 3000 }]]] },
  finished: { peak: 0.5, kinds: [[['0135', 6, 10, { out: 5 }]]] },
  count: { peak: 0.3, kinds: [[['1515', 11.6, 0.22, { rate: 1.1, out: 0.1 }]], [['0135', 8, 1.7, { rate: 1.5, out: 1 }]]] },
  // Cheer, sorry, laugh, panic.
  emote: {
    peak: 0.24,
    kinds: [
      [['0135', 2, 1.2, { rate: 2, out: 0.7 }], ['0135', 4, 1.4, { rate: 2.4, at: 0.16, out: 0.8 }]],
      [['0616', 45, 1.1, { rate: 1.3, out: 0.4 }]],
      [['0615', 0.45, 1.4, { rate: 1.25, out: 0.4 }]],
      [['0358', 0.02, 0.5, { out: 0.15 }], ['0356', 0.02, 0.65, { at: 0.35, out: 0.2 }]],
    ],
  },
  wind: { peak: 0.14, loop: 1.5, kinds: [[['0595', 12, 13, {}]]] },
};
