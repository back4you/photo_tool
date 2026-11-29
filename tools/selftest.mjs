import { parseExif } from '../src/exif.js';
import { computeQuota } from '../src/queue.js';
import { monthGrid } from '../src/streak.js';
import { dateKey, dayBounds } from '../src/util.js';

let failures = 0;
function assert(cond, label) {
  if (cond) console.log('OK   ', label);
  else { failures++; console.error('FAIL ', label); }
}

function buildExifJpeg({ lat = [48, 1, 30, 1, 155, 10], latRef = 'N', lon = [11, 1, 35, 1, 2, 1], lonRef = 'E', dateTime = '2026:05:17 10:30:00' } = {}) {
  const tiff = [];
  const push16 = (v) => tiff.push(v & 0xff, (v >> 8) & 0xff);
  const push32 = (v) => tiff.push(v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, (v >> 24) & 0xff);
  const pushStr = (s) => { for (const c of s) tiff.push(c.charCodeAt(0)); };

  const EXIF_IFD = 38;
  const DT_OFF = 56;
  const GPS_IFD = 76;
  const LAT_OFF = 130;
  const LON_OFF = 154;

  pushStr('II'); push16(42); push32(8);
  push16(2);
  push16(0x8769); push16(4); push32(1); push32(EXIF_IFD);
  push16(0x8825); push16(4); push32(1); push32(GPS_IFD);
  push32(0);
  if (tiff.length !== EXIF_IFD) throw new Error('layout exif ' + tiff.length);
  push16(1);
  push16(0x9003); push16(2); push32(20); push32(DT_OFF);
  push32(0);
  if (tiff.length !== DT_OFF) throw new Error('layout dt ' + tiff.length);
  pushStr(dateTime); tiff.push(0);
  if (tiff.length !== GPS_IFD) throw new Error('layout gps ' + tiff.length);
  const inlineAscii = (s) => { const bytes = [...s].map((c) => c.charCodeAt(0)); while (bytes.length < 4) bytes.push(0); bytes.forEach((b) => tiff.push(b)); };
  push16(4);
  push16(1); push16(2); push32(2); inlineAscii(latRef);
  push16(2); push16(5); push32(3); push32(LAT_OFF);
  push16(3); push16(2); push32(2); inlineAscii(lonRef);
  push16(4); push16(5); push32(3); push32(LON_OFF);
  push32(0);
  if (tiff.length !== LAT_OFF) throw new Error('layout lat ' + tiff.length);
  for (const [n, d] of [[lat[0], lat[1]], [lat[2], lat[3]], [lat[4], lat[5]]]) { push32(n); push32(d); }
  if (tiff.length !== LON_OFF) throw new Error('layout lon ' + tiff.length);
  for (const [n, d] of [[lon[0], lon[1]], [lon[2], lon[3]], [lon[4], lon[5]]]) { push32(n); push32(d); }

  const tiffBuf = new Uint8Array(tiff);
  const payload = new TextEncoder().encode('Exif\0\0');
  const app1 = new Uint8Array(2 + 2 + payload.length + tiffBuf.length);
  app1[0] = 0xff; app1[1] = 0xe1;
  const len = 2 + payload.length + tiffBuf.length;
  app1[2] = (len >> 8) & 0xff; app1[3] = len & 0xff;
  app1.set(payload, 4);
  app1.set(tiffBuf, 4 + payload.length);
  const jpg = new Uint8Array(2 + app1.length + 2);
  jpg[0] = 0xff; jpg[1] = 0xd8;
  jpg.set(app1, 2);
  jpg[jpg.length - 2] = 0xff; jpg[jpg.length - 1] = 0xd9;
  return jpg.buffer;
}

const buf = buildExifJpeg();
const exif = parseExif(buf);
assert(!!exif, 'EXIF wird erkannt');
assert(exif && exif.gps && Math.abs(exif.gps.lat - 48.50430555) < 1e-6, `GPS lat ok (${exif && exif.gps && exif.gps.lat})`);
assert(exif && exif.gps && Math.abs(exif.gps.lon - 11.58388889) < 1e-6, `GPS lon ok (${exif && exif.gps && exif.gps.lon})`);
assert(exif && exif.dateTaken === new Date(2026, 4, 17, 10, 30, 0).getTime(), 'DateTimeOriginal ok');

const south = parseExif(buildExifJpeg({ latRef: 'S', lonRef: 'W' }));
assert(south && south.gps && south.gps.lat < 0 && south.gps.lon < 0, 'Süd/West → negativ');

assert(parseExif(new Uint8Array([1, 2, 3, 4]).buffer) === null, 'kein JPEG → null');

assert(computeQuota('percent', 2, 5000, 7) === 100, 'Quote 2% von 5000 = 100');
assert(computeQuota('percent', 50, 10, 0) === 5, 'Quote 50% von 10 = 5');
assert(computeQuota('percent', 0.1, 10, 0) === 1, 'Quote mindestens 1 bei vorhandenen Fotos');
assert(computeQuota('percent', 2, 0, 0) === 0, 'Quote 0 ohne Fotos');
assert(computeQuota('new', 2, 5000, 7) === 7, 'Modus „neu“ übernimmt Tages-Neuzugänge');
assert(computeQuota('new', 2, 5000, 0) === 0, 'Modus „neu“ mit 0 = 0');

const grid = monthGrid(2026, 0);
assert(grid.length === 34 && grid[3] === '2026-01-01' && grid[33] === '2026-01-31', 'Monatsgrid Januar 2026');

const [from, to] = dayBounds('2026-05-17');
assert(from === new Date(2026, 4, 17, 0, 0, 0).getTime() && to === new Date(2026, 4, 17, 23, 59, 59, 999).getTime(), 'dayBounds ok');
assert(dateKey(new Date(2026, 0, 5)) === '2026-01-05', 'dateKey ok');

console.log(failures ? `\n${failures} Test(s) fehlgeschlagen` : '\nAlle Tests bestanden');
process.exit(failures ? 1 : 0);
