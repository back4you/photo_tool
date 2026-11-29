import { get, put, getAll, getAllByIndex, updateRecord } from './db.js';
import { todayKey, dayBounds, deviceId } from './util.js';
import { totalPhotoCount } from './sources.js';

export const DEFAULT_SETTINGS = {
  quotaMode: 'percent',
  quotaPercent: 2,
  notify: true,
  motivate: true,
  reminderTime: '09:00',
  deviceName: '',
  defaultAlbumId: '',
  askAlbumOnKeep: false
};

export async function allSettings() {
  const rows = await getAll('settings');
  const map = { ...DEFAULT_SETTINGS };
  for (const r of rows) map[r.key] = r.value;
  if (!map.deviceName) map.deviceName = defaultDeviceLabel();
  return map;
}

export async function getSetting(key) {
  const row = await get('settings', key);
  return row ? row.value : DEFAULT_SETTINGS[key];
}

export async function setSetting(key, value) {
  await put('settings', { key, value });
}

export function defaultDeviceLabel() {
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad/.test(ua)) return 'iPhone';
  if (/Android/.test(ua)) return 'Android';
  if (/Mac/.test(ua)) return 'Mac';
  if (/Windows/.test(ua)) return 'Windows-Laptop';
  return 'Laptop';
}

export function computeQuota(mode, percent, totalCount, newTodayCount) {
  if (mode === 'new') return Math.max(0, newTodayCount);
  const p = Math.min(100, Math.max(0, Number(percent) || 0));
  if (totalCount <= 0) return 0;
  return Math.max(1, Math.ceil((p / 100) * totalCount));
}

async function countAddedOn(key) {
  const [from, to] = dayBounds(key);
  const photos = await getAll('photos');
  return photos.filter((p) => p.addedAt >= from && p.addedAt <= to).length;
}

export async function ensureDay(key = todayKey()) {
  const settings = await allSettings();
  const total = await totalPhotoCount();
  const newToday = await countAddedOn(key);
  const quota = computeQuota(settings.quotaMode, settings.quotaPercent, total, newToday);
  let day = await get('days', key);
  if (!day) {
    day = { date: key, quota, totalAtStart: total, mode: settings.quotaMode, countsByDevice: {}, done: quota === 0, completedAt: quota === 0 ? Date.now() : null, createdAt: Date.now() };
    await put('days', day);
    return day;
  }
  day.mode = settings.quotaMode;
  day.quota = quota;
  day.totalAtStart = total;
  const decided = Object.values(day.countsByDevice || {}).reduce((a, b) => a + b, 0);
  day.done = quota === 0 || decided >= quota;
  if (day.done && !day.completedAt) day.completedAt = Date.now();
  if (!day.done) day.completedAt = null;
  await put('days', day);
  return day;
}

export function dayTotals(day) {
  const counts = day.countsByDevice || {};
  const decided = Object.values(counts).reduce((a, b) => a + b, 0);
  return { decided, quota: day.quota || 0, done: !!day.done || decided >= (day.quota || 0), perDevice: counts };
}

export async function dayProgress(key = todayKey()) {
  const day = await ensureDay(key);
  return { day, ...dayTotals(day) };
}

export async function registerDecision(photoId, status, albumId = null) {
  const key = todayKey();
  const day = await ensureDay(key);
  const dev = deviceId();
  const photo = await updateRecord('photos', photoId, (p) => {
    p.status = status;
    p.albumId = status === 'kept' ? albumId : null;
    p.decidedAt = Date.now();
    p.decidedBy = dev;
    return p;
  });
  if (!photo) return { photo: null, day, completedNow: false };
  day.countsByDevice = day.countsByDevice || {};
  day.countsByDevice[dev] = (day.countsByDevice[dev] || 0) + 1;
  const totals = dayTotals(day);
  const completedNow = !day.done && totals.decided >= day.quota && day.quota > 0;
  if (totals.decided >= day.quota) {
    day.done = true;
    if (!day.completedAt) day.completedAt = Date.now();
  }
  await put('days', day);
  return { photo, day, totals: dayTotals(day), completedNow };
}

export async function buildQueue(key = todayKey(), limit = 60) {
  const { quota, decided } = await dayProgress(key);
  const remaining = quota - decided;
  if (remaining <= 0) return [];
  const pending = await getAllByIndex('photos', 'status', 'pending');
  pending.sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
  return pending.slice(0, Math.min(remaining, limit));
}

export async function buildExtraBatch(batchSize = 10) {
  const pending = await getAllByIndex('photos', 'status', 'pending');
  pending.sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
  return pending.slice(0, Math.max(1, batchSize));
}

export async function undoLastDecision(key = todayKey()) {
  const day = await get('days', key);
  if (!day) return null;
  const dev = deviceId();
  const all = await getAll('photos');
  const mine = all.filter((p) => p.decidedBy === dev && p.decidedAt && p.decidedAt >= dayBounds(key)[0]).sort((a, b) => b.decidedAt - a.decidedAt);
  const last = mine[0];
  if (!last) return null;
  last.status = 'pending';
  last.albumId = null;
  last.decidedAt = null;
  last.decidedBy = null;
  await put('photos', last);
  if (day.countsByDevice && day.countsByDevice[dev] > 0) day.countsByDevice[dev] -= 1;
  day.done = false;
  day.completedAt = null;
  await put('days', day);
  return last;
}
