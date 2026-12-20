// Generates cover.png (800x534) for gladys-norway-hazard-warnings: plain Node,
// no dependency. Snowy mountains, a river in flood and a warning triangle
// under a northern sky. No logo: NLOD 2.0 gives no right on NVE's marks.
// Usage: node scripts/cover.mjs cover.png
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const W = 800;
const H = 534;
const px = Buffer.alloc(W * H * 3);
const set = (x, y, [r, g, b], a = 1) => {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 3;
  px[i] = px[i] * (1 - a) + r * a;
  px[i + 1] = px[i + 1] * (1 - a) + g * a;
  px[i + 2] = px[i + 2] * (1 - a) + b * a;
};
const disc = (cx, cy, r, color, alpha = 1) => {
  for (let y = Math.floor(cy - r - 1); y <= cy + r + 1; y += 1) {
    for (let x = Math.floor(cx - r - 1); x <= cx + r + 1; x += 1) {
      const a = Math.max(0, Math.min(1, r - Math.hypot(x - cx, y - cy) + 0.5));
      if (a > 0) set(x, y, color, a * alpha);
    }
  }
};
const box = (x0, y0, x1, y1, r, color, alpha = 1) => {
  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      const cx = Math.min(Math.max(x, x0 + r), x1 - r);
      const cy = Math.min(Math.max(y, y0 + r), y1 - r);
      const a = Math.max(0, Math.min(1, r - Math.hypot(x - cx, y - cy) + 0.5));
      if (a > 0) set(x, y, color, a * alpha);
    }
  }
};

const skyAt = (x, y) => {
  const t = y / H;
  return [20 + 40 * t, 40 + 70 * t, 90 + 90 * t];
};
for (let y = 0; y < H; y += 1) {
  for (let x = 0; x < W; x += 1) set(x, y, skyAt(x, y));
}
const white = [245, 248, 252];
const rock = [70, 84, 104];
const water = [40, 120, 200];
const yellow = [250, 196, 40];
const orange = [240, 130, 40];
const red = [220, 60, 50];
const dark = [30, 30, 36];

// A band of northern lights.
for (let x = 0; x < W; x += 1) {
  const c = 120 + 40 * Math.sin(x / 90);
  for (let y = c - 30; y < c + 30; y += 1)
    set(x, Math.round(y), [90, 230, 160], 0.18 * (1 - Math.abs(y - c) / 30));
}

// Mountains with snow caps.
const mountain = (cx, top, half, base) => {
  for (let y = top; y < base; y += 1) {
    const w = ((y - top) / (base - top)) * half;
    for (let x = Math.round(cx - w); x <= Math.round(cx + w); x += 1) {
      set(x, y, y < top + (base - top) * 0.3 ? white : rock);
    }
  }
};
mountain(220, 150, 230, 420);
mountain(470, 110, 260, 420);
mountain(690, 190, 200, 420);

// The river in flood, waves over the valley.
box(0, 400, W, H, 0, water);
for (let k = 0; k < 6; k += 1) {
  for (let x = 0; x < W; x += 1) {
    const y = 420 + k * 20 + 6 * Math.sin(x / 30 + k);
    disc(x, y, 2, white, 0.5);
  }
}

// The warning triangle: yellow, orange, red levels.
const triangle = (cx, cy, size, color) => {
  for (let y = 0; y < size; y += 1) {
    const w = (y / size) * size * 0.58;
    for (let x = Math.round(cx - w); x <= Math.round(cx + w); x += 1) set(x, cy + y, color);
  }
};
triangle(640, 230, 190, dark);
triangle(640, 246, 166, yellow);
box(630, 300, 650, 375, 6, dark);
disc(640, 395, 11, dark);
box(80, 60, 120, 100, 8, yellow);
box(130, 60, 170, 100, 8, orange);
box(180, 60, 220, 100, 8, red);
// PNG encoding.
const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const c = Buffer.alloc(4);
  c.writeUInt32BE(crc(td));
  return Buffer.concat([len, td, c]);
};
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0);
ihdr.writeUInt32BE(H, 4);
ihdr[8] = 8;
ihdr[9] = 2;
const raw = Buffer.alloc((W * 3 + 1) * H);
for (let y = 0; y < H; y += 1) {
  raw[y * (W * 3 + 1)] = 0;
  px.copy(raw, y * (W * 3 + 1) + 1, y * W * 3, (y + 1) * W * 3);
}
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk('IHDR', ihdr),
  chunk('IDAT', deflateSync(raw, { level: 9 })),
  chunk('IEND', Buffer.alloc(0)),
]);
writeFileSync(process.argv[2] ?? 'cover.png', png);
console.log('cover', png.length, 'bytes');
