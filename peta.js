// Peta dasar: ubin vektor, ketinggian, kontur, dan gaya tampilan. Semuanya dibaca dari berkas lokal.
import * as maplibregl from './lib/maplibre-gl.mjs';
import { IKON } from './ikon.js';
import { dariPaket } from './simpan.js';
const { PMTiles } = window.pmtiles, kontur = window.mlcontour;
export { maplibregl };
export function aturSatelit(peta, ya) {
  peta.setLayoutProperty('satelit', 'visibility', ya ? 'visible' : 'none');
  for (const l of ['lindung', 'air']) peta.setLayoutProperty(l, 'visibility', ya ? 'none' : 'visible');
  peta.setPaintProperty('relief', 'hillshade-exaggeration', ya ? .22 : RELIEF);
  peta.setPaintProperty('kontur', 'line-color', ya ? '#f3e3b8' : '#8a5f35');
}
const RELIEF = ['interpolate', ['linear'], ['zoom'], 5, .35, 11, .55];

// Membaca potongan berkas: dari paket offline bila ada, kalau tidak dari server (Range request)
class Sumber {
  constructor(url) { this.url = url; }
  getKey() { return this.url; }
  async getBytes(dari, panjang) {
    this.blob ??= await dariPaket(this.url);
    if (!this.blob) {
      if (this.penuh) this.blob = await this.penuh;
      else {
        const r = await fetch(this.url, { headers: { Range: `bytes=${dari}-${dari + panjang - 1}` } });
        if (r.status === 206) return { data: await r.arrayBuffer() };
        r.body?.cancel();
        // Server tidak melayani potongan: ambil sekali utuh, dipakai bersama semua ubin
        this.blob = await (this.penuh ??= fetch(this.url).then(q => { if (!q.ok) throw new Error('Peta gagal dibaca: ' + q.status); return q.blob(); }).catch(e => { this.penuh = null; throw e; }));
      }
    }
    return { data: await this.blob.slice(dari, dari + panjang).arrayBuffer() };
  }
}
const sDasar = new Sumber('data/peta.pmtiles'), sTinggi = new Sumber('data/ketinggian.pmtiles'), sSatelit = new Sumber('data/satelit.pmtiles');
const dasar = new PMTiles(sDasar), tinggi = new PMTiles(sTinggi), satelit = new PMTiles(sSatelit);
export const lepasPaket = () => { sDasar.blob = sTinggi.blob = sSatelit.blob = undefined; };

const datar = (async () => { // ubin laut datar untuk daerah tanpa data
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d'); x.fillStyle = 'rgb(128,0,0)'; x.fillRect(0, 0, 256, 256);
  return new Promise(ok => c.toBlob(ok, 'image/png'));
})();
const zxy = u => u.match(/(\d+)\/(\d+)\/(\d+)/).slice(1).map(Number);
maplibregl.addProtocol('dasar', async p => ({ data: (await dasar.getZxy(...zxy(p.url)))?.data ?? new ArrayBuffer(0) }));

const kosong = (async () => { const c = document.createElement('canvas'); c.width = c.height = 1; return new Promise(ok => c.toBlob(b => ok(b.arrayBuffer()), 'image/png')); })();
maplibregl.addProtocol('satelit', async p => ({ data: (await satelit.getZxy(...zxy(p.url)))?.data ?? (await kosong).slice(0) }));
const dem = new kontur.DemSource({ url: 'tinggi/{z}/{x}/{y}', encoding: 'terrarium', maxzoom: 11, worker: false, cacheSize: 60 });
dem.manager.getTile = async u => {
  const [z, x, y] = zxy(u), t = z >= 4 && await tinggi.getZxy(z, x, y);
  return { data: t ? new Blob([t.data], { type: 'image/webp' }) : await datar };
};
dem.setupMaplibre(maplibregl);

