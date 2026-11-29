import { h } from '../util.js';
import { allSettings, setSetting } from '../queue.js';
import { getAll, clearStore } from '../db.js';
import { ensureNotificationPermission, toast, scheduleReminder } from '../notify.js';
import { syncNow } from '../sync.js';
import { confirmDialog } from '../ui.js';

export async function renderSettings(root) {
  root.textContent = '';
  const s = await allSettings();

  const modeSeg = h('div', { class: 'seg' },
    h('button', { class: s.quotaMode === 'percent' ? 'on' : '', onclick: async (e) => { await setSetting('quotaMode', 'percent'); renderSettings(root); } }, '% aller Fotos'),
    h('button', { class: s.quotaMode === 'new' ? 'on' : '', onclick: async () => { await setSetting('quotaMode', 'new'); renderSettings(root); } }, 'Neue des Tages')
  );

  const pctInput = h('input', {
    type: 'number', min: '0.1', max: '100', step: '0.5', value: String(s.quotaPercent),
    oninput: async (e) => { await setSetting('quotaPercent', Number(e.target.value) || 0); }
  });

  const devName = h('input', {
    type: 'text', value: s.deviceName || '', placeholder: 'z. B. „Handy von Alex“', maxlength: '40',
    oninput: async (e) => { await setSetting('deviceName', e.target.value.trim()); }
  });

  const notifyChk = h('input', {
    type: 'checkbox',
    ...(s.notify ? { checked: '' } : {}),
    onchange: async (e) => {
      if (e.target.checked) {
        const ok = await ensureNotificationPermission();
        if (!ok) { toast('Benachrichtigungen wurden nicht erlaubt'); e.target.checked = false; return; }
      }
      await setSetting('notify', e.target.checked);
      scheduleReminder();
    }
  });

  const remindTime = h('input', {
    type: 'time', value: s.reminderTime || '09:00',
    onchange: async (e) => { await setSetting('reminderTime', e.target.value); scheduleReminder(); }
  });

  const motivateChk = h('input', {
    type: 'checkbox',
    ...(s.motivate ? { checked: '' } : {}),
    onchange: async (e) => { await setSetting('motivate', e.target.checked); }
  });

  const albums = await getAll('albums');
  const defaultAlbum = h('select', {
    onchange: async (e) => { await setSetting('defaultAlbumId', e.target.value); }
  },
    h('option', { value: '' }, 'Kein Standard-Album'),
    albums.map((a) => h('option', { value: a.id, ...(s.defaultAlbumId === a.id ? { selected: '' } : {}) }, `${a.icon || '🖼️'} ${a.name}`))
  );

  root.append(
    h('h1', {}, 'Einstellungen ⚙️'),
    h('div', { class: 'card' },
      h('h2', { style: 'margin-top:0;' }, 'Tagesration'),
      modeSeg,
      h('div', { class: 'form-row', style: 'margin-top:10px;display:' + (s.quotaMode === 'percent' ? 'flex' : 'none') + ';' },
        h('label', {}, 'Prozent aller Fotos pro Tag'),
        pctInput
      ),
      h('p', { class: 'muted small' }, s.quotaMode === 'percent'
        ? 'Beispiel: 2 % von 5.000 Fotos = 100 Fotos pro Tag.'
        : 'Es werden so viele Fotos vorgeschlagen, wie an diesem Tag neu hinzugekommen sind (Datum der Datei).')
    ),
    h('div', { class: 'card' },
      h('h2', { style: 'margin-top:0;' }, 'Swipe-Verhalten'),
      h('div', { class: 'radio-row' },
        h('input', { type: 'checkbox', ...(s.askAlbumOnKeep ? { checked: '' } : {}), onchange: async (e) => { await setSetting('askAlbumOnKeep', e.target.checked); } }),
        h('label', {}, 'Beim Behalten (Swipe rechts) Album-Auswahl öffnen – sonst wird direkt behalten und das Album später in der Album-Ansicht zugewiesen')
      )
    ),
    h('div', { class: 'card' },
      h('h2', { style: 'margin-top:0;' }, 'Motivation & Benachrichtigungen'),
      h('div', { class: 'radio-row' }, notifyChk, h('label', {}, 'Motivierende Benachrichtigungen erlauben')),
      h('div', { class: 'form-row' }, h('label', {}, 'Tägliche Erinnerung um'), remindTime),
      h('div', { class: 'radio-row' }, motivateChk, h('label', {}, 'Motivierende Sprüche anzeigen'))
    ),
    h('div', { class: 'card' },
      h('h2', { style: 'margin-top:0;' }, 'Dieses Gerät'),
      h('div', { class: 'form-row' }, h('label', {}, 'Anzeigename (erscheint bei „Wer hat heute sortiert?“ auf anderen Geräten)'), devName),
      h('div', { class: 'form-row' }, h('label', {}, 'Standard-Album beim Behalten'), defaultAlbum),
      h('button', {
        class: 'btn secondary small',
        onclick: async () => { const r = await syncNow(); toast(r.synced ? 'Status synchronisiert ✅' : 'Sync: ' + (r.reason || r.error || 'nicht möglich')); }
      }, '🔄 Fortschritt jetzt synchronisieren (pCloud)')
    ),
    h('div', { class: 'card' },
      h('h2', { style: 'margin-top:0;' }, 'Daten'),
      h('button', {
        class: 'btn secondary small',
        onclick: async () => {
          const data = {
            exportedAt: new Date().toISOString(),
            settings: await allSettings(),
            albums: await getAll('albums'),
            days: await getAll('days'),
            decisions: (await getAll('photos')).map((p) => ({ id: p.id, path: p.path, status: p.status, albumId: p.albumId, decidedAt: p.decidedAt, exifGps: p.exifGps }))
          };
          const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
          const a = h('a', { href: URL.createObjectURL(blob), download: `foto-sortierer-export-${new Date().toISOString().slice(0, 10)}.json` });
          document.body.append(a);
          a.click();
          a.remove();
          toast('Export erstellt 📄');
        }
      }, '📄 Entscheidungen exportieren (JSON)')
    ),
    h('div', { class: 'card danger' },
      h('h2', { style: 'margin-top:0;' }, 'Gefahrenzone'),
      h('button', {
        class: 'btn bad small',
        onclick: async () => {
          if (await confirmDialog('ALLE lokalen Daten dieser App löschen (Fotos-Metadaten, Alben, Tage, Einstellungen)? Die Originaldateien bleiben unberührt.')) {
            for (const store of ['photos', 'albums', 'days', 'settings', 'sources']) await clearStore(store);
            toast('App-Daten zurückgesetzt');
            location.hash = '#/';
          }
        }
      }, '🧨 Lokale Daten zurücksetzen')
    )
  );
}
