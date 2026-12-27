// Membaca jalur dari GPX atau GeoJSON buatan aplikasi lain
import { jarak } from './hitung.js';
export function bacaJalur(teks, namaBerkas) {
  let nama = namaBerkas.replace(/\.\w+$/, ''), garis = [], pos = [];
  const sah = p => Number.isFinite(p[0]) && Number.isFinite(p[1]) && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90;
  if (teks.trimStart().startsWith('{')) {
    const j = JSON.parse(teks);
    for (const f of j.features ?? [j]) {
      const g = f.geometry, n = f.properties?.nama ?? f.properties?.name;
      if (g?.type === 'Point') pos.push({ nama: String(n ?? ''), p: g.coordinates.slice(0, 2).map(Number) });
      else if (g && !garis.length && /LineString$/.test(g.type)) { garis = (g.type === 'LineString' ? g.coordinates : g.coordinates.flat()).map(c => [+c[0], +c[1]]); nama = n ?? nama; }
    }
  } else {
    const d = new DOMParser().parseFromString(teks, 'text/xml'); if (d.querySelector('parsererror')) throw new Error('Berkas rusak');
    const semua = (e, t) => [...e.getElementsByTagNameNS('*', t)], ll = e => [parseFloat(e.getAttribute('lon')), parseFloat(e.getAttribute('lat'))], anak = (e, t) => [...e.children].find(c => c.localName === t)?.textContent.trim();
    const jalur = semua(d, 'trk')[0] ?? semua(d, 'rte')[0];
    if (jalur) { garis = [...semua(jalur, 'trkpt'), ...semua(jalur, 'rtept')].map(ll); nama = anak(jalur, 'name') || nama; }
    pos = semua(d, 'wpt').map(e => ({ nama: anak(e, 'name') || '', p: ll(e) }));
  }
  garis = garis.filter(sah); pos = pos.filter(q => sah(q.p));
  if (garis.length < 2) throw new Error('Tidak ada jalur di berkas ini');
  return { nama: String(nama).slice(0, 80), ...potongPerPos(garis, pos) };
}
// Memecah jalur menjadi etape antar pos, urut sepanjang jalur
export function potongPerPos(garis, pos) {
  const t = pos.map(q => { let m = Infinity, i = 0; garis.forEach((g, k) => { const d = jarak(q.p, g); if (d < m) { m = d; i = k; } }); return { ...q, i, m }; }).filter(q => q.m < 300).sort((a, b) => a.i - b.i);
  const akhir = garis.length - 1;
  if (!t.length || jarak(garis[0], garis[t[0].i]) > 100) t.unshift({ nama: 'Awal jalur', p: garis[0], i: 0 }); else t[0].i = 0;
  if (t.length < 2 || jarak(garis[akhir], garis[t.at(-1).i]) > 100) t.push({ nama: 'Akhir jalur', p: garis[akhir], i: akhir }); else t.at(-1).i = akhir;
  const etape = []; for (let k = 1; k < t.length; k++) { const g = garis.slice(t[k - 1].i, t[k].i + 1); if (g.length < 2) g.push(t[k].p); let d = 0; for (let i = 1; i < g.length; i++) d += jarak(g[i - 1], g[i]); etape.push({ garis: g, jarak: d }); }
  return { pos: t.map((q, k) => ({ nama: q.nama || `Pos ${k}`, p: q.p })), etape };
}
