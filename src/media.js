import { exifFromBlob } from './exif.js';

export async function makeThumb(blob, maxDim = 640) {
  try {
    const bmp = await createImageBitmap(blob);
    const scale = Math.min(1, maxDim / Math.max(bmp.width, bmp.height));
    const w = Math.max(1, Math.round(bmp.width * scale));
    const h = Math.max(1, Math.round(bmp.height * scale));
    const canvas = new OffscreenCanvas(w, h);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bmp, 0, 0, w, h);
    bmp.close();
    return await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.82 });
  } catch (e) {
    try {
      const bmp = await createImageBitmap(blob);
      const scale = Math.min(1, maxDim / Math.max(bmp.width, bmp.height));
      const w = Math.max(1, Math.round(bmp.width * scale));
      const h = Math.max(1, Math.round(bmp.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = h;
      canvas.getContext('2d').drawImage(bmp, 0, 0, w, h);
      bmp.close();
      return await new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.82));
    } catch (e2) {
      return blob;
    }
  }
}

export async function analyzeBlob(blob) {
  const exif = await exifFromBlob(blob);
  return {
    gps: exif && exif.gps ? exif.gps : null,
    dateTaken: exif && exif.dateTaken ? exif.dateTaken : null
  };
}

export function objectUrl(blob) {
  return URL.createObjectURL(blob);
}

export function formatGps(gps) {
  if (!gps) return '';
  return `${gps.lat.toFixed(5)}°, ${gps.lon.toFixed(5)}°`;
}
