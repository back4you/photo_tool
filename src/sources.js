import { get, getAll, put, del, getAllByIndex, countStore } from './db.js';
import { hashId, walkFiles, navigatePath, isImageName, todayKey } from './util.js';
import { analyzeBlob, makeThumb } from './media.js';
import { pcloudClient } from './source-pcloud.js';
import { pcloudApiClient, pcloudApiLogin } from './source-pcloud-api.js';

export async function listSources() {
  return getAll('sources');
}

export async function getSource(id) {
  return get('sources', id);
}

export function clientFor(source) {
  if (source.transport === 'api' || (source.config && source.config.apiBase)) return pcloudApiClient(source.config);
  return pcloudClient(source.config);
}

export async function addFsSource() {
  if (!('showDirectoryPicker' in window)) throw new Error('Dieses Gerät unterstützt keinen Ordnerzugriff (Fallback: „Fotos importieren“).');
  const dirHandle = await window.showDirectoryPicker({ mode: 'read' });
  const id = await hashId(`fs:${dirHandle.name}:${Date.now()}`);
  const source = { id, kind: 'fs', label: dirHandle.name || 'Lokaler Ordner', dirHandle, createdAt: Date.now(), lastSync: null };
  await put('sources', source);
  return source;
}

export async function ensureFsPermission(source) {
  const opts = { mode: 'read' };
  if ((await source.dirHandle.queryPermission(opts)) === 'granted') return true;
  if ((await source.dirHandle.requestPermission(opts)) === 'granted') return true;
  return false;
}

export async function importFiles(fileList) {
  const files = [...fileList].filter((f) => f.type.startsWith('image/') || isImageName(f.name));
  if (!files.length) throw new Error('Keine Bilddateien ausgewählt.');
  let source = (await get('sources', 'local-import')) || null;
  if (!source) {
    source = { id: 'local-import', kind: 'import', label: 'Importierte Fotos', createdAt: Date.now(), lastSync: null };
    await put('sources', source);
  }
  const now = Date.now();
  let added = 0;
  for (const file of files) {
    const id = await hashId(`import:${file.name}:${file.size}:${file.lastModified}`);
    const existing = await get('photos', id);
    if (existing) continue;
    const photo = {
      id, type: 'photo', sourceId: source.id, path: file.name, name: file.name,
      size: file.size, modified: file.lastModified || now, addedAt: file.lastModified || now,
      importedAt: now, exifGps: null, dateTaken: null, thumb: null, fullBlob: file,
      status: 'pending', albumId: null, decidedAt: null, decidedBy: null
    };
    const meta = await analyzeBlob(file);
    photo.exifGps = meta.gps;
    photo.dateTaken = meta.dateTaken;
    photo.thumb = await makeThumb(file);
    await put('photos', photo);
    added++;
  }
  source.lastSync = Date.now();
  await put('sources', source);
  return { source, added };
}

export async function addPCloudSource(config) {
  if (config.transport === 'api') {
    let auth = null, accessToken = null;
    if (config.password) {
      auth = await pcloudApiLogin(config.username, config.password, config.baseUrl, config.code || '');
    } else {
      accessToken = localStorage.getItem('ft-pcloud-oauth-token') || null;
      if (!accessToken) throw new Error('Kein Passwort und kein OAuth-Token vorhanden – bitte zuerst „🔑 Bei pCloud anmelden (OAuth)“ klicken (oder Passwort + ggf. Code nutzen).');
    }
    const id = await hashId(`pcloud-api:${config.username || 'oauth'}:${config.rootPath || '/'}`);
    const source = {
      id, kind: 'pcloud', transport: 'api',
      label: config.label || `pCloud ${config.rootPath || '/'}`,
      config: { apiBase: config.baseUrl, auth, accessToken, rootPath: config.rootPath || '/' },
      createdAt: Date.now(), lastSync: null
    };
    await put('sources', source);
    return source;
  }
  const client = pcloudClient(config);
  await client.ping();
  const id = await hashId(`pcloud:${config.username}:${config.rootPath || '/'}`);
  const source = { id, kind: 'pcloud', transport: 'webdav', label: config.label || `pCloud ${config.rootPath || '/'}`, config, createdAt: Date.now(), lastSync: null };
  await put('sources', source);
  return source;
}

export async function removeSource(id) {
  const photos = await getAllByIndex('photos', 'sourceId', id);
  for (const p of photos) await del('photos', p.id);
  await del('sources', id);
}

