import { h, todayKey, fmtDate, clamp } from '../util.js';
import { buildQueue, dayProgress, registerDecision, undoLastDecision, allSettings } from '../queue.js';
import { get, getAll, put } from '../db.js';
import { ensureThumb } from '../sources.js';
import { objectUrl, formatGps } from '../media.js';
import { openSheet, closeSheet } from '../ui.js';
import { toast, notifyDayCompleted, messageFor } from '../notify.js';
import { scheduleSync } from '../sync.js';
import { computeStreaks } from '../streak.js';

const SWIPE_THRESHOLD = 90;

export async function renderReview(root) {
  root.textContent = '';
  const key = todayKey();
  const settings = await allSettings();
  let queue = await buildQueue(key);
  let idx = 0;
  let { decided, quota, done } = await dayProgress(key);

  const stage = h('div', { id: 'swipe-stage' });
  const progressBar = h('div', { class: 'progress' }, h('div', { style: 'width:0%' }));
  const progressLabel = h('div', { class: 'dim small', style: 'text-align:center;margin:6px 0 0;' }, '');

  function updateProgress() {
    const pct = quota > 0 ? Math.min(100, Math.round((decided / quota) * 100)) : 100;
    progressBar.firstChild.style.width = `${pct}%`;
    progressLabel.textContent = done
      ? `Geschafft! ${decided}/${quota} erledigt ✅`
      : `Heute: ${decided} / ${quota} aussortiert`;
    const badge = document.getElementById('nav-badge');
    if (badge) {
      const remaining = Math.max(0, quota - decided);
      badge.hidden = remaining === 0;
      badge.textContent = String(remaining);
    }
  }

  function current() { return queue[idx] || null; }

  function cardEl(photo, depth) {
    const card = h('div', { class: 'swipe-card', style: `z-index:${10 - depth};transform:scale(${1 - depth * 0.05}) translateY(${depth * 10}px);` });
    const img = h('img', { alt: photo.name, draggable: 'false' });
    card.append(
      h('div', { class: 'swipe-stamp keep' }, 'Behalten'),
      h('div', { class: 'swipe-stamp del' }, 'Löschen'),
      img,
      h('div', { class: 'swipe-meta' },
        h('div', { class: 'grow', style: 'min-width:0;' },
          h('div', { style: 'font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;' }, photo.name),
          h('div', { class: 'muted small' }, `${fmtDate(photo.dateTaken || photo.addedAt)}${photo.exifGps ? ' · 📍 ' + formatGps(photo.exifGps) : ''}`)
        )
      )
    );
    ensureThumb(photo).then((t) => { img.src = objectUrl(t); }).catch(() => {});
    if (depth === 0) bindSwipe(card, photo);
    return card;
  }

  function renderStack() {
    stage.textContent = '';
    const slice = queue.slice(idx, idx + 3);
    slice.forEach((p, i) => stage.append(cardEl(p, i)));
    if (!slice.length) renderEmpty();
    updateProgress();
  }

  function renderEmpty() {
    const empty = done
      ? h('div', { class: 'empty-state', style: 'position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;' },
          h('span', { class: 'big' }, '🎉'),
          h('strong', {}, 'Tagesration erledigt!'),
          h('p', { class: 'dim' }, `${decided}/${quota} Fotos aussortiert. ${messageFor('done')}`),
          h('button', { class: 'btn', onclick: () => { location.hash = '#/'; } }, 'Zur Übersicht')
        )
      : h('div', { class: 'empty-state', style: 'position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;' },
          h('span', { class: 'big' }, '📭'),
          h('strong', {}, 'Nichts zu swipen'),
          h('p', { class: 'dim' }, (quota - decided) > 0
            ? `Es sind noch ${quota - decided} Fotos der Ration offen, aber alle vorhandenen Fotos sind schon entschieden. Importiere/synce weitere Fotos oder erhöhe den Prozentsatz in den Einstellungen.`
            : 'Verbinde zuerst eine Quelle (lokaler Ordner, Import oder pCloud) oder warte auf neue Fotos.'),
          h('button', { class: 'btn', onclick: () => { location.hash = '#/sources'; } }, 'Zu den Quellen'),
          h('button', { class: 'btn ghost', style: 'margin-top:8px;', onclick: () => { location.hash = '#/settings'; } }, 'Einstellungen (Prozentsatz)')
        );
    stage.append(empty);
  }

  function bindSwipe(card, photo) {
    let startX = 0, startY = 0, dx = 0, dy = 0, active = false;
    const keepStamp = card.querySelector('.keep');
    const delStamp = card.querySelector('.del');
    card.addEventListener('pointerdown', (e) => {
      active = true; startX = e.clientX; startY = e.clientY; dx = 0; dy = 0;
      card.setPointerCapture(e.pointerId);
    });
    card.addEventListener('pointermove', (e) => {
      if (!active) return;
      dx = e.clientX - startX; dy = e.clientY - startY;
      card.style.transform = `translate(${dx}px, ${dy}px) rotate(${dx / 12}deg)`;
      keepStamp.style.opacity = clamp(dx / SWIPE_THRESHOLD, 0, 1);
      delStamp.style.opacity = clamp(-dx / SWIPE_THRESHOLD, 0, 1);
    });
    const finish = (commit) => {
      active = false;
      if (commit === 'kept') decideKeep(photo);
      else if (commit === 'deleted') decideDelete(photo);
      else {
        card.style.transition = 'transform .25s';
        card.style.transform = '';
        keepStamp.style.opacity = 0;
        delStamp.style.opacity = 0;
        setTimeout(() => { card.style.transition = ''; }, 260);
      }
    };
    card.addEventListener('pointerup', () => {
      if (!active) return;
      if (dx > SWIPE_THRESHOLD) finish('kept');
      else if (dx < -SWIPE_THRESHOLD) finish('deleted');
      else finish(null);
    });
    card.addEventListener('pointercancel', () => { if (active) finish(null); });
  }

  async function afterDecision(result) {
    decided = result.totals.decided;
    quota = result.totals.quota;
    done = result.totals.done;
    scheduleSync();
    updateProgress();
    if (result.completedNow) {
      const streak = await computeStreaks();
      toast(messageFor('done'), 4000);
      notifyDayCompleted(streak.current);
      if (navigator.vibrate) navigator.vibrate([60, 40, 60]);
    }
    queue = await buildQueue(key);
    if (idx >= queue.length) idx = Math.max(0, queue.length - 1);
    renderStack();
  }

  function decideDelete(photo) {
    registerDecision(photo.id, 'deleted').then((r) => {
      if (navigator.vibrate) navigator.vibrate(30);
      toast(`🗑️ ${photo.name} gelöscht (Papierkorb zum Rückgängig machen)`);
      afterDecision(r);
    });
  }

  function decideKeep(photo) {
    openAlbumSheet(async (albumId) => {
      const r = await registerDecision(photo.id, 'kept', albumId);
      if (navigator.vibrate) navigator.vibrate(20);
      const album = albumId ? await get('albums', albumId) : null;
      toast(`✅ Behalten${album ? ` → ${album.name}` : ''}`);
      afterDecision(r);
    });
  }

  async function openAlbumSheet(onPick) {
    const albums = (await getAll('albums')).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    let selected = settings.defaultAlbumId || '';
    const list = h('div', { class: 'row wrap', style: 'gap:8px;' });
    const chips = [];
    function addChip(id, label) {
      const c = h('button', {
        class: 'chip' + (selected === id ? ' on' : ''),
        onclick: () => {
          selected = id;
          chips.forEach((x) => x.classList.toggle('on', x.dataset.id === id));
        }
      }, label);
      c.dataset.id = id;
      chips.push(c);
      list.append(c);
    }
    addChip('', 'Ohne Album');
    for (const a of albums) addChip(a.id, `${a.icon || '🖼️'} ${a.name}`);
    const nameInput = h('input', { type: 'text', placeholder: 'Neues Album z. B. „Urlaub 2026“', maxlength: '60' });
    const content = h('div', {},
      h('h3', {}, 'Behalten – wohin damit?'),
      list,
      h('div', { class: 'row', style: 'margin-top:12px;' },
        nameInput,
        h('button', {
          class: 'btn secondary small',
          onclick: async () => {
            const name = nameInput.value.trim();
            if (!name) return;
            const album = { id: crypto.randomUUID(), name, icon: '🖼️', createdAt: Date.now() };
            await put('albums', album);
            closeSheet();
            onPick(album.id);
          }
        }, 'Neu anlegen')
      ),
      h('div', { class: 'row', style: 'justify-content:flex-end;margin-top:14px;' },
        h('button', { class: 'btn ghost', onclick: () => closeSheet() }, 'Abbrechen'),
        h('button', { class: 'btn good', onclick: () => { closeSheet(); onPick(selected || null); } }, 'Übernehmen')
      )
    );
    openSheet(content);
  }

  async function undo() {
    const last = await undoLastDecision(key);
    if (!last) { toast('Nichts zum Rückgängigmachen'); return; }
    queue = await buildQueue(key);
    idx = Math.max(0, queue.findIndex((p) => p.id === last.id));
    if (idx < 0) idx = 0;
    const p = await dayProgress(key);
    decided = p.decided; quota = p.quota; done = p.done;
    scheduleSync();
    renderStack();
    toast(`↩️ ${last.name} zurückgelegt`);
  }

  root.append(
    h('h1', {}, 'Sortieren 👉'),
    progressBar,
    progressLabel,
    stage,
    h('div', { class: 'swipe-actions' },
      h('button', { class: 'btn bad', title: 'Löschen', onclick: () => { const c = current(); if (c) decideDelete(c); } }, '🗑️'),
      h('button', { class: 'btn ghost', title: 'Rückgängig', onclick: undo }, '↩️'),
      h('button', { class: 'btn good', title: 'Behalten', onclick: () => { const c = current(); if (c) decideKeep(c); } }, '❤️')
    ),
    h('p', { class: 'muted small', style: 'text-align:center;margin-top:10px;' }, 'Swipe nach rechts = behalten (Album wählen), nach links = löschen.')
  );

  renderStack();
}
