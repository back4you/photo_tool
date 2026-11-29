import { h, clamp } from './util.js';

const TILE_SIZE = 256;
const MAX_ZOOM = 18;
const MIN_ZOOM = 2;

function lonToX(lon, z) { return ((lon + 180) / 360) * TILE_SIZE * Math.pow(2, z); }
function latToY(lat, z) {
  const rad = (lat * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * TILE_SIZE * Math.pow(2, z);
}
function xToLon(x, z) { return (x / (TILE_SIZE * Math.pow(2, z))) * 360 - 180; }
function yToLat(y, z) {
  const n = Math.PI - (2 * Math.PI * y) / (TILE_SIZE * Math.pow(2, z));
  return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
}

export class MiniMap {
  constructor(container, points, { onSelect } = {}) {
    this.container = container;
    this.points = points;
    this.onSelect = onSelect || null;
    this.zoom = 2;
    this.center = { lat: 51.0, lon: 10.0 };
    if (points.length) {
      const lats = points.map((p) => p.lat);
      const lons = points.map((p) => p.lon);
      this.center = {
        lat: (Math.min(...lats) + Math.max(...lats)) / 2,
        lon: (Math.min(...lons) + Math.max(...lons)) / 2
      };
      const span = Math.max(Math.max(...lats) - Math.min(...lats), Math.max(...lons) - Math.min(...lons), 0.01);
      this.zoom = clamp(Math.floor(Math.log2(360 / (span * 1.6))), 2, 12);
    }
    this.canvas = h('div', { class: 'map-canvas' });
    this.tileLayer = h('div', { style: 'position:absolute;inset:0;' });
    this.markerLayer = h('div', { style: 'position:absolute;inset:0;' });
    this.popup = null;
    this.canvas.append(this.tileLayer, this.markerLayer);
    container.append(this.canvas);
    this.zoomCtl = h('div', { class: 'map-zoom' },
      h('button', { onclick: () => this.setZoom(this.zoom + 1), title: 'Vergrößern' }, '+'),
      h('button', { onclick: () => this.setZoom(this.zoom - 1), title: 'Verkleinern' }, '−')
    );
    container.append(this.zoomCtl);
    container.append(h('div', { class: 'map-attr' }, '© OpenStreetMap-Mitwirkende'));
    this.bindDrag();
    this.render();
  }

  project(lat, lon) {
    const x = lonToX(lon, this.zoom) - lonToX(this.center.lon, this.zoom) + this.container.clientWidth / 2;
    const y = latToY(lat, this.zoom) - latToY(this.center.lat, this.zoom) + this.container.clientHeight / 2;
    return { x, y };
  }

  setZoom(z) {
    this.zoom = clamp(z, MIN_ZOOM, MAX_ZOOM);
    this.render();
  }

  bindDrag() {
    let dragging = false, sx = 0, sy = 0, cx = 0, cy = 0;
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => {
      dragging = true; sx = e.clientX; sy = e.clientY;
      cx = lonToX(this.center.lon, this.zoom); cy = latToY(this.center.lat, this.zoom);
      c.setPointerCapture(e.pointerId);
      c.style.cursor = 'grabbing';
    });
    c.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const nx = cx + (e.clientX - sx);
      const ny = cy + (e.clientY - sy);
      this.center = { lon: xToLon(nx, this.zoom), lat: yToLat(ny, this.zoom) };
      this.render();
    });
    const end = () => { dragging = false; c.style.cursor = 'grab'; };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.setZoom(this.zoom + (e.deltaY < 0 ? 1 : -1));
    }, { passive: false });
  }

  render() {
    const w = this.container.clientWidth, hgt = this.container.clientHeight;
    this.tileLayer.textContent = '';
    const z = this.zoom;
    const cx = lonToX(this.center.lon, z), cy = latToY(this.center.lat, z);
    const x0 = Math.floor((cx - w / 2) / TILE_SIZE), x1 = Math.floor((cx + w / 2) / TILE_SIZE);
    const y0 = Math.floor((cy - hgt / 2) / TILE_SIZE), y1 = Math.floor((cy + hgt / 2) / TILE_SIZE);
    const n = Math.pow(2, z);
    for (let tx = x0; tx <= x1; tx++) {
      for (let ty = y0; ty <= y1; ty++) {
        if (ty < 0 || ty >= n) continue;
        const xx = ((tx % n) + n) % n;
        const img = h('img', {
          class: 'map-tile', draggable: 'false', loading: 'lazy',
          src: `https://tile.openstreetmap.org/${z}/${xx}/${ty}.png`,
          style: `left:${tx * TILE_SIZE - cx + w / 2}px;top:${ty * TILE_SIZE - cy + hgt / 2}px;width:${TILE_SIZE}px;height:${TILE_SIZE}px;`
        });
        img.onerror = () => img.remove();
        this.tileLayer.append(img);
      }
    }
    this.markerLayer.textContent = '';
    for (const p of this.points) {
      const { x, y } = this.project(p.lat, p.lon);
      if (x < -40 || y < -40 || x > w + 40 || y > hgt + 40) continue;
      const m = h('div', {
        class: 'map-marker' + (p.selected ? ' selected' : ''),
        style: `left:${x}px;top:${y}px;`,
        title: p.name || '',
        onclick: () => { this.select(p); }
      });
      if (p.thumbUrl) m.append(h('img', { src: p.thumbUrl, alt: '' }));
      this.markerLayer.append(m);
    }
  }

  select(p) {
    this.points.forEach((q) => { q.selected = q === p; });
    if (this.onSelect) this.onSelect(p);
    this.render();
  }

  showPopup(htmlEl) {
    this.hidePopup();
    this.popup = h('div', { class: 'map-popup' }, htmlEl);
    this.container.append(this.popup);
  }

  hidePopup() {
    if (this.popup) { this.popup.remove(); this.popup = null; }
  }
}
