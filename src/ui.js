import { $, h } from './util.js';

export function openSheet(content) {
  const root = $('#sheet-root');
  closeSheet();
  const backdrop = h('div', { class: 'sheet-backdrop', onclick: (e) => { if (e.target === backdrop) closeSheet(); } },
    h('div', { class: 'sheet', role: 'dialog' }, content)
  );
  root.append(backdrop);
  return backdrop;
}

export function closeSheet() {
  const root = $('#sheet-root');
  if (root) root.textContent = '';
}

export function openLightbox({ imgSrc, meta, actions }) {
  const backdrop = h('div', {
    class: 'lightbox-backdrop',
    onclick: (e) => { if (e.target === backdrop) closeLightbox(); }
  },
    imgSrc ? h('img', { src: imgSrc, alt: '' }) : h('div', { class: 'big' }, '🖼️'),
    meta ? h('div', { class: 'lightbox-meta', html: meta }) : null,
    h('div', { class: 'lightbox-actions' }, actions)
  );
  document.body.append(backdrop);
  return backdrop;
}

export function closeLightbox() {
  $$('.lightbox-backdrop').forEach((el) => el.remove());
}

export function confirmDialog(text) {
  return new Promise((resolve) => {
    const content = h('div', {},
      h('h3', {}, 'Bitte bestätigen'),
      h('p', { class: 'dim' }, text),
      h('div', { class: 'row', style: 'justify-content:flex-end;margin-top:12px;' },
        h('button', { class: 'btn ghost', onclick: () => { closeSheet(); resolve(false); } }, 'Abbrechen'),
        h('button', { class: 'btn bad', onclick: () => { closeSheet(); resolve(true); } }, 'Bestätigen')
      )
    );
    openSheet(content);
  });
}

export function progressDialog(title) {
  const bar = h('div', { class: 'progress' }, h('div', { style: 'width:0%' }));
  const label = h('p', { class: 'dim small', style: 'text-align:center;' }, '');
  openSheet(h('div', {}, h('h3', {}, title), bar, label));
  return {
    update(done, total) {
      const pct = total ? Math.round((done / total) * 100) : 0;
      bar.firstChild.style.width = `${pct}%`;
      label.textContent = total ? `${done} / ${total}` : `${done}`;
    },
    close: closeSheet
  };
}
