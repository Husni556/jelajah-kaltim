// Fungsi hitungan dan format, tanpa ketergantungan ke tampilan
const R = 6371008.8, rad = Math.PI / 180;
export function jarak(a, b) {
  const p = Math.sin((b[1] - a[1]) * rad / 2), l = Math.sin((b[0] - a[0]) * rad / 2);
  return 2 * R * Math.asin(Math.sqrt(p * p + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * l * l));
}
export function arah(a, b) {
  const y = Math.sin((b[0] - a[0]) * rad) * Math.cos(b[1] * rad);
  const x = Math.cos(a[1] * rad) * Math.sin(b[1] * rad) - Math.sin(a[1] * rad) * Math.cos(b[1] * rad) * Math.cos((b[0] - a[0]) * rad);
  return (Math.atan2(y, x) / rad + 360) % 360;
}
const MATA = ['utara', 'timur laut', 'timur', 'tenggara', 'selatan', 'barat daya', 'barat', 'barat laut'];
export const mataAngin = d => MATA[Math.round(d / 45) % 8];

const angka = (n, d = 0) => n.toLocaleString('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d });
export const fJarak = m => m < 995 ? `${Math.round(m / 5) * 5} m` : m < 99500 ? `${angka(m / 1000, 1)} km` : `${angka(m / 1000)} km`;
export const fDurasi = d => { const m = Math.max(1, Math.round(d / 60)); return m < 60 ? `${m} mnt` : `${Math.floor(m / 60)} jam${m % 60 ? ` ${m % 60} mnt` : ''}`; };
export const fJam = d => { d = Math.floor(d); return [Math.floor(d / 3600), Math.floor(d / 60) % 60, d % 60].map((v, i) => i ? String(v).padStart(2, '0') : v).join(':'); };
export const fTgl = t => new Date(t).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
export const fKoord = p => `${p[1].toFixed(5)}, ${p[0].toFixed(5)}`;

// Naik-turun kumulatif; beda di bawah 8 m dianggap derau data ketinggian
export function tanjakan(h) {
  let naik = 0, turun = 0, acuan = null;
  for (const v of h) {
    if (v == null) continue;
    if (acuan == null) { acuan = v; continue; }
    if (v - acuan >= 8) { naik += v - acuan; acuan = v; } else if (acuan - v >= 8) { turun += acuan - v; acuan = v; }
  }
  return { naik, turun };
}

// Titik jejak: [lon, lat, tinggi, waktu, akurasi, putus]. putus = 1 bila GPS sempat berhenti sebelum titik ini.
export function statistik(t) {
  let j = 0, gerak = 0, putus = 0, cepat = 0;
  for (let i = 1; i < t.length; i++) {
    const d = jarak(t[i - 1], t[i]), s = (t[i][3] - t[i - 1][3]) / 1000;
    j += d;
    if (t[i][5]) { putus++; continue; }
    if (s > 0 && d / s > 0.3) { gerak += s; if (s >= 2) cepat = Math.max(cepat, d / s); }
  }
  return { jarak: j, gerak, putus, cepat, total: t.length ? (t.at(-1)[3] - t[0][3]) / 1000 : 0, ...tanjakan(t.map(p => p[2])) };
}

// Titik terdekat pada garis: { jauh, sisa } dengan sisa = jarak dari situ ke ujung garis
export function posisiDiGaris(p, g) {
  const kx = Math.cos(p[1] * rad) * 111320, ky = 110574;
  let min = Infinity, idx = 0, t0 = 0;
  for (let i = 0; i < g.length - 1; i++) {
    const ax = (g[i][0] - p[0]) * kx, ay = (g[i][1] - p[1]) * ky, bx = (g[i + 1][0] - p[0]) * kx, by = (g[i + 1][1] - p[1]) * ky;
    const dx = bx - ax, dy = by - ay, q = dx * dx + dy * dy, t = q ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / q)) : 0;
    const d = Math.hypot(ax + t * dx, ay + t * dy);
    if (d < min) { min = d; idx = i; t0 = t; }
  }
  let sisa = g.length > 1 ? jarak(g[idx], g[idx + 1]) * (1 - t0) : 0;
  for (let i = idx + 1; i < g.length - 1; i++) sisa += jarak(g[i], g[i + 1]);
  return { jauh: min, sisa };
}
export function sepanjang(g, n) { // n titik berjarak sama di sepanjang garis
  const k = [0]; for (let i = 1; i < g.length; i++) k.push(k[i - 1] + jarak(g[i - 1], g[i]));
  const total = k.at(-1), o = []; let i = 1;
  for (let a = 0; a < n; a++) {
    const d = total * a / (n - 1); while (i < g.length - 1 && k[i] < d) i++;
    const f = k[i] > k[i - 1] ? (d - k[i - 1]) / (k[i] - k[i - 1]) : 0;
    o.push([g[i - 1][0] + (g[i][0] - g[i - 1][0]) * f, g[i - 1][1] + (g[i][1] - g[i - 1][1]) * f]);
  }
  return o;
}

const xml = s => String(s ?? '').replace(/[<>&"']/g, c => `&#${c.charCodeAt(0)};`);
export function keGpx(jejak, titik) {
  const iso = t => new Date(t).toISOString();
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Jelajah Kaltim" xmlns="http://www.topografix.com/GPX/1/1">
${titik.map(t => `<wpt lat="${t.lat}" lon="${t.lon}">${t.t ? `<time>${iso(t.t)}</time>` : ''}<name>${xml(t.nama)}</name>${t.catatan ? `<desc>${xml(t.catatan)}</desc>` : ''}</wpt>`).join('\n')}
${jejak.map(j => {
    const seg = [[]]; for (const p of j.titik) { if (p[5]) seg.push([]); seg.at(-1).push(p); }
    return `<trk><name>${xml(j.nama)}</name>${seg.map(s => `<trkseg>${s.map(p => `<trkpt lat="${p[1]}" lon="${p[0]}">${p[2] == null ? '' : `<ele>${p[2]}</ele>`}${p[3] ? `<time>${iso(p[3])}</time>` : ''}</trkpt>`).join('')}</trkseg>`).join('')}</trk>`;
  }).join('\n')}
</gpx>`;
}
export function keGeojson(jejak, titik) {
  const f = (g, p) => ({ type: 'Feature', properties: p, geometry: g });
  return JSON.stringify({ type: 'FeatureCollection', features: [
    ...titik.map(t => f({ type: 'Point', coordinates: [t.lon, t.lat] }, { nama: t.nama, catatan: t.catatan, tinggi_m: t.tinggi, waktu: new Date(t.t).toISOString() })),
    ...jejak.filter(j => j.titik.length > 1).map(j => f({ type: 'LineString', coordinates: j.titik.map(p => [p[0], p[1]]) }, { nama: j.nama, mulai: new Date(j.mulai).toISOString(), jarak_m: Math.round(statistik(j.titik).jarak) }))] });
}
