const ROOMS_PER_MINUTE = 10;
const MINUTE = 60_000;

/**
 * Counts the rooms each visitor makes. One object for the whole site, in memory only: nothing is stored, and each
 * address is forgotten a minute after it was first counted. That is why this is an object of its own: only here does
 * the runtime keep a timer going when there are no more requests.
 */
export class Visitors implements DurableObject {
  private readonly rooms = new Map<string, number>();

  /** Asked with a visitor's network as the body. The answer is 204, or 429 if it has made too many rooms. */
  async fetch(request: Request): Promise<Response> {
    const network = await request.text();
    const made = this.rooms.get(network);
    if (made === undefined) setTimeout(() => this.rooms.delete(network), MINUTE);
    if (made !== undefined && made >= ROOMS_PER_MINUTE) return new Response(null, { status: 429 });
    this.rooms.set(network, (made ?? 0) + 1);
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
