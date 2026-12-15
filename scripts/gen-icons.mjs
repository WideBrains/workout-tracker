// Generates the PWA / Apple touch icons as PNGs with no dependencies (zlib only).
// Run: npm run icons
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const BG = [0x14, 0x14, 0x13];
const FG = [0x6c, 0xbf, 0xa6];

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
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};

/** Shapes in a 512x512 design space: [x0, y0, x1, y1, radius]. A dumbbell. */
function shapes(scale) {
  const s = scale; // content scale around centre (maskable icons need a safe zone)
  const c = 256;
  const R = (x0, y0, x1, y1, r) => [c + (x0 - c) * s, c + (y0 - c) * s, c + (x1 - c) * s, c + (y1 - c) * s, r * s];
  return [
    R(150, 240, 362, 272, 6), // bar
    R(112, 160, 158, 352, 14), // inner plates
    R(354, 160, 400, 352, 14),
    R(76, 196, 116, 316, 12), // outer plates
    R(396, 196, 436, 316, 12),
  ];
}

function inRoundRect(x, y, [x0, y0, x1, y1, r]) {
  if (x < x0 || x > x1 || y < y0 || y > y1) return false;
  const cx = Math.max(x0 + r, Math.min(x, x1 - r));
  const cy = Math.max(y0 + r, Math.min(y, y1 - r));
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}

function png(size, { scale = 1, cornerRadius = 0 } = {}) {
  const ss = 4; // supersampling for anti-aliasing
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const sh = shapes(scale);
  const bgShape = [0, 0, 512, 512, cornerRadius];
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      let fg = 0, bg = 0;
      for (let sy = 0; sy < ss; sy++)
        for (let sx = 0; sx < ss; sx++) {
          const px = ((x + (sx + 0.5) / ss) / size) * 512;
          const py = ((y + (sy + 0.5) / ss) / size) * 512;
          if (!inRoundRect(px, py, bgShape)) continue;
          if (sh.some((r) => inRoundRect(px, py, r))) fg++;
          else bg++;
        }
      const n = ss * ss;
      const a = (fg + bg) / n;
      const mix = fg + bg ? fg / (fg + bg) : 0;
      const o = y * (size * 4 + 1) + 1 + x * 4;
      for (let i = 0; i < 3; i++) raw[o + i] = Math.round(BG[i] * (1 - mix) + FG[i] * mix);
      raw[o + 3] = Math.round(a * 255);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

mkdirSync('public/icons', { recursive: true });
// iOS applies its own rounded mask, so the touch icon is a full square.
writeFileSync('public/icons/apple-touch-icon.png', png(180));
writeFileSync('public/icons/icon-192.png', png(192, { cornerRadius: 96 }));
writeFileSync('public/icons/icon-512.png', png(512, { cornerRadius: 96 }));
writeFileSync('public/icons/icon-maskable-512.png', png(512, { scale: 0.72 }));

const svgShapes = shapes(1)
  .map(([x0, y0, x1, y1, r]) => `<rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" rx="${r}"/>`)
  .join('');
writeFileSync(
  'public/favicon.svg',
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="96" fill="#141413"/><g fill="#6cbfa6">${svgShapes}</g></svg>\n`,
);
console.log('icons written to public/');
