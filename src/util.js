export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(9)) {
    if (c == null || c === false) continue;
    el.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
  return el;
}

export function pad2(n) { return String(n).padStart(2, '0'); }

export function dateKey(d = new Date()) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export const todayKey = () => dateKey(new Date());

export function dayBounds(key) {
  const [y, m, d] = key.split('-').map(Number);
  return [new Date(y, m - 1, d, 0, 0, 0, 0).getTime(), new Date(y, m - 1, d, 23, 59, 59, 999).getTime()];
}

export function fmtDate(ts) {
  if (!ts) return '—';
  const d = new Date(ts);
  return `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)}.${d.getFullYear()} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export function fmtDay(key) {
  const [y, m, d] = key.split('-').map(Number);
  return `${pad2(d)}.${pad2(m)}.${y}`;
}

export function fmtSize(bytes) {
  if (!bytes && bytes !== 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

export async function checkCapabilities() {
  const caps = { indexedDB: true, serviceWorker: 'serviceWorker' in navigator, notifications: 'Notification' in window, cryptoSubtle: !!(crypto && crypto.subtle) };
  try {
    const req = indexedDB.open('__cap-test__');
    await new Promise((resolve, reject) => {
      req.onsuccess = () => { req.result.close(); indexedDB.deleteDatabase('__cap-test__'); resolve(); };
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error('blocked'));
      setTimeout(() => reject(new Error('timeout')), 4000);
    });
  } catch (e) {
    caps.indexedDB = false;
  }
  return caps;
}

export async function hashId(str) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 24);
}

export function deviceId() {
  let id = localStorage.getItem('ft-device-id');
  if (!id) {
    id = (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`).slice(0, 36);
    localStorage.setItem('ft-device-id', id);
  }
  return id;
}

export function debounce(fn, ms) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

export function clamp(v, min, max) { return Math.min(max, Math.max(min, v)); }

export const IMAGE_EXT = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'heic', 'heif', 'avif', 'bmp', 'tif', 'tiff'];

export function isImageName(name) {
  const ext = (name.split('.').pop() || '').toLowerCase();
  return IMAGE_EXT.includes(ext);
}

export function relPath(dirHandle, fileHandle) {
  return [];
}

export async function navigatePath(rootHandle, segments) {
  let dir = rootHandle;
  for (const seg of segments.slice(0, -1)) {
    dir = await dir.getDirectoryHandle(seg);
  }
  return dir.getFileHandle(segments[segments.length - 1]);
}

export async function walkFiles(dirHandle, base = [], out = []) {
  for await (const entry of dirHandle.values()) {
    if (entry.kind === 'directory') {
      await walkFiles(entry, [...base, entry.name], out);
    } else if (isImageName(entry.name)) {
      out.push({ handle: entry, segments: [...base, entry.name] });
    }
  }
  return out;
}
