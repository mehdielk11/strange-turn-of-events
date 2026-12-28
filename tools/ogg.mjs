/** Puts packets of Opus into an Ogg file, as RFC 3533 and RFC 7845 say. */
const TABLE = Array.from({ length: 256 }, (_, n) => {
  let r = n << 24;
  for (let i = 0; i < 8; i++) r = r & 0x80000000 ? (r << 1) ^ 0x04c11db7 : r << 1;
  return r >>> 0;
});
const checksum = (bytes) => bytes.reduce((crc, b) => ((crc << 8) ^ TABLE[((crc >>> 24) ^ b) & 255]) >>> 0, 0);

/** `packets`: each with how many samples it holds, at 48 kHz. `samples`: how many there are in all. */
export function ogg(head, packets, samples) {
  const pages = [];
  const page = (list, granule, flags) => {
    const sizes = list.flatMap((p) => [...Array(Math.floor(p.length / 255)).fill(255), p.length % 255]);
    const top = Buffer.alloc(27 + sizes.length);
    top.write('OggS', 0);
    top[5] = flags;
    top.writeBigInt64LE(BigInt(granule), 6);
    top.writeUInt32LE(1, 14);
    top.writeUInt32LE(pages.length, 18);
    top[26] = sizes.length;
    top.set(sizes, 27);
    const whole = Buffer.concat([top, ...list]);
    whole.writeUInt32LE(checksum(whole), 22);
    pages.push(whole);
  };
  page([head], 0, 2);
  const vendor = Buffer.from('Strange Turn Of Events');
  const tags = Buffer.alloc(16 + vendor.length);
  tags.write('OpusTags', 0);
  tags.writeUInt32LE(vendor.length, 8);
  vendor.copy(tags, 12);
  page([tags], 0, 0);
  const skipped = head.readUInt16LE(10);
  let done = 0;
  for (let i = 0; i < packets.length; i += 40) {
    const list = packets.slice(i, i + 40);
    done += list.reduce((n, [, frames]) => n + frames, 0);
    const isLast = i + 40 >= packets.length;
    page(list.map(([data]) => data), isLast ? Math.min(done, samples + skipped) : done, isLast ? 4 : 0);
  }
  return Buffer.concat(pages);
}
