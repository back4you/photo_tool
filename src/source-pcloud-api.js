import { isImageName } from './util.js';

async function sha1hex(s) {
  const buf = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function pcloudApiLogin(username, password, apiBase = 'https://eapi.pcloud.com', code = '') {
  const base = apiBase.replace(/\/+$/, '');
  const attempts = [];
  try {
    const d = await (await fetch(`${base}/getdigest`)).json();
    if (d && d.digest) {
      const pd = await sha1hex(password + (await sha1hex(username.toLowerCase())) + d.digest);
      attempts.push({ username, passworddigest: pd, digest: d.digest });
    }
  } catch (e) {}
  attempts.push({ username, password });
  let lastErr = '';
  for (const params of attempts) {
    const url = new URL(`${base}/userinfo`);
    url.searchParams.set('getauth', '1');
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    if (code) url.searchParams.set('code', code);
    let res;
    try {
      res = await fetch(url);
    } catch (e) {
      throw new Error(`pCloud-API nicht erreichbar (${e.message}) – Host prüfen: EU = https://eapi.pcloud.com, US = https://api.pcloud.com`);
    }
    const json = await res.json().catch(() => null);
    if (json && json.result === 0 && json.auth) return json.auth;
    lastErr = json && json.error ? json.error : `HTTP ${res.status}`;
    if (/code/i.test(lastErr)) break;
  }
  throw new Error(`pCloud-Login fehlgeschlagen: ${lastErr}${/code/i.test(lastErr) ? ' – pCloud verlangt einen Bestätigungscode (E-Mail „Verify login attempt“ an deine pCloud-Adresse, auch ohne 2FA bei neuem Gerät; Spam prüfen). Code ins Feld „2FA-/Login-Code“ eintragen und erneut versuchen – danach wird nur noch das Token lokal gespeichert.' : ''}`);
}

function base64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function pcloudApiClient(config) {
  const api = (config.apiBase || 'https://eapi.pcloud.com').replace(/\/+$/, '');
  const root = (config.rootPath || '/').replace(/\/+$/, '');

  const join = (a, b) => ((a.replace(/\/+$/, '') + '/' + b.replace(/^\/+/, '')).replace(/\/+/g, '/')) || '/';

  async function call(method, params = {}) {
    const url = new URL(`${api}/${method}`);
    if (config.accessToken) url.searchParams.set('access_token', config.accessToken);
    else url.searchParams.set('auth', config.auth || '');
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
    let res;
    try {
      res = await fetch(url);
    } catch (e) {
      throw new Error(`pCloud-API nicht erreichbar (${e.message}) – offline oder CORS blockiert?`);
    }
    const json = await res.json().catch(() => null);
    if (!json || json.result !== 0) throw new Error(`${method}: ${json && json.error ? json.error : 'HTTP ' + res.status}`);
    return json;
  }

  async function ping() {
    await call('listfolder', { path: '/' });
    return true;
  }

  async function listImagesRecursive(rel = '', acc = []) {
    const json = await call('listfolder', { path: join(root, rel) || '/' });
    for (const item of (json.metadata && json.metadata.contents) || []) {
      const itemRel = rel ? `${rel}/${item.name}` : item.name;
      if (item.isfolder) {
        await listImagesRecursive(itemRel, acc);
      } else if (isImageName(item.name)) {
        acc.push({
          href: join(root, itemRel),
          path: '/' + itemRel,
          name: item.name,
          size: item.size || 0,
          modified: item.modified ? item.modified * 1000 : null
        });
      }
    }
    return acc;
  }

  async function getBlob(path) {
    const opened = await call('open', { path, flags: 'r' });
    const fd = opened.fd;
    try {
      const chunks = [];
      let offset = 0;
      const CHUNK = 512 * 1024;
      for (;;) {
        const r = await call('read', { fd, offset, count: CHUNK });
        if (!r.data) break;
        chunks.push(base64ToBytes(r.data));
        const n = r.bytes != null ? r.bytes : CHUNK;
        offset += n;
        if (n < CHUNK) break;
      }
      return new Blob(chunks);
    } finally {
      try { await call('close', { fd }); } catch (e) {}
    }
  }

  async function putText(path, text) {
    await call('createfolder', { path: '/foto-sortierer' }).catch(() => {});
    const fd = new FormData();
    fd.append('file', new Blob([text], { type: 'application/json; charset=utf-8' }), path.split('/').pop());
    const url = new URL(`${api}/uploadfile`);
    url.searchParams.set('auth', auth);
    url.searchParams.set('path', path);
    url.searchParams.set('nopartial', '1');
    const res = await fetch(url, { method: 'POST', body: fd });
    const json = await res.json().catch(() => null);
    if (!json || json.result !== 0) throw new Error('uploadfile: ' + (json && json.error ? json.error : 'HTTP ' + res.status));
    return true;
  }

  async function getText(path) {
    try {
      const blob = await getBlob(path);
      return await blob.text();
    } catch (e) {
      if (/not found|no such|2038|2009/i.test(e.message || '')) return null;
      throw e;
    }
  }

  async function getJson(path) {
    const t = await getText(path);
    if (t == null) return null;
    try { return JSON.parse(t); } catch (e) { return null; }
  }

  async function deletePath(path) {
    await call('deletefile', { path });
    return true;
  }

  return { ping, listImagesRecursive, getBlob, putText, getText, getJson, deletePath };
}
