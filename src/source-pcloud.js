import { isImageName } from './util.js';

export function joinPath(a, b) {
  const left = a.replace(/\/+$/, '');
  const right = b.replace(/^\/+/, '');
  return `${left}/${right}`;
}

export function pcloudClient(config) {
  const base = (config.baseUrl || 'https://ewebdav.pcloud.com').replace(/\/+$/, '');
  const root = (config.rootPath || '').replace(/\/+$/, '');
  const auth = 'Basic ' + btoa(`${config.username}:${config.password}`);
  const baseHeaders = { Authorization: auth };

  const fullUrl = (path) => `${base}${root}${path.startsWith('/') ? path : '/' + path}`;

  async function request(method, path, { body, headers = {} } = {}) {
    let res;
    try {
      res = await fetch(fullUrl(path), { method, headers: { ...baseHeaders, ...headers }, body });
    } catch (e) {
      throw new Error(`pCloud nicht erreichbar (${e.message || 'Netzwerk/CORS'}). Browser blockieren direkten WebDAV-Zugriff wegen fehlender CORS-Header – Lösung: lokalen Proxy starten (tools/pcloud-proxy.py, siehe README) und als WebDAV-Adresse z. B. http://localhost:8090 eintragen. Auch prüfen: online? richtige Region (ewebdav/webdav)? Premium-Abo?`);
    }
    if (res.status === 401 || res.status === 403) throw new Error('Anmeldung bei pCloud fehlgeschlagen – bitte E-Mail und App-Passwort prüfen.');
    return res;
  }

  async function propfind(path, depth = 1) {
    const res = await request('PROPFIND', path, {
      headers: { Depth: String(depth), 'Content-Type': 'application/xml; charset=utf-8' },
      body: '<?xml version="1.0" encoding="utf-8"?><D:propfind xmlns:D="DAV:"><D:allprop/></D:propfind>'
    });
    if (res.status === 207 || res.ok) return res.text();
    throw new Error(`PROPFIND ${path} fehlgeschlagen (HTTP ${res.status})`);
  }

  function parseMultistatus(xmlText) {
    const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
    return [...doc.getElementsByTagNameNS('DAV:', 'response')].map((r) => {
      const href = r.getElementsByTagNameNS('DAV:', 'href')[0]?.textContent || '';
      const isDir = !!r.querySelector('resourcetype > collection, resourcetype collection');
      const rawName = r.getElementsByTagNameNS('DAV:', 'displayname')[0]?.textContent;
      const name = rawName || decodeURIComponent(href.split('/').filter(Boolean).pop() || '');
      const size = Number(r.getElementsByTagNameNS('DAV:', 'getcontentlength')[0]?.textContent || 0);
      const lm = r.getElementsByTagNameNS('DAV:', 'getlastmodified')[0]?.textContent || '';
      return { href, isDir, name, size, modified: lm ? Date.parse(lm) : null };
    });
  }

  async function listImagesRecursive(path = '/', acc = []) {
    const entries = parseMultistatus(await propfind(path, 1));
    for (const e of entries) {
      const rel = e.href.startsWith(root) ? e.href.slice(root.length) : e.href;
      if (e.isDir) {
        if (rel === '' || rel === '/') continue;
        await listImagesRecursive(rel, acc);
      } else if (isImageName(e.name)) {
        acc.push({ href: e.href, path: rel.replace(/^\/+/, '/'), name: e.name, size: e.size, modified: e.modified });
      }
    }
    return acc;
  }

  async function ensureDir(path) {
    const res = await request('MKCOL', path);
    if (!res.ok && ![201, 405, 301].includes(res.status)) throw new Error(`MKCOL fehlgeschlagen (HTTP ${res.status})`);
  }

  async function getBlob(href) {
    const res = await request('GET', href.startsWith('/') ? href : href);
    if (!res.ok) throw new Error(`Download fehlgeschlagen (HTTP ${res.status})`);
    return res.blob();
  }

  async function putText(path, text, contentType = 'application/json; charset=utf-8') {
    const res = await request('PUT', path, { body: text, headers: { 'Content-Type': contentType } });
    if (!res.ok && ![201, 204].includes(res.status)) throw new Error(`PUT fehlgeschlagen (HTTP ${res.status})`);
    return true;
  }

  async function getText(path) {
    const res = await request('GET', path);
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`GET fehlgeschlagen (HTTP ${res.status})`);
    return res.text();
  }

  async function getJson(path) {
    const text = await getText(path);
    if (text == null) return null;
    try { return JSON.parse(text); } catch (e) { return null; }
  }

  async function deletePath(path) {
    const res = await request('DELETE', path);
    if (!res.ok && ![204, 404].includes(res.status)) throw new Error(`DELETE fehlgeschlagen (HTTP ${res.status})`);
    return true;
  }

  async function ping() {
    await propfind('/', 0);
    return true;
  }

  return { base, root, fullUrl, request, propfind, parseMultistatus, listImagesRecursive, ensureDir, getBlob, putText, getText, getJson, deletePath, ping, joinPath: (a, b) => joinPath(a, b) };
}
