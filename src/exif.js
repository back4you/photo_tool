function parseRational(view, offset, little) {
  const num = view.getUint32(offset, little);
  const den = view.getUint32(offset + 4, little);
  return den === 0 ? null : num / den;
}

function readAscii(view, offset, len) {
  let s = '';
  for (let i = 0; i < len; i++) {
    const c = view.getUint8(offset + i);
    if (c === 0) break;
    s += String.fromCharCode(c);
  }
  return s;
}

const TYPE_SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8 };

function parseGpsIfd(view, ifdOffset, little, tiffStart) {
  const count = view.getUint16(ifdOffset, little);
  const gps = {};
  for (let i = 0; i < count; i++) {
    const e = ifdOffset + 2 + i * 12;
    const tag = view.getUint16(e, little);
    const type = view.getUint16(e + 2, little);
    const num = view.getUint32(e + 4, little);
    const valOffset = num * (TYPE_SIZE[type] || 1) <= 4 ? e + 8 : tiffStart + view.getUint32(e + 8, little);
    if (tag === 1) gps.latRef = readAscii(view, valOffset, num);
    if (tag === 2 && type === 5) gps.lat = [parseRational(view, valOffset, little), parseRational(view, valOffset + 8, little), parseRational(view, valOffset + 16, little)];
    if (tag === 3) gps.lonRef = readAscii(view, valOffset, num);
    if (tag === 4 && type === 5) gps.lon = [parseRational(view, valOffset, little), parseRational(view, valOffset + 8, little), parseRational(view, valOffset + 16, little)];
  }
  if (!gps.lat || !gps.lon) return null;
  const toDec = (v, ref) => {
    const d = (v[0] || 0) + (v[1] || 0) / 60 + (v[2] || 0) / 3600;
    return ref === 'S' || ref === 'W' ? -d : d;
  };
  const lat = toDec(gps.lat, gps.latRef);
  const lon = toDec(gps.lon, gps.lonRef);
  if (!isFinite(lat) || !isFinite(lon) || (lat === 0 && lon === 0)) return null;
  return { lat, lon };
}

function parseDateTime(str) {
  const m = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/.exec(str || '');
  if (!m) return null;
  const d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
  return isNaN(d.getTime()) ? null : d.getTime();
}

export function parseExif(buffer) {
  try {
    const view = new DataView(buffer);
    if (view.byteLength < 4 || view.getUint16(0) !== 0xffd8) return null;
    let offset = 2;
    let tiffStart = -1;
    let exifIfdOffset = -1;
    let gpsIfdOffset = -1;
    let dateTimeOriginal = null;
    while (offset + 4 <= view.byteLength) {
      if (view.getUint8(offset) !== 0xff) break;
      const marker = view.getUint8(offset + 1);
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { offset += 2; continue; }
      if (marker === 0xda || marker === 0xd9) break;
      const len = view.getUint16(offset + 2);
      if (marker === 0xe1 && readAscii(view, offset + 4, 4) === 'Exif') {
        tiffStart = offset + 10;
        const little = view.getUint16(tiffStart) === 0x4949;
        const ifd0 = tiffStart + view.getUint32(tiffStart + 4, little);
        const count = view.getUint16(ifd0, little);
        for (let i = 0; i < count; i++) {
          const e = ifd0 + 2 + i * 12;
          const tag = view.getUint16(e, little);
          if (tag === 0x8769) exifIfdOffset = tiffStart + view.getUint32(e + 8, little);
          if (tag === 0x8825) gpsIfdOffset = tiffStart + view.getUint32(e + 8, little);
        }
        if (exifIfdOffset >= 0) {
          const ec = view.getUint16(exifIfdOffset, little);
          for (let i = 0; i < ec; i++) {
            const e = exifIfdOffset + 2 + i * 12;
            const tag = view.getUint16(e, little);
            const type = view.getUint16(e + 2, little);
            const num = view.getUint32(e + 4, little);
            if (tag === 0x9003 && type === 2) {
              const vo = num <= 4 ? e + 8 : tiffStart + view.getUint32(e + 8, little);
              dateTimeOriginal = parseDateTime(readAscii(view, vo, num));
            }
          }
        }
        break;
      }
      offset += 2 + len;
    }
    if (tiffStart < 0) return null;
    const little = view.getUint16(tiffStart) === 0x4949;
    const gps = gpsIfdOffset >= 0 ? parseGpsIfd(view, gpsIfdOffset, little, tiffStart) : null;
    return { gps, dateTaken: dateTimeOriginal };
  } catch (e) {
    return null;
  }
}

export async function exifFromBlob(blob, maxBytes = 512 * 1024) {
  try {
    const head = blob.slice(0, Math.min(maxBytes, blob.size));
    return parseExif(await head.arrayBuffer());
  } catch (e) {
    return null;
  }
}
