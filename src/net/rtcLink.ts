import type { Link, Message } from './link';
import * as T from './tuning';
import { decode, encode, Joiner, split } from './wire';

export { decode, encode } from './wire';

/** The question whose answer `warmUpRtc` waits for, once it was asked. */
let asked: Promise<void> | undefined;

/**
 * With the first connection after it was started, Chrome asks the graphics drivers what video they can encode. That
 * takes 3 to 4 seconds on the laptop this was measured on, and the page that makes the connection stands still until
 * then. Asking for the same beforehand does not stop the page. So call this as soon as a page may lead to a game. It is
 * done when connecting takes no time any more, or when there is no use in waiting; it never fails.
 */
export function warmUpRtc(): Promise<void> {
  return (asked ??= askForEncoders());
}

async function askForEncoders(): Promise<void> {
  // Not there in every browser, nor on a page that came over plain http from another computer.
  if (typeof VideoEncoder === 'undefined') return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const patience = new Promise((resolve) => (timer = setTimeout(resolve, T.WARM_UP_MS)));
  try {
    await Promise.race([VideoEncoder.isConfigSupported({ codec: 'vp8', width: 640, height: 480 }), patience]);
  } catch {
    // Then the first connection takes as long as it takes.
  } finally {
    clearTimeout(timer);
  }
}

/** Makes a connection that nobody uses, so that if one stands the page still, it is not the one that is needed. */
export function makeFirstConnection(): void {
  try {
    new RTCPeerConnection().close();
  } catch {
    // There is no such thing here, or it is turned off: connecting will fail, and the player will be told.
  }
}

/** What the two ends of a link tell each other through the room server until they have found each other. */
export type Signal =
  /** Offers and answers are numbered, so that a late answer cannot be taken for one to a newer offer. */
  | { offer: number; sdp: string }
  | { answer: number; sdp: string }
  | { candidate: RTCIceCandidateInit }
  /** Asks the end that makes the offers for a new one, as the connection has dropped. */
  | { again: true };

const CHECK_MS = 250;
/** Something to say when there is nothing to say. No message, so the other side only notes that it came. */
const BEAT = new Uint8Array(1);

/**
 * A direct connection to the partner's browser. When it drops it mends itself, for as long as both pages are there and
 * reach the room server.
 */
export class RtcLink implements Link {
  /** The connection is gone and will not come back, because the partner's page is. A new link is needed. */
  dead = false;
  /** Whether the partner is out of the server's reach as well. Then silence means sooner that nobody is there. */
  isDoubted = false;
  private readonly offers: boolean;
  private readonly servers: () => Promise<RTCConfiguration>;
  private readonly signal: (s: Signal) => void;
  private readonly changed: () => void;

  private phase: 'connecting' | 'open' | 'lost' = 'connecting';
  private pc: RTCPeerConnection | null = null;
  /** For what is told again or soon out of date, such as buttons: never waits for what got lost. */
  private fast: RTCDataChannel | null = null;
  /** For what has to arrive. */
  private sure: RTCDataChannel | null = null;
  private readonly joiner = new Joiner();
  private receive: (m: Message) => void = () => {};
  private closed = false;

  /** Everything that touches the connection, one after the other. */
  private work: Promise<void>;
  /** The number of the latest offer, made or taken. */
  private latest = 0;
  private answered = false;
  private offeredAt = -Infinity;
  private restartedAt = -Infinity;

  private readonly timer: ReturnType<typeof setInterval>;
  private checkedAt = performance.now();
  /** For how long nothing has come, leaving out the time in which this page stood still and could not have noticed. */
  private silentMs = 0;
  private sentAt = -Infinity;
  private lastHello = { run: -1, at: -Infinity };

  /**
   * One end `offers`, the other answers. `servers` is asked anew for each attempt and may take its time; `signal`
   * carries something to the other end's `take`; `changed` is told when `state` or `dead` has changed.
   */
  constructor(opts: {
    offers: boolean;
    servers: () => Promise<RTCConfiguration>;
    signal: (s: Signal) => void;
    changed: () => void;
  }) {
    this.offers = opts.offers;
    this.servers = opts.servers;
    this.signal = opts.signal;
    this.changed = opts.changed;
    this.work = this.connect().catch(() => {});
    this.timer = setInterval(() => this.check(), CHECK_MS);
  }

