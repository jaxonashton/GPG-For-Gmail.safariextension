// Draws simple padlock PNG icons into extension/icons/ (no image tools needed).
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};

function icon(size) {
  const px = (x, y) => {
    const u = (x + 0.5) / size, v = (y + 0.5) / size;
    // rounded blue square
    const r = 0.2, cx = Math.min(Math.max(u, r), 1 - r), cy = Math.min(Math.max(v, r), 1 - r);
    if ((u - cx) ** 2 + (v - cy) ** 2 > r * r) return [0, 0, 0, 0];
    const white = [255, 255, 255, 255], blue = [26, 115, 232, 255];
    // lock body
    if (u > 0.28 && u < 0.72 && v > 0.47 && v < 0.8) {
      const keyhole = (u - 0.5) ** 2 + (v - 0.6) ** 2 < 0.045 ** 2 || (Math.abs(u - 0.5) < 0.02 && v > 0.6 && v < 0.7);
      return keyhole ? blue : white;
    }
    // shackle
    const d = Math.hypot(u - 0.5, v - 0.47);
    if (v < 0.47 && d > 0.12 && d < 0.18) return white;
    if (v >= 0.47 && v < 0.5 && (Math.abs(u - 0.35) < 0.03 || Math.abs(u - 0.65) < 0.03)) return white;
    return blue;
  };
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) raw.set(px(x, y), y * (size * 4 + 1) + 1 + x * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]);
}

mkdirSync('extension/icons', { recursive: true });
for (const size of [48, 96, 128, 256, 512]) writeFileSync(`extension/icons/icon-${size}.png`, icon(size));
console.log('icons written');
