const CACHE = 'foto-sortierer-v1';
const ASSETS = [
  './',
  'index.html',
  'styles.css',
  'manifest.webmanifest',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'src/main.js',
  'src/util.js',
  'src/db.js',
  'src/exif.js',
  'src/media.js',
  'src/queue.js',
  'src/sync.js',
  'src/notify.js',
  'src/streak.js',
  'src/map.js',
  'src/sources.js',
  'src/source-pcloud.js',
  'src/views/dashboard.js',
  'src/views/review.js',
  'src/views/albums.js',
  'src/views/mapview.js',
  'src/views/trash.js',
  'src/views/sources-view.js',
  'src/views/settings.js',
  'src/views/more.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function isApi(url) {
  return url.hostname.endsWith('pcloud.com') || url.hostname.includes('webdav');
}

function isTiles(url) {
  return url.hostname.endsWith('openstreetmap.org');
}

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET') return;
  if (isApi(url)) return;

  if (isTiles(url)) {
    event.respondWith(
      caches.match(event.request).then((hit) => hit || fetch(event.request).then((res) => {
        if (res.ok) {
          const clone = res.clone();
          caches.open(CACHE).then((c) => c.put(event.request, clone));
        }
        return res;
      }).catch(() => hit))
    );
    return;
  }

  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.match(event.request).then((hit) => {
        if (hit) return hit;
        return fetch(event.request).then((res) => {
          if (res.ok && event.request.mode !== 'navigate') {
            const clone = res.clone();
            caches.open(CACHE).then((c) => c.put(event.request, clone));
          }
          return res;
        }).catch(() => {
          if (event.request.mode === 'navigate') return caches.match('index.html');
          return hit;
        });
      })
    );
  }
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
    for (const client of clients) {
      if ('focus' in client) return client.focus();
    }
    return self.clients.openWindow('./#/review');
  }));
});

self.addEventListener('push', (event) => {
  let data = { title: 'Foto-Sortierer', body: 'Zeit für die heutige Foto-Ration!' };
  try { data = Object.assign(data, event.data ? JSON.parse(event.data.text()) : {}); } catch (e) {}
  event.waitUntil(self.registration.showNotification(data.title, { body: data.body, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: 'motivation' }));
});
