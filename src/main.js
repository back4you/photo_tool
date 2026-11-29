import { $, h, todayKey } from './util.js';
import { openDb } from './db.js';
import { buildQueue, dayProgress } from './queue.js';
import { syncNow, scheduleSync } from './sync.js';
import { checkMotivationOnOpen, scheduleReminder, toast } from './notify.js';
import { renderDashboard } from './views/dashboard.js';
import { renderReview } from './views/review.js';
import { renderAlbums, renderAlbumDetail } from './views/albums.js';
import { renderMap } from './views/mapview.js';
import { renderTrash } from './views/trash.js';
import { renderSources } from './views/sources-view.js';
import { renderSettings } from './views/settings.js';
import { renderMore } from './views/more.js';

const routes = [
  { re: /^#?\/?$/, view: (root) => renderDashboard(root), nav: 'dashboard' },
  { re: /^#\/review(\?.*)?$/, view: (root) => renderReview(root), nav: 'review' },
  { re: /^#\/albums$/, view: (root) => renderAlbums(root), nav: 'albums' },
  { re: /^#\/album\/(.+)$/, view: (root, m) => renderAlbumDetail(root, decodeURIComponent(m[1])), nav: 'albums' },
  { re: /^#\/map$/, view: (root) => renderMap(root), nav: 'map' },
  { re: /^#\/trash$/, view: (root) => renderTrash(root), nav: 'more' },
  { re: /^#\/sources$/, view: (root) => renderSources(root), nav: 'more' },
  { re: /^#\/settings$/, view: (root) => renderSettings(root), nav: 'more' },
  { re: /^#\/more$/, view: (root) => renderMore(root), nav: 'more' }
];

async function render() {
  const app = $('#app');
  const nav = $('#nav');
  nav.hidden = false;
  const hash = location.hash || '#/';
  const route = routes.find((r) => r.re.test(hash)) || routes[0];
  document.querySelectorAll('#nav a').forEach((a) => a.classList.toggle('active', a.dataset.route === route.nav));
  app.textContent = '';
  const loading = h('div', { class: 'empty-state' }, h('span', { class: 'big' }, '⏳'), h('p', {}, 'Lade…'));
  app.append(loading);
  try {
    await route.view(app, hash.match(route.re));
  } catch (e) {
    app.textContent = '';
    app.append(h('div', { class: 'empty-state' },
      h('span', { class: 'big' }, '⚠️'),
      h('strong', {}, 'Fehler beim Laden'),
      h('p', { class: 'dim' }, e.message || String(e))
    ));
    console.error(e);
  }
  updateBadge();
}

async function updateBadge() {
  try {
    const key = todayKey();
    const { decided, quota } = await dayProgress(key);
    const remaining = Math.max(0, quota - decided);
    const badge = $('#nav-badge');
    if (badge) {
      badge.hidden = remaining === 0;
      badge.textContent = String(remaining);
    }
  } catch (e) {}
}

async function boot() {
  await openDb();
  const oauth = /access_token=([^&]+)/.exec(location.hash || '');
  if (oauth) {
    localStorage.setItem('ft-pcloud-oauth-token', decodeURIComponent(oauth[1]));
    const uid = /uid=(\d+)/.exec(location.hash);
    if (uid) localStorage.setItem('ft-pcloud-oauth-uid', uid[1]);
    history.replaceState(null, '', location.pathname + location.search + '#/sources');
    toast('✅ pCloud-OAuth erfolgreich – Token gespeichert. Jetzt in „Quellen“ die pCloud-Quelle anlegen (Passwort leer lassen).');
  }
  if ('serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.register('sw.js');
      reg.addEventListener('updatefound', () => {
        const sw = reg.installing;
        if (!sw) return;
        sw.addEventListener('statechange', () => {
          if (sw.state === 'activated' && navigator.serviceWorker.controller) location.reload();
        });
      });
    } catch (e) {}
  }
  window.addEventListener('hashchange', render);
  window.addEventListener('online', () => { syncNow(); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      syncNow();
      scheduleReminder();
      updateBadge();
    }
  });
  window.addEventListener('beforeunload', () => { scheduleSync(); });
  await render();
  syncNow().then((r) => { if (r.synced) updateBadge(); });
  checkMotivationOnOpen();
  scheduleReminder();
  setInterval(updateBadge, 30000);
}

boot();
