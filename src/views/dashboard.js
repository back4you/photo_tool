import { h, fmtDay, todayKey, checkCapabilities } from '../util.js';
import { dayProgress, allSettings } from '../queue.js';
import { computeStreaks, monthGrid } from '../streak.js';
import { deviceNames, syncNow } from '../sync.js';
import { messageFor } from '../notify.js';
import { getAll, getAllByIndex } from '../db.js';
import { ensureThumb } from '../sources.js';
import { objectUrl } from '../media.js';

export async function renderDashboard(root) {
  root.textContent = '';
  const key = todayKey();
  const { day, decided, quota, done, perDevice } = await dayProgress(key);
  const streak = await computeStreaks();
  const settings = await allSettings();
  const names = await deviceNames();
  const remaining = Math.max(0, quota - decided);

  const now = new Date();
  const cells = monthGrid(now.getFullYear(), now.getMonth());
  const days = await getAllDaysMap();

  const deviceChips = Object.entries(perDevice).map(([dev, n]) =>
    h('span', { class: 'chip' + (n >= quota && quota > 0 ? ' done' : '') }, `${names[dev] || dev.slice(0, 6)}: ${n}/${quota}`)
  );
  if (!deviceChips.length) deviceChips.push(h('span', { class: 'chip' }, 'Noch nichts sortiert'));

  const keptToday = (await getAllByIndex('photos', 'decidedAt', IDBKeyRange.lowerBound(0))).filter((p) => p.status === 'kept' && p.decidedAt >= new Date(key + 'T00:00:00').getTime());

  const cal = h('div', { class: 'cal' },
    ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((d) => h('div', { class: 'cal-head' }, d)),
    cells.map((c) => {
      if (!c) return h('div', { class: 'cal-day empty' });
      const d = days[c];
      const cls = c === key ? 'today' : '';
      const state = d && d.done ? 'done' : (d && Object.values(d.countsByDevice || {}).reduce((a, b) => a + b, 0) > 0 ? 'partial' : '');
      return h('div', { class: `cal-day ${cls} ${state}`, title: c }, c.slice(8));
    })
  );

  const progPct = quota > 0 ? Math.min(100, Math.round((decided / quota) * 100)) : 100;
  const quote = done ? messageFor('done') : messageFor(quota ? decided / quota : 0, decided / (quota || 1));

  const caps = await checkCapabilities();
  const capWarn = !caps.indexedDB
    ? h('div', { class: 'card', style: 'border-color: var(--bad);' },
        h('strong', {}, '⚠️ Browser blockiert lokalen Speicher (IndexedDB)'),
        h('p', { class: 'muted small', style: 'margin:6px 0 0;' }, 'Wahrscheinlich privater Modus / eingeschränkter Browser (z. B. manche App-Webviews). Ohne Speicher funktionieren Import, Alben und Fortschritt nicht. Bitte im normalen Browser-Modus öffnen (z. B. Firefox normal, nicht privat) oder einen Chromium-Browser wie Bromite nutzen.'))
    : null;

  root.append(
    capWarn,
    h('div', { class: 'row between' },
      h('div', {},
        h('h1', {}, 'Heute 👋'),
        h('div', { class: 'dim' }, fmtDay(key))
      ),
      h('div', { class: 'row', style: 'gap:6px;' },
        h('span', { class: 'streak-flame' }, '🔥'),
        h('span', { class: 'streak-num' }, String(streak.current)),
        h('span', { class: 'dim small' }, `Rekord ${streak.best}`),
        h('button', { class: 'btn ghost small', title: 'Menü (Papierkorb, Quellen, Einstellungen, Version)', onclick: () => { location.hash = '#/more'; } }, '☰ Menü')
      )
    ),
    h('div', { class: 'card' },
      h('div', { class: 'row between' },
        h('strong', {}, done ? 'Tagesration erledigt ✅' : 'Tagesration'),
        h('span', { class: 'mono' }, `${decided} / ${quota}`)
      ),
      h('div', { class: 'progress', style: 'margin:10px 0;' }, h('div', { style: `width:${progPct}%` })),
      h('div', { class: 'row wrap', style: 'margin-bottom:10px;' }, deviceChips),
      h('div', { class: 'row' },
        done
          ? h('div', { class: 'row grow' },
              h('button', { class: 'btn good grow', onclick: () => { location.hash = '#/'; } }, '✓ Erledigt für heute'),
              h('button', { class: 'btn secondary', title: 'Weitere Portion über das Tageslimit hinaus sortieren', onclick: () => { location.hash = '#/review?extra=1'; } }, '➕ Noch eine Portion'))
          : h('button', { class: 'btn grow', onclick: () => { location.hash = '#/review'; } }, remaining > 0 ? `Jetzt sortieren (${remaining} offen)` : 'Sortieren'),
        h('button', { class: 'btn ghost', title: 'Status synchronisieren', onclick: async (e) => { e.target.disabled = true; await syncNow(); e.target.disabled = false; location.hash = '#/'; } }, '🔄')
      ),
      quota === 0 ? h('p', { class: 'muted', style: 'margin:8px 0 0;' }, 'Heute keine Ration (keine Fotos bzw. Modus „neue Fotos des Tages“ mit 0 neuen).') : null
    ),
    h('div', { class: 'quote' }, `💬 ${quote}`),
    h('h2', {}, 'Monat'),
    h('div', { class: 'card' }, cal),
    keptToday.length ? h('div', {},
      h('h2', {}, `Heute behalten (${keptToday.length})`),
      h('div', { class: 'grid-thumbs' }, keptToday.slice(0, 12).map((p) => {
        const img = h('img', { loading: 'lazy', alt: p.name });
        ensureThumb(p).then((t) => { img.src = objectUrl(t); }).catch(() => {});
        return img;
      }))
    ) : null,
    h('p', { class: 'muted small', style: 'text-align:center;' },
      `${streak.doneDays} Tage erledigt · Modus: ${settings.quotaMode === 'percent' ? `${settings.quotaPercent}% aller Fotos` : 'neue Fotos des Tages'} · Gerät: ${settings.deviceName || '—'}`
    )
  );
}

async function getAllDaysMap() {
  const days = await getAll('days');
  const map = {};
  for (const d of days) map[d.date] = d;
  return map;
}