export async function tinggiDi(lon, lat, z = 11) {
  try {
    const n = 2 ** z, fx = (lon + 180) / 360 * n, fy = (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * n;
    const x = Math.floor(fx), y = Math.floor(fy), t = await dem.getDemTile(z, x, y);
    const w = t.width, px = (fx - x) * w - .5, py = (fy - y) * w - .5, q = v => Math.max(0, Math.min(w - 1, v));
    const i = Math.floor(px), j = Math.floor(py), a = px - i, b = py - j, g = (u, v) => t.data[q(v) * w + q(u)];
    return Math.round((g(i, j) * (1 - a) + g(i + 1, j) * a) * (1 - b) + (g(i, j + 1) * (1 - a) + g(i + 1, j + 1) * a) * b);
  } catch { return null; }
}

// ---------- Kategori ----------
export const KAT = {
  'Air terjun': ['fall', '#1273a8'], 'Pantai': ['palm', '#c77700'], 'Gunung/bukit': ['mountain', '#6b4e2e'], 'Gua': ['cave', '#574b63'],
  'Danau': ['waves', '#1273a8'], 'Pulau': ['island', '#0b7f86'], 'Kawasan alam': ['leaf', '#2d7a3a'], 'Taman': ['park', '#2d7a3a'],
  'Perkemahan': ['camp', '#2d7a3a'], 'Titik pandang': ['view', '#6b4e2e'], 'Budaya/sejarah': ['landmark', '#94294d'], 'Rekreasi': ['fun', '#94294d'],
  'SPBU/energi': ['fuel', '#b3261e'], 'Kesehatan': ['health', '#b3261e'], 'Penginapan': ['bed', '#4a4fa3'], 'Bank/ATM': ['bank', '#39616b'],
  'Pasar': ['market', '#39616b'], 'Transportasi': ['bus', '#39616b'], 'Keamanan': ['shield', '#2b3f73'], 'Ibadah': ['pray', '#39616b'],
  'Toilet umum': ['toilet', '#39616b'], 'Pemerintahan': ['gov', '#39616b'], 'Pendidikan': ['school', '#39616b'],
};
export const WISATA = Object.keys(KAT).slice(0, 12), FASILITAS = Object.keys(KAT).slice(12);
export const svg = (n, w = 22, warna = 'currentColor') => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="${warna}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IKON[n] ?? ''}</svg>`;

function gambarIkon(nama, warna) {
  const s = `<svg xmlns="http://www.w3.org/2000/svg" width="56" height="56" viewBox="0 0 28 28"><circle cx="14" cy="14" r="12.6" fill="${warna}" stroke="#fff" stroke-width="2"/><g transform="translate(6.8 6.8) scale(.6)" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${IKON[nama]}</g></svg>`;
  return new Promise((ok, no) => { const i = new Image(56, 56); i.onload = () => ok(i); i.onerror = no; i.src = 'data:image/svg+xml,' + encodeURIComponent(s); });
}

// ---------- Gaya ----------
const F = ['Barlow Semi Condensed', 'sans-serif'];
const kelas = (...p) => ['match', ['get', 'k'], ...p];
const lebar = m => ['interpolate', ['exponential', 1.5], ['zoom'], 5, kelas(1, 1.4 * m, 2, 1.1 * m, 3, .9 * m, .4 * m), 10, kelas(1, 3.2 * m, 2, 2.8 * m, 3, 2.4 * m, 4, 1.8 * m, 5, 1.3 * m, .7 * m), 14, kelas(1, 8 * m, 2, 7.5 * m, 3, 7 * m, 4, 6 * m, 5, 5 * m, 6, 3.2 * m, 2 * m), 18, kelas([1, 2, 3], 24 * m, [4, 5], 20 * m, 6, 13 * m, 7 * m)];
const KOSONG = { type: 'FeatureCollection', features: [] };
const lap = (id, type, sl, x) => ({ id, type, source: 'dasar', 'source-layer': sl, ...x });
const teks = (ukuran, warna, halo = '#f6f5ea') => [{ 'text-font': F, 'text-size': ukuran, 'text-max-width': 8 }, { 'text-color': warna, 'text-halo-color': halo, 'text-halo-width': 1.4 }];
function gaya() {
  const [tk, wk] = teks(['interpolate', ['linear'], ['zoom'], 5, kelas(1, 13, 2, 11, 10), 12, kelas(1, 22, 2, 18, 3, 14, 13)], '#1d2b27');
  const [ts, ws] = teks(12, '#1b6187', '#cfe4ea'), [tj, wj] = teks(12, '#4b453b', '#fff');
  return {
    version: 8,
    sources: {
      dasar: { type: 'vector', tiles: ['dasar://{z}/{x}/{y}'], minzoom: 4, maxzoom: 13, attribution: '© OpenStreetMap contributors, Overture Maps Foundation' },
      tinggi: { type: 'raster-dem', tiles: [dem.sharedDemProtocolUrl], encoding: 'terrarium', tileSize: 256, minzoom: 4, maxzoom: 11, attribution: 'Ketinggian: Mapzen/AWS Terrain Tiles' },
      satelit: { type: 'raster', tiles: ['satelit://{z}/{x}/{y}'], tileSize: 256, minzoom: 4, maxzoom: 10, attribution: 'Contains modified Copernicus data 2019 processed by Sentinel Hub' },
      medan: { type: 'raster-dem', tiles: [dem.sharedDemProtocolUrl], encoding: 'terrarium', tileSize: 256, minzoom: 4, maxzoom: 11 },
      kontur: { type: 'vector', maxzoom: 15, minzoom: 10, tiles: [dem.contourProtocolUrl({ thresholds: { 10: [200, 1000], 12: [100, 500], 13: [50, 250], 14: [25, 100] }, elevationKey: 'h', levelKey: 'l', contourLayer: 'kontur', overzoom: 1 })] },
      sekitar: { type: 'geojson', data: 'data/sekitar.json', tolerance: .2 },
      poi: { type: 'geojson', data: KOSONG }, rute: { type: 'geojson', data: KOSONG }, jejak: { type: 'geojson', data: KOSONG }, titik: { type: 'geojson', data: KOSONG }, pos: { type: 'geojson', data: KOSONG }, pilih: { type: 'geojson', data: KOSONG }, akurasi: { type: 'geojson', data: KOSONG },
    },
    sky: { 'sky-color': '#8fb9cc', 'horizon-color': '#e6ece4', 'fog-color': '#e6ece4', 'sky-horizon-blend': .6, 'horizon-fog-blend': .6, 'fog-ground-blend': .85 },
    layers: [
      { id: 'laut', type: 'background', paint: { 'background-color': '#a9cfdd' } },
      { id: 'darat-luar', type: 'fill', source: 'sekitar', filter: ['==', ['get', 'j'], 'darat'], paint: { 'fill-color': '#e9eddc' } },
      lap('darat', 'fill', 'darat', { paint: { 'fill-color': '#e9eddc' } }),
      { id: 'satelit', type: 'raster', source: 'satelit', layout: { visibility: 'none' }, paint: { 'raster-fade-duration': 0 } },
      { id: 'relief', type: 'hillshade', source: 'tinggi', paint: { 'hillshade-exaggeration': RELIEF, 'hillshade-shadow-color': '#4e6146', 'hillshade-highlight-color': '#fffdf0', 'hillshade-accent-color': '#7d9168' } },
      lap('lindung', 'fill', 'lindung', { paint: { 'fill-color': '#4f9a57', 'fill-opacity': .14 } }),
      lap('lindung-garis', 'line', 'lindung', { paint: { 'line-color': '#3e8447', 'line-width': 1.2, 'line-dasharray': [3, 2] } }),
      { id: 'kontur', type: 'line', source: 'kontur', 'source-layer': 'kontur', filter: ['>', ['get', 'h'], 0], paint: { 'line-color': '#8a5f35', 'line-opacity': ['match', ['get', 'l'], 1, .6, .32], 'line-width': ['match', ['get', 'l'], 1, 1.1, .6] } },
      lap('air', 'fill', 'air', { paint: { 'fill-color': '#8fc1d4' } }),
      lap('sungai', 'line', 'sungai', { layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#7db5cb', 'line-width': ['interpolate', ['exponential', 1.4], ['zoom'], 6, .5, 11, ['match', ['get', 'k'], 'river', 1.6, .8], 16, ['match', ['get', 'k'], 'river', 6, 2.5]] } }),
      { id: 'kontur-teks', type: 'symbol', source: 'kontur', 'source-layer': 'kontur', minzoom: 12, filter: ['all', ['==', ['get', 'l'], 1], ['>', ['get', 'h'], 0]], layout: { 'symbol-placement': 'line', 'text-field': ['concat', ['to-string', ['get', 'h']], ' m'], 'text-font': F, 'text-size': 11 }, paint: { 'text-color': '#7a5029', 'text-halo-color': '#f1f1e2', 'text-halo-width': 1.4 } },
      lap('setapak', 'line', 'jalan', { filter: ['>=', ['get', 'k'], 8], minzoom: 10, layout: { 'line-join': 'round' }, paint: { 'line-color': kelas(8, '#94682f', '#7b2f12'), 'line-width': ['interpolate', ['linear'], ['zoom'], 10, .9, 16, 3], 'line-dasharray': [2.5, 1.5] } }),
      lap('jalan-tepi', 'line', 'jalan', { filter: ['<', ['get', 'k'], 8], layout: { 'line-cap': 'round', 'line-join': 'round', 'line-sort-key': ['-', 9, ['get', 'k']] }, paint: { 'line-color': kelas(1, '#8c2f12', 2, '#a8501a', 3, '#a8691a', '#9b9a8a'), 'line-width': lebar(1.45), 'line-opacity': ['interpolate', ['linear'], ['zoom'], 8, 0, 10, 1] } }),
      lap('jalan', 'line', 'jalan', { filter: ['<', ['get', 'k'], 8], layout: { 'line-cap': 'round', 'line-join': 'round', 'line-sort-key': ['-', 9, ['get', 'k']] }, paint: { 'line-color': ['interpolate', ['linear'], ['zoom'], 8, kelas(1, '#c8431b', 2, '#dc7a2c', 3, '#dc9a35', 4, '#b99a55', '#a9a48d'), 11, kelas(1, '#e2562a', 2, '#f3994a', 3, '#f7c05c', 4, '#fbe08c', '#ffffff')], 'line-width': lebar(1) } }),
      lap('batas', 'line', 'batas', { paint: { 'line-color': '#7c3f73', 'line-opacity': .65, 'line-width': ['interpolate', ['linear'], ['zoom'], 5, .8, 12, 2], 'line-dasharray': [4, 2, 1, 2] } }),
      { id: 'luar', type: 'fill', source: 'sekitar', filter: ['==', ['get', 'j'], 'luar'], paint: { 'fill-color': '#bcd5dc', 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 6.5, 1, 9, .6], 'fill-antialias': false } },
      { id: 'darat-luar2', type: 'fill', source: 'sekitar', maxzoom: 9, filter: ['==', ['get', 'j'], 'darat2'], paint: { 'fill-color': '#dfe4dc', 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 6.5, 1, 9, 0], 'fill-antialias': false } },
      { id: 'akurasi', type: 'fill', source: 'akurasi', paint: { 'fill-color': '#1668d6', 'fill-opacity': .13 } },
      { id: 'rute-tepi', type: 'line', source: 'rute', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#fff', 'line-width': 9 } },
      { id: 'rute', type: 'line', source: 'rute', filter: ['!=', ['get', 'j'], 'sambung'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#1668d6', 'line-width': 5.5 } },
      { id: 'rute-sambung', type: 'line', source: 'rute', filter: ['==', ['get', 'j'], 'sambung'], paint: { 'line-color': '#1668d6', 'line-width': 3.5, 'line-dasharray': [1, 1.4] } },
      { id: 'jejak-tepi', type: 'line', source: 'jejak', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#fff', 'line-width': 7 } },
      { id: 'jejak', type: 'line', source: 'jejak', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#c2185b', 'line-width': 4 } },
      lap('sungai-nama', 'symbol', 'sungai', { minzoom: 9, filter: ['has', 'n'], layout: { ...ts, 'symbol-placement': 'line', 'text-field': ['get', 'n'], 'symbol-spacing': 400 }, paint: ws }),
      lap('jalan-nama', 'symbol', 'jalan', { minzoom: 13, filter: ['has', 'n'], layout: { ...tj, 'symbol-placement': 'line', 'text-field': ['get', 'n'], 'symbol-sort-key': ['get', 'k'] }, paint: wj }),
      lap('lindung-nama', 'symbol', 'lindung', { minzoom: 8, layout: { ...teks(12, '#2c6a35')[0], 'text-field': ['get', 'n'] }, paint: teks(12, '#2c6a35')[1] }),
      lap('kampung', 'symbol', 'kampung', { minzoom: 5, layout: { ...tk, 'text-field': ['get', 'n'], 'symbol-sort-key': ['get', 'k'], 'text-padding': 4 }, paint: wk }),
      { id: 'poi-bulat', type: 'circle', source: 'poi', paint: { 'circle-color': ['get', 'w'], 'circle-radius': ['interpolate', ['linear'], ['zoom'], 5, 2.4, 10, 4.5], 'circle-stroke-color': '#fff', 'circle-stroke-width': 1 } },
      { id: 'poi', type: 'symbol', source: 'poi', minzoom: 7, layout: { 'icon-image': ['get', 'i'], 'icon-size': ['interpolate', ['linear'], ['zoom'], 7, .72, 13, 1], 'icon-padding': 1, 'symbol-sort-key': ['get', 'u'], 'text-field': ['step', ['zoom'], '', 9, ['get', 'n']], 'text-font': F, 'text-size': 13, 'text-optional': true, 'text-variable-anchor': ['top', 'left', 'right'], 'text-radial-offset': 1.15, 'text-justify': 'auto', 'text-max-width': 9 }, paint: { 'text-color': ['get', 'w'], 'text-halo-color': '#fbfaf2', 'text-halo-width': 1.5 } },
      { id: 'titik', type: 'symbol', source: 'titik', layout: { 'icon-image': 'titik', 'icon-allow-overlap': true, 'text-field': ['get', 'n'], 'text-font': F, 'text-size': 13, 'text-offset': [0, 1.2], 'text-anchor': 'top', 'text-optional': true }, paint: { 'text-color': '#c2185b', 'text-halo-color': '#fff', 'text-halo-width': 1.5 } },
      lap('kabupaten', 'symbol', 'labelkab', { maxzoom: 8.5, layout: { 'text-font': F, 'text-field': ['get', 'n'], 'text-size': ['interpolate', ['linear'], ['zoom'], 5, 11, 8, 17], 'text-max-width': 7, 'text-padding': 0 }, paint: { 'text-color': '#7c3f73', 'text-halo-color': '#f6f5ea', 'text-halo-width': 1.6 } }),
      { id: 'pos-bulat', type: 'circle', source: 'pos', paint: { 'circle-radius': 13, 'circle-color': '#1668d6', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2.5 } },
      { id: 'pos', type: 'symbol', source: 'pos', layout: { 'text-field': ['get', 'no'], 'text-font': F, 'text-size': 15, 'text-allow-overlap': true }, paint: { 'text-color': '#fff' } },
      { id: 'pos-nama', type: 'symbol', source: 'pos', layout: { 'text-field': ['get', 'n'], 'text-font': F, 'text-size': 14, 'text-offset': [0, 1.2], 'text-anchor': 'top' }, paint: { 'text-color': '#0d418a', 'text-halo-color': '#fff', 'text-halo-width': 2 } },
      { id: 'pilih', type: 'circle', source: 'pilih', paint: { 'circle-radius': 19, 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': '#10251f', 'circle-stroke-width': 3 } },
    ],
  };
}
export const BATAS = [[113.83, -2.42], [119.04, 2.57]];
export async function buatPeta(wadah) {
  await Promise.all([500, 600, 700].map(w => document.fonts.load(`${w} 14px "Barlow Semi Condensed"`))).catch(() => {});
  const peta = new maplibregl.Map({ container: wadah, style: gaya(), bounds: BATAS, fitBoundsOptions: { padding: { top: 120, bottom: 90, left: 16, right: 16 } }, minZoom: 4.6, maxZoom: 18, maxBounds: [[108, -8], [125, 8]], maxPitch: 75, attributionControl: false, fadeDuration: 150 });
  peta.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-left');
  peta.addControl(new maplibregl.ScaleControl({ maxWidth: 90 }), 'bottom-left');
  peta.touchZoomRotate.enable();
  await new Promise(ok => peta.once('style.load', ok));
  for (const [i, w] of Object.values(KAT)) if (!peta.hasImage(i + w)) peta.addImage(i + w, await gambarIkon(i, w), { pixelRatio: 2 });
  wadah = document.getElementById(wadah); wadah.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show');
  wadah.querySelector('.maplibregl-ctrl-attrib')?.removeAttribute('open');
  peta.addImage('titik', await gambarIkon('pin', '#c2185b'), { pixelRatio: 2 });
  return peta;
}