  get state(): 'connecting' | 'open' | 'lost' {
    return this.phase;
  }

  /** Whether the data goes through a relay. */
  get relayed(): boolean {
    const pair = this.pc?.sctp?.transport.iceTransport.getSelectedCandidatePair?.();
    return pair?.local?.type === 'relay' || pair?.remote?.type === 'relay';
  }

  send(m: Message): void {
    if (m.t === 'inputs' || m.t === 'print' || m.t === 'pause') {
      if (this.fast?.readyState === 'open' && this.fast.bufferedAmount < T.MAX_WAITING_BYTES) this.sendBytes(this.fast, encode(m));
      return;
    }
    // Behind that much, a world would come too late to be of use.
    if (this.sure?.readyState !== 'open' || this.sure.bufferedAmount > T.MAX_STATE_BYTES) return;
    if (m.t === 'hello') {
      const now = performance.now();
      if (m.run === this.lastHello.run && now - this.lastHello.at < T.HELLO_EVERY_MS) return;
      this.lastHello = { run: m.run, at: now };
    } else if (m.t === 'state' && m.data.length > T.MAX_STATE_BYTES) {
      throw new Error(`A world of ${m.data.length} bytes is too large to send`);
    }
    for (const part of split(encode(m))) this.sendBytes(this.sure, part);
  }

  onMessage(cb: (m: Message) => void): void {
    this.receive = cb;
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.phase = 'lost';
    clearInterval(this.timer);
    this.pc?.close();
  }

  /** Something that the other end gave to `signal`, as it came: it may be anything, and late. */
  take(signal: unknown): void {
    if (!isSignal(signal)) return;
    this.queue(async (pc) => {
      if ('candidate' in signal) {
        // One of an earlier attempt does not fit, which is no harm.
        await pc.addIceCandidate(signal.candidate);
      } else if ('again' in signal) {
        this.restart();
      } else if ('answer' in signal) {
        if (!this.offers || signal.answer !== this.latest || pc.signalingState !== 'have-local-offer') return;
        await pc.setRemoteDescription({ type: 'answer', sdp: signal.sdp });
        this.answered = true;
      } else if (!this.offers) {
        await this.answer(pc, signal);
      }
    });
  }

  /** Looks for another way to the partner. Does nothing while an attempt is under way. */
  restart(): void {
    const now = performance.now();
    if (!this.answered || now - this.restartedAt < T.RESTART_EVERY_MS) return;
    this.restartedAt = now;
    if (this.offers) this.queue((pc) => this.offer(pc));
    else this.signal({ again: true });
  }

  private async connect(): Promise<void> {
    await warmUpRtc();
    if (this.closed) return;
    const config = await this.servers();
    if (this.closed) return;
    const pc = new RTCPeerConnection(config);
    this.pc = pc;
    pc.addEventListener('icecandidate', ({ candidate }) => {
      if (candidate && !this.closed) this.signal({ candidate: candidate.toJSON() });
    });
    // Both ends make the two channels, so nobody has to wait for the other's. Any more are none of ours.
    pc.addEventListener('datachannel', (e) => e.channel.close());
    this.fast = this.open(pc, 0, { ordered: false, maxRetransmits: 0 });
    this.sure = this.open(pc, 1, { ordered: true });
    if (this.offers) await this.offer(pc);
  }

  private open(pc: RTCPeerConnection, id: number, how: RTCDataChannelInit): RTCDataChannel {
    const channel = pc.createDataChannel('', { ...how, negotiated: true, id });
    channel.binaryType = 'arraybuffer';
    channel.addEventListener('open', () => {
      if (this.fast?.readyState !== 'open' || this.sure?.readyState !== 'open') return;
      this.silentMs = -this.sinceCheck();
      this.become('open');
    });
    channel.addEventListener('close', () => {
      if (this.closed || this.dead) return;
      this.dead = true;
      if (this.phase === 'open') this.phase = 'lost';
      this.changed();
    });
    channel.addEventListener('message', (e: MessageEvent<unknown>) => this.hear(e.data));
    return channel;
  }

