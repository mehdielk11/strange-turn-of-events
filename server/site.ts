import { CODE_LENGTH, CODE_LETTERS } from './protocol.ts';

// What the site asks of its visitors, on either server.

/** Of each thing that is counted. */
export const PER_MINUTE = 10;
export const MINUTE = 60_000;

/** What a visitor may not do too often: make rooms, and ask for the relay. Each is counted by itself. */
export type Counted = 'rooms' | 'relay';

/** Whether an address, as a browser gives it for where a request comes from, is on this site, which is at `host`. */
export function isOwn(host: string, from: string | null | undefined): boolean {
  return !!from && URL.canParse(from) && new URL(from).host === host;
}

export function newCode(): string {
  // Bytes past the last whole round of the letters would make the first ones more likely.
  const even = 256 - (256 % CODE_LETTERS.length);
  let code = '';
  while (code.length < CODE_LENGTH) {
    for (const byte of crypto.getRandomValues(new Uint8Array(CODE_LENGTH - code.length))) {
      if (byte < even) code += CODE_LETTERS[byte % CODE_LETTERS.length];
    }
  }
  return code;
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
