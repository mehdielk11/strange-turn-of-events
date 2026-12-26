/** Of each thing that is counted. */
const PER_MINUTE = 10;
const MINUTE = 60_000;

/** What a visitor may not do too often: make rooms, and ask for the relay. Each is counted by itself. */
export type Counted = 'rooms' | 'relay';

/**
 * Counts what each visitor asks for. One object for the whole site, in memory only: nothing is stored, and each
 * address is forgotten a minute after it was first counted. That is why this is an object of its own: only here does
 * the runtime keep a timer going when there are no more requests.
 */
export class Visitors implements DurableObject {
  private readonly asked = new Map<string, number>();

  /** Asked at /rooms or /relay, with a visitor's network as the body. The answer is 204, or 429 if that was too often. */
  async fetch(request: Request): Promise<Response> {
    const who = `${new URL(request.url).pathname.slice(1)} ${await request.text()}`;
    const times = this.asked.get(who);
    if (times === undefined) setTimeout(() => this.asked.delete(who), MINUTE);
    if (times !== undefined && times >= PER_MINUTE) return new Response(null, { status: 429 });
    this.asked.set(who, (times ?? 0) + 1);
    return new Response(null, { status: 204 });
  }
}

/** What a visitor is counted by: an IPv4 address, or the first half of an IPv6 one, as the rest can be anything. */
export function networkOf(address: string): string {
  if (address.includes('.')) return address.slice(address.lastIndexOf(':') + 1);
  if (!address.includes(':')) return address;
  const [head, tail] = address.split('::').map((part) => (part === '' ? [] : part.split(':')));
  const groups = tail ? [...head, ...Array<string>(8 - head.length - tail.length).fill('0'), ...tail] : head;
  return groups
    .slice(0, 4)
    .map((group) => parseInt(group, 16).toString(16))
    .join(':');
}