export async function syncFsSource(source, onProgress) {
  if (!(await ensureFsPermission(source))) throw new Error('Zugriff auf den Ordner wurde nicht gewährt.');
  const files = await walkFiles(source.dirHandle);
  const now = Date.now();
  let added = 0, updated = 0;
  let i = 0;
  for (const f of files) {
    i++;
    if (onProgress) onProgress(i, files.length);
    const id = await hashId(`fs:${f.segments.join('/')}`);
    const existing = await get('photos', id);
    if (existing) {
      updated++;
      continue;
    }
    let file;
    try { file = await f.handle.getFile(); } catch (e) { continue; }
    const photo = {
      id, type: 'photo', sourceId: source.id, path: f.segments.join('/'), segments: f.segments, name: f.segments[f.segments.length - 1],
      size: file.size, modified: file.lastModified || now, addedAt: file.lastModified || now, importedAt: now,
      exifGps: null, dateTaken: null, thumb: null, fullBlob: null,
      status: 'pending', albumId: null, decidedAt: null, decidedBy: null
    };
    try {
      const meta = await analyzeBlob(file);
      photo.exifGps = meta.gps;
      photo.dateTaken = meta.dateTaken;
      photo.thumb = await makeThumb(file);
    } catch (e) {}
    await put('photos', photo);
    added++;
    if (i % 25 === 0) await new Promise((r) => setTimeout(r, 0));
  }
  source.lastSync = Date.now();
  await put('sources', source);
  return { added, updated, total: files.length };
}

export async function syncPCloudSource(source, onProgress) {
  const client = clientFor(source);
  const items = await client.listImagesRecursive('/');
  const now = Date.now();
  let added = 0;
  let i = 0;
  for (const item of items) {
    i++;
    if (onProgress) onProgress(i, items.length);
    const id = await hashId(`pcloud:${item.href}`);
    const existing = await get('photos', id);
    if (existing) continue;
    const photo = {
      id, type: 'photo', sourceId: source.id, path: item.path, href: item.href, name: item.name,
      size: item.size, modified: item.modified || now, addedAt: item.modified || now, importedAt: now,
      exifGps: null, dateTaken: null, thumb: null, fullBlob: null,
      status: 'pending', albumId: null, decidedAt: null, decidedBy: null
    };
    await put('photos', photo);
    added++;
    if (i % 50 === 0) await new Promise((r) => setTimeout(r, 0));
  }
  source.lastSync = Date.now();
  await put('sources', source);
  return { added, total: items.length };
}

export async function syncSource(source, onProgress) {
  if (source.kind === 'fs') return syncFsSource(source, onProgress);
  if (source.kind === 'import') return { added: 0, updated: 0, total: (await getAllByIndex('photos', 'sourceId', source.id)).length };
  if (source.kind === 'pcloud') return syncPCloudSource(source, onProgress);
  throw new Error('Unbekannter Quellentyp');
}

export async function getPhotoBlob(photo) {
  if (photo.fullBlob) return photo.fullBlob;
  const source = await getSource(photo.sourceId);
  if (!source) throw new Error('Quelle nicht mehr verbunden');
  if (source.kind === 'fs') {
    const handle = await navigatePath(source.dirHandle, photo.segments);
    return handle.getFile();
  }
  if (source.kind === 'pcloud') {
    return clientFor(source).getBlob(photo.href);
  }
  throw new Error('Blob nicht verfügbar');
}

export async function ensureThumb(photo) {
  if (photo.thumb) return photo.thumb;
  const blob = await getPhotoBlob(photo);
  const meta = photo.exifGps || photo.dateTaken ? null : await analyzeBlob(blob);
  const thumb = await makeThumb(blob);
  photo.thumb = thumb;
  if (meta) {
    if (!photo.exifGps) photo.exifGps = meta.gps;
    if (!photo.dateTaken) photo.dateTaken = meta.dateTaken;
  }
  await put('photos', photo);
  return thumb;
}

export async function permanentDelete(photo) {
  const source = await getSource(photo.sourceId);
  if (source && source.kind === 'pcloud') {
    await clientFor(source).deletePath(photo.href);
  } else if (source && source.kind === 'fs' && photo.segments) {
    try {
      if (await ensureFsPermission(source)) {
        let dir = source.dirHandle;
        for (const seg of photo.segments.slice(0, -1)) dir = await dir.getDirectoryHandle(seg);
        await dir.removeEntry(photo.segments[photo.segments.length - 1]);
      }
    } catch (e) {}
  }
  await del('photos', photo.id);
}

export async function sourceStats() {
  const sources = await listSources();
  const out = [];
  for (const s of sources) {
    const photos = await getAllByIndex('photos', 'sourceId', s.id);
    out.push({
      source: s,
      total: photos.length,
      pending: photos.filter((p) => p.status === 'pending').length,
      kept: photos.filter((p) => p.status === 'kept').length,
      deleted: photos.filter((p) => p.status === 'deleted').length
    });
  }
  return out;
}

export async function totalPhotoCount() {
  return countStore('photos');
}
