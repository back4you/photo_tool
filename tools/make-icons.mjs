import zlib from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'icons');
mkdirSync(root, { recursive: true });

const crcTable = new Int32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  crcTable[n] = c;
}
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const out = Buffer.alloc(8 + data.length + 4);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}
function encodePNG(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

function lerp(a, b, t) { return Math.round(a + (b - a) * t); }
function hex(c) { return [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)]; }

class Canvas {
  constructor(size) { this.s = size; this.px = Buffer.alloc(size * size * 4); }
  set(x, y, [r, g, b], a = 255) {
    if (x < 0 || y < 0 || x >= this.s || y >= this.s) return;
    const i = (y * this.s + x) * 4;
    this.px[i] = r; this.px[i + 1] = g; this.px[i + 2] = b; this.px[i + 3] = a;
  }
  fillRect(x0, y0, w, h, c) { for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) this.set(x, y, c); }
  fillCircle(cx, cy, r, c) {
    for (let y = Math.floor(cy - r); y <= cy + r; y++)
      for (let x = Math.floor(cx - r); x <= cx + r; x++)
        if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) this.set(x, y, c);
  }
  fillRoundedRect(x0, y0, w, h, r, c) {
    for (let y = y0; y < y0 + h; y++)
      for (let x = x0; x < x0 + w; x++) {
        const dx = Math.max(x0 + r - x, 0, x - (x0 + w - r - 1));
        const dy = Math.max(y0 + r - y, 0, y - (y0 + h - r - 1));
        if (dx * dx + dy * dy <= r * r) this.set(x, y, c);
      }
  }
  gradientBackground(c1, c2) {
    const a = hex(c1), b = hex(c2);
    for (let y = 0; y < this.s; y++)
      for (let x = 0; x < this.s; x++) {
        const t = (x + y) / (2 * this.s);
        this.set(x, y, [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]);
      }
  }
  roundedMask(radius) {
    for (let y = 0; y < this.s; y++)
      for (let x = 0; x < this.s; x++) {
        const dx = Math.max(radius - x, 0, x - (this.s - radius - 1));
        const dy = Math.max(radius - y, 0, y - (this.s - radius - 1));
        if (dx * dx + dy * dy > radius * radius) {
          const i = (y * this.s + x) * 4;
          this.px[i + 3] = 0;
        }
      }
  }
  toPNG() { return encodePNG(this.s, this.s, this.px); }
}

function drawCamera(cv, pad) {
  const s = cv.s;
  const dark = hex('#0f172a');
  const white = hex('#e2e8f0');
  const indigo = hex('#6366f1');
  const cyan = hex('#22d3ee');
  const light = hex('#c7d2fe');
  const bodyW = Math.round(s * 0.62), bodyH = Math.round(s * 0.42);
  const bodyX = Math.round((s - bodyW) / 2), bodyY = Math.round(s * 0.34 + pad * 0);
  const topW = Math.round(s * 0.3), topH = Math.round(s * 0.11);
  const topX = Math.round((s - topW) / 2), topY = bodyY - topH + Math.round(s * 0.02);
  cv.fillRoundedRect(topX, topY, topW, topH + Math.round(s * 0.03), Math.round(s * 0.04), dark);
  cv.fillRoundedRect(bodyX, bodyY, bodyW, bodyH, Math.round(s * 0.07), dark);
  const lensR = Math.round(s * 0.14);
  const cx = s / 2, cy = bodyY + bodyH / 2;
  cv.fillCircle(cx, cy, lensR, white);
  cv.fillCircle(cx, cy, Math.round(lensR * 0.64), indigo);
  cv.fillCircle(cx - lensR * 0.28, cy - lensR * 0.28, Math.round(lensR * 0.2), light);
  cv.fillCircle(bodyX + bodyW - Math.round(s * 0.075), bodyY + Math.round(s * 0.045), Math.round(s * 0.024), cyan);
}

function makeIcon(size, { maskable = false } = {}) {
  const cv = new Canvas(size);
  cv.gradientBackground('#6366f1', '#0ea5e9');
  if (!maskable) cv.roundedMask(Math.round(size * 0.215));
  drawCamera(cv, maskable ? size * 0.12 : 0);
  return cv.toPNG();
}

writeFileSync(join(root, 'icon-192.png'), makeIcon(192));
writeFileSync(join(root, 'icon-512.png'), makeIcon(512));
writeFileSync(join(root, 'icon-maskable-512.png'), makeIcon(512, { maskable: true }));
console.log('Icons generiert:', root);
