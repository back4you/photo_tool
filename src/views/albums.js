import { h } from '../util.js';
import { get, put, getAll, getAllByIndex, del } from '../db.js';
import { ensureThumb } from '../sources.js';
import { objectUrl, formatGps } from '../media.js';
import { openLightbox, closeLightbox, confirmDialog } from '../ui.js';
import { toast } from '../notify.js';
import { fmtDate } from '../util.js';

const SUGGESTIONS = ['Geburtstag', 'Urlaub', 'Hochzeit', 'Baby', 'Haustiere', 'Familie', 'Freunde & Feiern', 'Reisen', 'Essen & Trinken', 'Sport', 'Zuhause', 'Abschluss & Meilensteine'];
const SUGGESTION_ICONS = ['🎂', '🏖️', '💍', '👶', '🐾', '👨‍👩‍👧', '🎉', '✈️', '🍽️', '🏃', '🏡', '🎓'];

export async function renderAlbums(root) {
  root.textContent = '';
  const albums = (await getAll('albums')).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

  const newName = h('input', { type: 'text', placeholder: 'Eigenes Album anlegen…', maxlength: '60' });
  const grid = h('div', { class: 'album-grid' });

  async function refresh() {
    grid.textContent = '';
    const all = (await getAll('albums')).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    if (!all.length) {
      grid.append(h('div', { class: 'empty-state', style: 'grid-column:1/-1;' },
        h('span', { class: 'big' }, '🖼️'),
        h('p', {}, 'Noch keine Alben. Beim Behalten eines Fotos kannst du eins anlegen – oder hier eines der Vorschläge:')
      ));
    }
    for (const a of all) {
      const photos = await getAllByIndex('photos', 'albumId', a.id);
      const cover = photos.find((p) => p.thumb) || photos[0] || null;
      const img = h('img', { alt: a.name, loading: 'lazy' });
      if (cover) ensureThumb(cover).then((t) => { img.src = objectUrl(t); }).catch(() => {});
      grid.append(h('button', {
        class: 'album-card',
        onclick: () => { location.hash = `#/album/${a.id}`; }
      },
        img,
        h('div', { class: 'album-meta' },
          h('div', { class: 'album-name' }, `${a.icon || '🖼️'} ${a.name}`),
          h('div', { class: 'muted small' }, `${photos.length} Fotos`)
        )
      ));
    }
  }

  const sugWrap = h('div', { class: 'row wrap' },
    SUGGESTIONS.map((s, i) => h('button', {
      class: 'chip',
      onclick: async () => {
        const exists = (await getAll('albums')).find((a) => a.name === s);
        if (exists) { toast(`Album „${s}“ gibt es schon`); return; }
        await put('albums', { id: crypto.randomUUID(), name: s, icon: SUGGESTION_ICONS[i], createdAt: Date.now() });
        toast(`Album „${s}“ angelegt`);
        refresh();
      }
    }, `${SUGGESTION_ICONS[i]} ${s}`))
  );

  root.append(
    h('h1', {}, 'Alben 🖼️'),
    h('div', { class: 'card' },
      h('h2', { style: 'margin-top:0;' }, 'Ereignis-Alben (Vorschläge)'),
      sugWrap,
      h('div', { class: 'row', style: 'margin-top:12px;' },
        newName,
        h('button', {
          class: 'btn',
          onclick: async () => {
            const name = newName.value.trim();
            if (!name) return;
            await put('albums', { id: crypto.randomUUID(), name, icon: '🖼️', createdAt: Date.now() });
            newName.value = '';
            toast(`Album „${name}“ angelegt`);
            refresh();
          }
        }, 'Anlegen')
      )
    ),
    h('h2', {}, 'Deine Alben'),
    grid
  );

  await refresh();
}

export async function renderAlbumDetail(root, albumId) {
  root.textContent = '';
  const album = await get('albums', albumId);
  if (!album) { location.hash = '#/albums'; return; }
  const photos = (await getAllByIndex('photos', 'albumId', albumId)).sort((a, b) => (b.decidedAt || 0) - (a.decidedAt || 0));
  const withGps = photos.filter((p) => p.exifGps);

  const grid = h('div', { class: 'grid-thumbs' });
  for (const p of photos) {
    const img = h('img', { loading: 'lazy', alt: p.name, onclick: () => openPhoto(p, photos) });
    ensureThumb(p).then((t) => { img.src = objectUrl(t); }).catch(() => {});
    grid.append(img);
  }
  if (!photos.length) grid.append(h('div', { class: 'ph-empty', style: 'grid-column:1/-1;' }, '🕳️'));

  root.append(
    h('div', { class: 'row between' },
      h('h1', {}, `${album.icon || '🖼️'} ${album.name}`),
      h('button', { class: 'btn ghost small', onclick: () => { location.hash = '#/albums'; } }, '← Zurück')
    ),
    h('p', { class: 'dim' }, `${photos.length} Fotos${withGps.length ? ` · ${withGps.length} mit GPS` : ''}`),
    withGps.length ? h('button', { class: 'btn secondary small', onclick: () => { location.hash = '#/map'; } }, '🗺️ Auf der Karte ansehen') : null,
    h('div', { class: 'row', style: 'margin:10px 0;' },
      h('button', {
        class: 'btn bad small',
        onclick: async () => {
          if (await confirmDialog(`Album „${album.name}“ wirklich löschen? Die Fotos bleiben erhalten (Status „behalten“ ohne Album).`)) {
            await del('albums', albumId);
            for (const p of photos) { p.albumId = null; await put('photos', p); }
            location.hash = '#/albums';
          }
        }
      }, 'Album löschen')
    ),
    grid
  );
}

function openPhoto(p, all) {
  const i = all.findIndex((x) => x.id === p.id);
  const nav = (dir) => {
    const next = all[(i + dir + all.length) % all.length];
    closeLightbox();
    openPhoto(next, all);
  };
  openLightbox({
    imgSrc: p.thumb ? objectUrl(p.thumb) : null,
    meta: `${p.name}<br>${fmtDate(p.dateTaken || p.addedAt)}${p.exifGps ? ' · 📍 ' + formatGps(p.exifGps) : ''}`,
    actions: [
      h('button', { class: 'btn ghost small', onclick: () => nav(-1) }, '←'),
      h('button', {
        class: 'btn secondary small',
        onclick: async () => {
          p.albumId = null;
          await put('photos', p);
          closeLightbox();
          toast('Aus dem Album entfernt');
          location.hash = '#/albums';
        }
      }, 'Aus Album entfernen'),
      h('button', {
        class: 'btn bad small',
        onclick: async () => {
          if (await confirmDialog(`${p.name} wirklich in den Papierkorb verschieben?`)) {
            p.status = 'deleted';
            await put('photos', p);
            closeLightbox();
            location.hash = '#/albums';
          }
        }
      }, '🗑️ Löschen'),
      h('button', { class: 'btn ghost small', onclick: () => nav(1) }, '→'),
      h('button', { class: 'btn small', onclick: closeLightbox }, 'Schließen')
    ]
  });
}
