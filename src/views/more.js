import { h } from '../util.js';
import { syncNow } from '../sync.js';
import { toast } from '../notify.js';

export async function renderMore(root) {
  root.textContent = '';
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
      h('p', { class: 'dim small' }, 'Lokale Web-App (PWA): alles läuft in deinem Browser, Fotos verlassen das Gerät nur, wenn du pCloud verbindest. Installiere sie über „Zum Homescreen hinzufügen“ (Handy) bzw. das Install-Symbol in der Adressleiste (Laptop).'),
      h('button', {
        class: 'btn secondary small',
        onclick: async () => { const r = await syncNow(); toast(r.synced ? 'Synchronisiert ✅' : (r.reason === 'no-pcloud' ? 'Keine pCloud-Quelle verbunden' : 'Fehler: ' + r.error)); }
      }, '🔄 Jetzt synchronisieren')
    )
  );
}
