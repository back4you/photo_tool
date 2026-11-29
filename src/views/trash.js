import { h, fmtDate } from '../util.js';
import { getAllByIndex, put } from '../db.js';
import { ensureThumb, permanentDelete } from '../sources.js';
import { objectUrl } from '../media.js';
import { confirmDialog } from '../ui.js';
import { toast } from '../notify.js';
import { updateRecord } from '../db.js';
import { todayKey, dayBounds, deviceId } from '../util.js';

async function restorePhoto(p) {
  p.status = 'pending';
  p.albumId = null;
  const dev = deviceId();
  if (p.decidedBy === dev && p.decidedAt) {
    const key = todayKey();
    const [from] = dayBounds(key);
    if (p.decidedAt >= from) {
      await updateRecord('days', key, (d) => {
        if (d.countsByDevice && d.countsByDevice[dev] > 0) d.countsByDevice[dev] -= 1;
        const decided = Object.values(d.countsByDevice).reduce((a, b) => a + b, 0);
        d.done = decided >= (d.quota || 0) ? d.done : false;
        if (decided < (d.quota || 0)) { d.done = false; d.completedAt = null; }
        return d;
      });
    }
  }
  p.decidedAt = null;
  p.decidedBy = null;
  await put('photos', p);
}

export async function renderTrash(root) {
  root.textContent = '';
  const deleted = (await getAllByIndex('photos', 'status', 'deleted')).sort((a, b) => (b.decidedAt || 0) - (a.decidedAt || 0));

  const grid = h('div', { class: 'grid-thumbs' });

  async function refresh() {
    grid.textContent = '';
    const all = (await getAllByIndex('photos', 'status', 'deleted')).sort((a, b) => (b.decidedAt || 0) - (a.decidedAt || 0));
    countLabel.textContent = `${all.length} im Papierkorb`;
    if (!all.length) {
      grid.append(h('div', { class: 'empty-state', style: 'grid-column:1/-1;' },
        h('span', { class: 'big' }, '🗑️'),
        h('p', {}, 'Papierkorb ist leer. Gelöschte Fotos landen hier und können wiederhergestellt werden.')
      ));
      return;
    }
    for (const p of all) {
      const cell = h('div', { style: 'position:relative;' });
      const img = h('img', { loading: 'lazy', alt: p.name });
      ensureThumb(p).then((t) => { img.src = objectUrl(t); }).catch(() => {});
      const undoBtn = h('button', {
        class: 'btn good small', style: 'position:absolute;left:4px;bottom:4px;padding:4px 8px;min-height:0;font-size:.75rem;',
        onclick: async () => { await restorePhoto(p); toast(`↩️ ${p.name} wiederhergestellt`); refresh(); }
      }, '↩️');
      const delBtn = h('button', {
        class: 'btn bad small', style: 'position:absolute;right:4px;bottom:4px;padding:4px 8px;min-height:0;font-size:.75rem;',
        onclick: async () => {
          if (await confirmDialog(`„${p.name}“ endgültig löschen? Das löscht die Datei auch in der Quelle (z. B. pCloud), wenn möglich. Das kann nicht rückgängig gemacht werden!`)) {
            try { await permanentDelete(p); toast('Endgültig gelöscht'); }
            catch (e) { toast('Löschen fehlgeschlagen: ' + e.message); }
            refresh();
          }
        }
      }, '✖️');
      cell.append(img, undoBtn, delBtn);
      grid.append(cell);
    }
  }

  const countLabel = h('p', { class: 'dim' }, '');

  root.append(
    h('h1', {}, 'Papierkorb 🗑️'),
    countLabel,
    h('div', { class: 'row', style: 'margin-bottom:10px;' },
      h('button', {
        class: 'btn bad small',
        onclick: async () => {
          const all = await getAllByIndex('photos', 'status', 'deleted');
          if (!all.length) return;
          if (await confirmDialog(`Alle ${all.length} Fotos endgültig löschen?`)) {
            for (const p of all) { try { await permanentDelete(p); } catch (e) {} }
            toast('Papierkorb geleert');
            refresh();
          }
        }
      }, 'Papierkorb leeren')
    ),
    grid
  );

  await refresh();
}
