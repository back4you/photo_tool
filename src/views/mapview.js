import { h, fmtDate } from '../util.js';
import { getAll, getAllByIndex } from '../db.js';
import { ensureThumb } from '../sources.js';
import { objectUrl, formatGps } from '../media.js';
import { MiniMap } from '../map.js';
import { toast } from '../notify.js';
import { progressDialog } from '../ui.js';

export async function renderMap(root) {
  root.textContent = '';
  const albums = await getAll('albums');
  let albumFilter = localStorage.getItem('ft-map-album') || '';

  const filterRow = h('div', { class: 'row wrap', style: 'margin-bottom:10px;' });
  const albumChips = [];
  function renderFilter() {
    filterRow.textContent = '';
    const all = [{ id: '', name: 'Alle' }, ...albums];
    for (const a of all) {
      const c = h('button', {
        class: 'chip' + (albumFilter === a.id ? ' on' : ''),
        onclick: () => {
          albumFilter = a.id;
          localStorage.setItem('ft-map-album', albumFilter);
          renderFilter();
          loadPoints();
        }
      }, a.name);
      albumChips.push(c);
      filterRow.append(c);
    }
  }

  const mapBox = h('div', { id: 'map-view' });
  const info = h('p', { class: 'muted small', style: 'text-align:center;' }, '');
  const scanBtn = h('button', {
    class: 'btn secondary small',
    onclick: scanGps
  }, '📍 GPS-Daten fehlender Fotos laden');

  let map = null;
  let points = [];

  async function loadPoints() {
    let kept = await getAllByIndex('photos', 'status', 'kept');
    if (albumFilter) kept = kept.filter((p) => p.albumId === albumFilter);
    points = kept.filter((p) => p.exifGps).map((p) => ({
      id: p.id, lat: p.exifGps.lat, lon: p.exifGps.lon, name: p.name,
      photo: p, thumbUrl: p.thumb ? objectUrl(p.thumb) : null
    }));
    info.textContent = `${points.length} Fotos mit Ort auf der Karte (${kept.length} behalten gesamt)`;
    mapBox.textContent = '';
    map = new MiniMap(mapBox, points, {
      onSelect: (p) => showPointPopup(p)
    });
    if (!points.length) {
      mapBox.append(h('div', { class: 'empty-state', style: 'position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;pointer-events:none;' },
        h('span', { class: 'big' }, '🗺️'),
        h('p', {}, 'Noch keine Fotos mit GPS-Daten.')
      ));
    }
  }

  function showPointPopup(p) {
    const photo = p.photo;
    map.showPopup(h('div', {},
      photo.thumb ? h('img', { src: objectUrl(photo.thumb), alt: '' }) : null,
      h('div', { style: 'font-weight:600;font-size:.85rem;' }, photo.name),
      h('div', { class: 'muted', style: 'font-size:.75rem;' }, `${fmtDate(photo.dateTaken || photo.addedAt)} · ${formatGps(photo.exifGps)}`),
      h('div', { class: 'row', style: 'justify-content:center;margin-top:6px;' },
        h('button', { class: 'btn ghost small', onclick: () => map.hidePopup() }, 'Schließen')
      )
    ));
  }

  async function scanGps() {
    let kept = await getAllByIndex('photos', 'status', 'kept');
    const missing = kept.filter((p) => !p.exifGps);
    if (!missing.length) { toast('Alle behaltenen Fotos haben bereits GPS-Daten'); return; }
    const dlg = progressDialog('GPS-Daten werden geladen…');
    let done = 0;
    for (const p of missing) {
      try { await ensureThumb(p); } catch (e) {}
      done++;
      dlg.update(done, missing.length);
    }
    dlg.close();
    toast(`${done} Fotos geprüft`);
    await loadPoints();
  }

  root.append(
    h('h1', {}, 'Karte 🗺️'),
    filterRow,
    mapBox,
    h('div', { class: 'row', style: 'justify-content:space-between;margin-top:8px;' }, info, scanBtn)
  );

  renderFilter();
  await loadPoints();
}
