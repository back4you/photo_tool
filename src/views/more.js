import { h } from '../util.js';
import { syncNow } from '../sync.js';
import { toast } from '../notify.js';

async function appVersion() {
  try {
    const res = await fetch('package.json', { cache: 'no-store' });
    if (res.ok) return (await res.json()).version || 'dev';
  } catch (e) {}
  return 'dev (nicht geparst)';
}

async function swStatus() {
  if (!('serviceWorker' in navigator)) return 'nicht unterstützt';
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg) return 'nicht registriert';
    if (reg.active) return 'aktiv (Offline-Modus bereit)';
    if (reg.installing) return 'wird installiert…';
    if (reg.waiting) return 'Update wartet – Seite neu laden';
    return 'registriert';
  } catch (e) {
    return 'Fehler: ' + e.message;
  }
}

export async function renderMore(root) {
  root.textContent = '';
  const version = await appVersion();
  const sw = await swStatus();
  const item = (label, ico, hash, desc) => h('button', {
    class: 'card', style: 'display:flex;align-items:center;gap:12px;width:100%;text-align:left;color:var(--text);',
    onclick: () => { location.hash = hash; }
  },
    h('span', { style: 'font-size:1.5rem;' }, ico),
    h('span', { class: 'grow' }, h('div', { style: 'font-weight:600;' }, label), h('div', { class: 'muted small' }, desc))
  );
  root.append(
    h('h1', {}, 'Mehr ☰'),
    item('Papierkorb', '🗑️', '#/trash', 'Gelöschte Fotos ansehen, wiederherstellen oder endgültig löschen'),
    item('Quellen', '🔌', '#/sources', 'Lokale Ordner, Import und pCloud verbinden und synchronisieren'),
    item('Einstellungen', '⚙️', '#/settings', 'Tagesration, Benachrichtigungen, Gerät, Export'),
    h('div', { class: 'card' },
      h('h2', { style: 'margin-top:0;' }, 'Foto-Sortierer'),
      h('p', { class: 'dim small' }, 'Lokale Web-App (PWA): alles läuft in deinem Browser, Fotos verlassen das Gerät nur, wenn du pCloud verbindest.'),
      h('div', { class: 'kv' }, h('span', { class: 'k' }, 'App-Version'), h('span', { class: 'mono' }, version)),
      h('div', { class: 'kv' }, h('span', { class: 'k' }, 'Service Worker'), h('span', {}, sw)),
      h('button', {
        class: 'btn secondary small', style: 'margin-top:10px;',
        onclick: async () => { const r = await syncNow(); toast(r.synced ? 'Synchronisiert ✅' : (r.reason === 'no-pcloud' ? 'Keine pCloud-Quelle verbunden' : 'Fehler: ' + r.error)); }
      }, '🔄 Jetzt synchronisieren')
    )
  );
}
