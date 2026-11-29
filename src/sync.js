import { get, put, getAll } from './db.js';
import { listSources, clientFor } from './sources.js';
import { allSettings, dayTotals } from './queue.js';
import { deviceId, debounce } from './util.js';

export const STATE_PATH = '/foto-sortierer/state.json';

function emptyState() {
  return { version: 1, devices: {}, days: {} };
}

async function localState() {
  const settings = await allSettings();
  const days = await getAll('days');
  const state = emptyState();
  state.devices[deviceId()] = {
    name: settings.deviceName || 'Dieses Gerät',
    platform: navigator.userAgent || '',
    lastSeen: Date.now()
  };
  for (const d of days) {
    const t = dayTotals(d);
    state.days[d.date] = {
      quota: d.quota,
      totalAtStart: d.totalAtStart || 0,
      mode: d.mode || 'percent',
      countsByDevice: d.countsByDevice || {},
      done: t.done,
      completedAt: d.completedAt || null
    };
  }
  return state;
}

function mergeStates(local, remote) {
  const merged = emptyState();
  merged.devices = { ...(remote.devices || {}), ...(local.devices || {}) };
  const dates = new Set([...Object.keys(local.days || {}), ...Object.keys(remote.days || {})]);
  for (const date of dates) {
    const a = local.days[date];
    const b = remote.days[date];
    if (!a) { merged.days[date] = b; continue; }
    if (!b) { merged.days[date] = a; continue; }
    const mergedCounts = {};
    for (const src of [a.countsByDevice || {}, b.countsByDevice || {}]) {
      for (const [dev, n] of Object.entries(src)) mergedCounts[dev] = Math.max(mergedCounts[dev] || 0, n);
    }
    const quota = Math.max(a.quota || 0, b.quota || 0);
    const decided = Object.values(mergedCounts).reduce((x, y) => x + y, 0);
    merged.days[date] = {
      quota,
      totalAtStart: Math.max(a.totalAtStart || 0, b.totalAtStart || 0),
      mode: a.mode || b.mode || 'percent',
      countsByDevice: mergedCounts,
      done: (a.done || b.done) || decided >= quota,
      completedAt: Math.max(a.completedAt || 0, b.completedAt || 0) || null
    };
  }
  return merged;
}

async function applyRemoteToLocal(remote) {
  for (const [date, rd] of Object.entries(remote.days || {})) {
    const local = await get('days', date);
    if (!local) {
      await put('days', { date, quota: rd.quota, totalAtStart: rd.totalAtStart, mode: rd.mode, countsByDevice: rd.countsByDevice, done: rd.done, completedAt: rd.completedAt, createdAt: Date.now(), remoteOnly: true });
      continue;
    }
    const mergedCounts = { ...(local.countsByDevice || {}) };
    for (const [dev, n] of Object.entries(rd.countsByDevice || {})) mergedCounts[dev] = Math.max(mergedCounts[dev] || 0, n);
    const decided = Object.values(mergedCounts).reduce((x, y) => x + y, 0);
    local.countsByDevice = mergedCounts;
    if (rd.quota > (local.quota || 0)) local.quota = rd.quota;
    if (rd.done || decided >= local.quota) {
      local.done = true;
      if (!local.completedAt) local.completedAt = rd.completedAt || Date.now();
    }
    await put('days', local);
  }
}

let syncing = null;

export async function syncNow() {
  if (syncing) return syncing;
  syncing = (async () => {
    const sources = await listSources();
    const pcloud = sources.find((s) => s.kind === 'pcloud');
    if (!pcloud) return { synced: false, reason: 'no-pcloud' };
    try {
      const client = clientFor(pcloud);
      await client.ensureDir('/foto-sortierer');
      const remote = (await client.getJson(STATE_PATH)) || emptyState();
      await applyRemoteToLocal(remote);
      const local = await localState();
      const merged = mergeStates(local, remote);
      await client.putText(STATE_PATH, JSON.stringify(merged));
      pcloud.lastSync = Date.now();
      await put('sources', pcloud);
      return { synced: true, devices: Object.keys(merged.devices).length, days: Object.keys(merged.days).length };
    } catch (e) {
      return { synced: false, error: e.message };
    } finally {
      syncing = null;
    }
  })();
  return syncing;
}

export const scheduleSync = debounce(() => { syncNow(); }, 1500);

export async function deviceNames() {
  const sources = await listSources();
  const pcloud = sources.find((s) => s.kind === 'pcloud');
  let remote = null;
  if (pcloud) {
    try { remote = await clientFor(pcloud).getJson(STATE_PATH); } catch (e) {}
  }
  const names = {};
  const settings = await allSettings();
  names[deviceId()] = settings.deviceName || 'Dieses Gerät';
  if (remote && remote.devices) Object.assign(names, Object.fromEntries(Object.entries(remote.devices).map(([k, v]) => [k, v.name])));
  return names;
}
