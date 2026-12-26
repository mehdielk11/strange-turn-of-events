import { createHash, createHmac } from 'node:crypto';
import { createSocket, type Socket } from 'node:dgram';

/** An address of this computer that no browser has as its own, so that it can be told from theirs. */
const HERE = '127.0.0.2';
const USER = 'u';
const PASSWORD = 'p';
const REALM = 'r';

// Numbers from RFC 8489 (STUN) and RFC 8656 (TURN).
const MAGIC = 0x2112a442;
const Method = { Binding: 0x001, Allocate: 0x003, Send: 0x016, Data: 0x017, BindChannel: 0x009 };
const SUCCESS = 0x100;
const FAILURE = 0x110;
const Attribute = {
  Integrity: 0x0008,
  ErrorCode: 0x0009,
  Channel: 0x000c,
  Lifetime: 0x000d,
  Peer: 0x0012,
  Data: 0x0013,
  Realm: 0x0014,
  Nonce: 0x0015,
  Relayed: 0x0016,
  Mapped: 0x0020,
};

type Address = { address: string; port: number };
/** One browser's place at the relay: the socket that stands for it, and the short numbers it gave to its partners. */
type Place = { socket: Socket; channels: Map<number, Address> };

/** A relay with no more in it than Chrome needs, for one check on this computer. Not fit for anything else. */
export class Turn {
  /** Packets that went through, either way. */
  relayed = 0;
  readonly address = HERE;
  private readonly places = new Map<string, Place>();

  private constructor(private readonly socket: Socket) {
    socket.on('message', (packet, from) => void this.hear(packet, from));
  }

  static async start(): Promise<Turn> {
    return new Turn(await open());
  }

  /** As the room server names a relay. */
  get iceServers(): RTCIceServer[] {
    return [{ urls: [`turn:${HERE}:${this.socket.address().port}?transport=udp`], username: USER, credential: PASSWORD }];
  }

  close(): void {
    this.socket.close();
    for (const { socket } of this.places.values()) socket.close();
  }

  private async hear(packet: Buffer, from: Address): Promise<void> {
    const who = `${from.address}:${from.port}`;
    const place = this.places.get(who);
    const first = packet.readUInt16BE(0);
    // Data for a partner that has a number: these begin at 0x4000, where no request does.
    if (first >= 0x4000) return this.passOn(place, place?.channels.get(first), packet.subarray(4, 4 + packet.readUInt16BE(2)));

    const id = packet.subarray(8, 20);
    const given = attributesOf(packet);
    const answer = (kind: number, ...attributes: Buffer[]) => this.socket.send(message(first | kind, id, attributes, true), from.port, from.address);
    const mapped = attribute(Attribute.Mapped, crossed(from));
    if (first === Method.Binding) return answer(SUCCESS, mapped);
    if (first === Method.Send) return this.passOn(place, addressIn(given.get(Attribute.Peer)), given.get(Attribute.Data));
    if (!given.has(Attribute.Integrity)) {
      const unauthorized = attribute(Attribute.ErrorCode, Buffer.from([0, 0, 4, 1]));
      return answer(FAILURE, unauthorized, attribute(Attribute.Realm, Buffer.from(REALM)), attribute(Attribute.Nonce, Buffer.from('n')));
    }
    if (first === Method.Allocate) {
      const { socket } = place ?? (await this.makePlace(who, from));
      return answer(SUCCESS, attribute(Attribute.Relayed, crossed(socket.address())), mapped, lifetime);
    }
    const partner = addressIn(given.get(Attribute.Peer));
    if (first === Method.BindChannel && partner) place?.channels.set(given.get(Attribute.Channel)!.readUInt16BE(0), partner);
    answer(SUCCESS, lifetime);
  }

  private async makePlace(who: string, owner: Address): Promise<Place> {
    const place: Place = { socket: await open(), channels: new Map() };
    this.places.set(who, place);
    place.socket.on('message', (data, from) => {
      this.relayed++;
      const channel = [...place.channels].find(([, to]) => to.port === from.port && to.address === from.address)?.[0];
      const packet =
        channel === undefined
          ? message(Method.Data, Buffer.alloc(12), [attribute(Attribute.Peer, crossed(from)), attribute(Attribute.Data, data)], false)
          : Buffer.concat([twoNumbers(channel, data.length), data]);
      this.socket.send(packet, owner.port, owner.address);
    });
    return place;
  }

  private passOn(place: Place | undefined, to: Address | null | undefined, data: Buffer | undefined): void {
    if (!place || !to || !data) return;
    this.relayed++;
    place.socket.send(data, to.port, to.address);
  }
}

async function open(): Promise<Socket> {
  const socket = createSocket('udp4');
  // A port that a browser has closed answers with an error.
  socket.on('error', () => {});
  await new Promise<void>((resolve) => socket.bind(0, HERE, resolve));
  return socket;
}

function twoNumbers(a: number, b: number): Buffer {
  const bytes = Buffer.alloc(4);
  bytes.writeUInt16BE(a, 0);
  bytes.writeUInt16BE(b, 2);
  return bytes;
}

/** Filled up to a multiple of four bytes. */
const attribute = (type: number, value: Buffer): Buffer =>
  Buffer.concat([twoNumbers(type, value.length), value, Buffer.alloc((4 - (value.length % 4)) % 4)]);

const lifetime = attribute(Attribute.Lifetime, Buffer.from([0, 0, 2, 88]));

function attributesOf(packet: Buffer): Map<number, Buffer> {
  const found = new Map<number, Buffer>();
  for (let i = 20; i + 4 <= packet.length; ) {
    const length = packet.readUInt16BE(i + 2);
    found.set(packet.readUInt16BE(i), packet.subarray(i + 4, i + 4 + length));
    i += 4 + Math.ceil(length / 4) * 4;
  }
  return found;
}

const magic = Buffer.from([0x21, 0x12, 0xa4, 0x42]);
/** Addresses are sent changed, as some routers rewrite any that they recognise. */
function crossed({ address, port }: Address): Buffer {
  const bytes = Buffer.from(address.split('.').map((part, i) => Number(part) ^ magic[i]));
  return Buffer.concat([twoNumbers(1, port ^ (MAGIC >>> 16)), bytes]);
}

function addressIn(value: Buffer | undefined): Address | null {
  if (!value) return null;
  return { port: value.readUInt16BE(2) ^ (MAGIC >>> 16), address: [...value.subarray(4, 8)].map((byte, i) => byte ^ magic[i]).join('.') };
}

function message(type: number, id: Buffer, attributes: Buffer[], signed: boolean): Buffer {
  const body = Buffer.concat(attributes);
  const SIGNATURE = 24;
  const head = Buffer.concat([twoNumbers(type, body.length + (signed ? SIGNATURE : 0)), magic, id]);
  if (!signed) return Buffer.concat([head, body]);
  const key = createHash('md5').update(`${USER}:${REALM}:${PASSWORD}`).digest();
  const signature = createHmac('sha1', key).update(Buffer.concat([head, body])).digest();
  return Buffer.concat([head, body, attribute(Attribute.Integrity, signature)]);
}