  private hear(data: unknown): void {
    if (this.closed) return;
    // The next check adds the time since the last one, part of which was before this came.
    this.silentMs = -this.sinceCheck();
    if (this.phase === 'lost' && !this.dead) this.become('open');
    if (!(data instanceof ArrayBuffer)) return;
    const whole = this.joiner.take(data);
    const m = whole && decode(whole);
    if (m) this.receive(m);
  }

  private async offer(pc: RTCPeerConnection): Promise<void> {
    if (this.latest > 0) pc.setConfiguration(await this.servers());
    if (this.closed) return;
    await pc.setLocalDescription(await pc.createOffer({ iceRestart: this.latest > 0 }));
    this.latest++;
    this.sendDescription(pc);
  }

  private async answer(pc: RTCPeerConnection, { offer, sdp }: { offer: number; sdp: string }): Promise<void> {
    if (offer > this.latest) {
      if (this.latest > 0) pc.setConfiguration(await this.servers());
      if (this.closed) return;
      await pc.setRemoteDescription({ type: 'offer', sdp });
      await pc.setLocalDescription();
      this.latest = offer;
      this.answered = true;
    }
    // One that is not newer has been answered, but the answer may have got lost.
    this.sendDescription(pc);
  }

  private sendDescription(pc: RTCPeerConnection): void {
    if (this.closed || !pc.localDescription) return;
    const { sdp } = pc.localDescription;
    this.offeredAt = performance.now();
    this.signal(this.offers ? { offer: this.latest, sdp } : { answer: this.latest, sdp });
  }

  /** Does something with the connection once all before it is done. What fails was a late or damaged signal. */
  private queue(job: (pc: RTCPeerConnection) => Promise<void>): void {
    this.work = this.work.then(async () => {
      if (this.pc && !this.closed) await job(this.pc);
    }).catch(() => {});
  }

  private check(): void {
    const now = performance.now();
    this.silentMs += this.sinceCheck();
    this.checkedAt = now;
    const { pc } = this;
    if (!pc || this.dead) return;
    // Half a check early rather than half a check late.
    if (this.fast?.readyState === 'open' && now - this.sentAt >= T.LINK_BEAT_MS - CHECK_MS / 2) this.sendBytes(this.fast, BEAT);
    if (this.offers && pc.signalingState === 'have-local-offer' && now - this.offeredAt >= T.RESEND_AFTER_MS) this.sendDescription(pc);
    if (this.phase === 'connecting') {
      if (pc.connectionState === 'failed') this.restart();
      return;
    }
    if (this.silentMs >= (this.isDoubted ? T.GONE_AFTER_MS : T.LOST_AFTER_MS)) this.become('lost');
    if (this.silentMs >= T.RESTART_AFTER_MS) this.restart();
  }

  /** A longer time than a hidden tab leaves between two checks means that this page stood still. */
  private sinceCheck(): number {
    return Math.min(performance.now() - this.checkedAt, T.LINK_BEAT_MS);
  }

  private become(phase: 'open' | 'lost'): void {
    if (this.phase === phase || this.closed) return;
    this.phase = phase;
    this.changed();
  }

  private sendBytes(channel: RTCDataChannel, bytes: Uint8Array<ArrayBuffer>): void {
    this.sentAt = performance.now();
    channel.send(bytes);
  }
}

function isSignal(signal: unknown): signal is Signal {
  if (typeof signal !== 'object' || signal === null) return false;
  const { offer, answer, sdp, candidate, again } = signal as Record<string, unknown>;
  if (offer !== undefined || answer !== undefined) return Number.isSafeInteger(offer ?? answer) && typeof sdp === 'string';
  return (typeof candidate === 'object' && candidate !== null) || again === true;
}
