import { WAYS } from '../sim/world';
import { EMOTES, isMessage, type Message } from './link';
import { MAX_BUTTONS, MAX_STATE_BYTES, PART_BYTES } from './tuning';

/** The first byte of everything that is sent. */
const TYPE = { inputs: 1, print: 2, hello: 3, state: 4, part: 5, pause: 6, signal: 7, names: 8 } as const;

/** Type and run, which every message begins with. */
const HEAD_BYTES = 7;
/** With the room, the way to play by its place in `WAYS`, and whether a tale follows. */
const HELLO_BYTES = HEAD_BYTES + 3;
/** With a tale: seconds, falls, and by how much each was dragged. */
const TOLD_BYTES = HELLO_BYTES + 28;
const PRINT_BYTES = HEAD_BYTES + 8;
const PAUSE_BYTES = HEAD_BYTES + 9;
/** With the kind of signal, by its place in `KINDS`. */
const SIGNAL_BYTES = HEAD_BYTES + 1;
const COUNT_BYTES = SIGNAL_BYTES + 4;
const POINT_BYTES = SIGNAL_BYTES + 9;
const KINDS = ['point', 'count', ...EMOTES] as const;
/** Without its buttons, of one byte each. All eight bits are in use. */
const INPUTS_BYTES = HEAD_BYTES + 11;
/** Without the world. */
const STATE_BYTES = HEAD_BYTES + 8;
/** Without the names. Of each, its length comes first. */
const NAMES_BYTES = HEAD_BYTES + 2;
/** Before the piece itself: type, length of the whole, and where in it the piece begins. */
const PART_HEAD_BYTES = 9;

/** `lead` is sent in this fraction of a tick, as a whole number of 2 bytes: up to 128 ticks either way. */
const LEAD_STEPS = 256;
const MAX_LEAD = 32767;
const NO_LEAD = -32768;

/** The bytes of a message, for `decode` on the other side. */
export function encode(m: Message): Uint8Array<ArrayBuffer> {
  switch (m.t) {
    case 'hello': {
      const { bytes, view } = start(m, m.tale ? TOLD_BYTES : HELLO_BYTES);
      view.setUint8(7, m.room);
      view.setUint8(8, WAYS.indexOf(m.way));
      if (m.tale) {
        view.setUint8(9, 1);
        view.setFloat64(10, m.tale.seconds);
        view.setUint32(18, m.tale.falls);
        // In full, as both sides count on from the same numbers.
        m.tale.dragged.forEach((metres, i) => view.setFloat64(22 + 8 * i, metres));
      }
      return bytes;
    }
    case 'inputs': {
      const { bytes, view } = start(m, INPUTS_BYTES + m.buttons.length);
      view.setUint32(7, m.last);
      view.setUint32(11, m.ack);
      const lead = Math.max(-MAX_LEAD, Math.min(MAX_LEAD, Math.round((m.lead ?? 0) * LEAD_STEPS)));
      view.setInt16(15, m.lead === undefined ? NO_LEAD : lead);
      view.setUint8(17, m.buttons.length);
      bytes.set(m.buttons, INPUTS_BYTES);
      return bytes;
    }
    case 'print': {
      const { bytes, view } = start(m, PRINT_BYTES);
      view.setUint32(7, m.tick);
      view.setUint32(11, m.value);
      return bytes;
    }
    case 'state': {
      const { bytes, view } = start(m, STATE_BYTES + m.data.length);
      view.setUint32(7, m.tick);
      view.setUint32(11, m.data.length);
      bytes.set(m.data, STATE_BYTES);
      return bytes;
    }
    case 'pause': {
      const { bytes, view } = start(m, PAUSE_BYTES);
      view.setUint32(7, m.turn);
      view.setUint32(11, m.heard);
      view.setUint8(15, Number(m.known));
      return bytes;
    }
    case 'names': {
      const [wren, bodkin] = m.names.map((name) => new TextEncoder().encode(name));
      const { bytes, view } = start(m, NAMES_BYTES + wren.length + bodkin.length);
      view.setUint8(7, wren.length);
      bytes.set(wren, 8);
      view.setUint8(8 + wren.length, bodkin.length);
      bytes.set(bodkin, NAMES_BYTES + wren.length);
      return bytes;
    }
    case 'signal': {
      const { bytes, view } = start(m, m.kind === 'point' ? POINT_BYTES : m.kind === 'count' ? COUNT_BYTES : SIGNAL_BYTES);
      view.setUint8(7, KINDS.indexOf(m.kind));
      if (m.kind === 'count') view.setUint32(8, m.at);
      if (m.kind === 'point') {
        view.setUint8(8, m.at.room);
        view.setFloat32(9, m.at.x);
        view.setFloat32(13, m.at.y);
      }
      return bytes;
    }
  }
}

/** Room for a message, with its type and run filled in. */
function start({ t, run }: Message, length: number) {
  const bytes = new Uint8Array(length);
  const view = new DataView(bytes.buffer);
  view.setUint8(0, TYPE[t]);
  view.setUint16(1, Math.floor(run / 2 ** 32));
  view.setUint32(3, run % 2 ** 32);
  return { bytes, view };
}

/** The message in what came over the wire; null for anything malformed. A world stays in the memory of `data`. */
export function decode(data: ArrayBuffer): Message | null {
  if (data.byteLength < HEAD_BYTES) return null;
  const view = new DataView(data);
  const m = read(view, view.getUint16(1) * 2 ** 32 + view.getUint32(3));
  return isMessage(m) ? m : null;
}

function read(view: DataView<ArrayBuffer>, run: number): Message | null {
  const length = view.byteLength;
  switch (view.getUint8(0)) {
    case TYPE.hello: {
      if (length < HELLO_BYTES || view.getUint8(9) > 1 || length !== (view.getUint8(9) ? TOLD_BYTES : HELLO_BYTES)) return null;
      const hello: Message = { t: 'hello', run, room: view.getUint8(7), way: WAYS[view.getUint8(8)] };
      if (length === HELLO_BYTES) return hello;
      return { ...hello, tale: { seconds: view.getFloat64(10), falls: view.getUint32(18), dragged: [view.getFloat64(22), view.getFloat64(30)] } };
    }
    case TYPE.inputs: {
      if (length <= INPUTS_BYTES || length > INPUTS_BYTES + MAX_BUTTONS || view.getUint8(17) !== length - INPUTS_BYTES) return null;
      const buttons = Array.from(new Uint8Array(view.buffer, INPUTS_BYTES));
      const m: Message = { t: 'inputs', run, last: view.getUint32(7), buttons, ack: view.getUint32(11) };
      const lead = view.getInt16(15);
      if (lead !== NO_LEAD) m.lead = lead / LEAD_STEPS;
      return m;
    }
    case TYPE.print:
      return length === PRINT_BYTES ? { t: 'print', run, tick: view.getUint32(7), value: view.getUint32(11) } : null;
    case TYPE.state:
      if (length < STATE_BYTES || length > STATE_BYTES + MAX_STATE_BYTES || view.getUint32(11) !== length - STATE_BYTES) return null;
      return { t: 'state', run, tick: view.getUint32(7), data: new Uint8Array(view.buffer, STATE_BYTES) };
    case TYPE.pause:
      if (length !== PAUSE_BYTES || view.getUint8(15) > 1) return null;
      return { t: 'pause', run, turn: view.getUint32(7), heard: view.getUint32(11), known: view.getUint8(15) === 1 };
    case TYPE.names: {
      const wren = length > HEAD_BYTES ? view.getUint8(7) : 0;
      if (length < NAMES_BYTES + wren || length !== NAMES_BYTES + wren + view.getUint8(8 + wren)) return null;
      const text = (from: number, size: number): string => new TextDecoder().decode(new Uint8Array(view.buffer, from, size));
      return { t: 'names', run, names: [text(8, wren), text(NAMES_BYTES + wren, length - NAMES_BYTES - wren)] };
    }
    case TYPE.signal: {
      if (length < SIGNAL_BYTES) return null;
      const kind = KINDS[view.getUint8(7)];
      if (kind === 'count') return length === COUNT_BYTES ? { t: 'signal', run, kind, at: view.getUint32(8) } : null;
      if (kind !== 'point') return length === SIGNAL_BYTES ? { t: 'signal', run, kind } : null;
      if (length !== POINT_BYTES) return null;
      return { t: 'signal', run, kind, at: { room: view.getUint8(8), x: view.getFloat32(9), y: view.getFloat32(13) } };
    }
    default:
      return null;
  }
}

/** What to send for a message: itself, or if it is large, parts for the other side's `Joiner`. */
export function split(bytes: Uint8Array<ArrayBuffer>): Uint8Array<ArrayBuffer>[] {
  if (bytes.length <= PART_BYTES) return [bytes];
  const parts: Uint8Array<ArrayBuffer>[] = [];
  const most = PART_BYTES - PART_HEAD_BYTES;
  for (let from = 0; from < bytes.length; from += most) {
    const piece = bytes.subarray(from, from + most);
    const part = new Uint8Array(PART_HEAD_BYTES + piece.length);
    const view = new DataView(part.buffer);
    view.setUint8(0, TYPE.part);
    view.setUint32(1, bytes.length);
    view.setUint32(5, from);
    part.set(piece, PART_HEAD_BYTES);
    parts.push(part);
  }
  return parts;
}

/** Puts parts together again. They must come in order, none missing. It holds no more than what has really come. */
export class Joiner {
  private pieces: Uint8Array[] = [];
  private size = 0;

  /** Returns the bytes of a message once it is complete; what is not a part is complete already. */
  take(data: ArrayBuffer): ArrayBuffer | null {
    if (data.byteLength === 0) return null;
    const view = new DataView(data);
    if (view.getUint8(0) !== TYPE.part) return data;
    if (data.byteLength <= PART_HEAD_BYTES) return this.drop();
    const [total, from] = [view.getUint32(1), view.getUint32(5)];
    if (from === 0) this.drop();
    const piece = new Uint8Array(data, PART_HEAD_BYTES);
    // Every part but the last is full, so that there cannot be a great many small ones.
    const length = Math.min(PART_BYTES - PART_HEAD_BYTES, total - from);
    if (total > STATE_BYTES + MAX_STATE_BYTES || from !== this.size || piece.length !== length) return this.drop();
    this.pieces.push(piece);
    this.size += piece.length;
    if (this.size < total) return null;
    const whole = new Uint8Array(total);
    let at = 0;
    for (const p of this.pieces) {
      whole.set(p, at);
      at += p.length;
    }
    this.drop();
    return whole.buffer;
  }

  private drop(): null {
    this.pieces = [];
    this.size = 0;
    return null;
  }
}
