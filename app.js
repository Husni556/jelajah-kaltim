import { maplibregl, buatPeta, aturSatelit, tinggiDi, lepasPaket, KAT, WISATA, FASILITAS, BATAS, svg } from './peta.js';
import * as S from './simpan.js';
import * as H from './hitung.js';
import { bacaJalur } from './impor.js';
import { bisaVideo, PerekamVideo } from './video.js';

const $ = id => document.getElementById(id);
const aman = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const fitur = (geometry, properties = {}) => ({ type: 'Feature', geometry, properties });
const kumpul = f => ({ type: 'FeatureCollection', features: f });
const garis = c => ({ type: 'LineString', coordinates: c });
let toastT;
function toast(t, lama = 3500) { $('toast').textContent = t; $('toast').classList.toggle('bawah', $('hal').hidden === false); $('toast').classList.add('ada'); clearTimeout(toastT); toastT = setTimeout(() => $('toast').classList.remove('ada'), lama); }

let peta, D = { titik: [], kampung: [] };        // D.titik: semua lokasi
let filter = null;                               // kategori yang tampil; null = semua wisata
let pos = null, ikut = false, pantau = null, penanda = null; // posisi GPS
let konsep = null, rencana = [];                 // rencana yang sedang disusun, dan semua rencana tersimpan
let terpilih = null, rute = null, rekam = null, titikku = [], simulasi = null, replay = null;
const sini = () => pos && [pos.lon, pos.lat];
const sinyalLama = () => pos && Date.now() - pos.t > 20000;

// ---------- Data ----------
async function muatData() {
  const j = await (await fetch('data/titik.json')).json();
  D.titik = j.titik.map(([n, k, jn, kb, x, y, o], i) => ({ id: 'p' + i, nama: n || j.jenis[jn], kat: j.kategori[k], jenis: j.jenis[jn], kab: j.kab[kb], p: [x, y], ragu: !!o }));
  D.kab = j.kab.slice().sort();
  const J = { 1: 'Kota', 2: 'Kota kecil', 3: 'Desa', 4: 'Kelurahan', 5: 'Dusun' };
  D.kampung = j.kampung.map(([n, k, x, y], i) => ({ id: 'k' + i, nama: n, kat: 'kampung', jenis: J[k], p: [x, y], u: k }));
  for (const d of [...D.titik, ...D.kampung]) d.kunci = d.nama.toLowerCase();
}
const lencana = (d, u = 36) => { const [i, w] = d.kat === 'kampung' ? ['rumah', '#55665f'] : KAT[d.kat] ?? ['pin', '#c2185b']; return `<span class="bulat" style="background:${w};flex:none;width:${u}px;height:${u}px">${svg(i, 20)}</span>`; };
const ket = d => [d.jenis, d.kab].filter(Boolean).join(', ');
function gambarPoi() {
  const f = D.titik.filter(d => filter ? d.kat === filter : WISATA.includes(d.kat));
  peta.getSource('poi').setData(kumpul(f.map(d => fitur({ type: 'Point', coordinates: d.p }, { id: d.id, n: d.nama, i: KAT[d.kat].join(''), w: KAT[d.kat][1], u: (d.kat === 'Taman' ? 6 : 0) + (d.ragu ? 3 : 0) }))));
}
function gambarChip() {
  $('chip').innerHTML = [[null, 'Semua wisata', 'jelajah'], ...[...WISATA, ...FASILITAS].map(k => [k, k, KAT[k][0]])]
    .map(([k, n, i]) => `<button data-k="${k ?? ''}" aria-pressed="${filter === k}">${svg(i, 18)}${n}</button>`).join('');
}
function cari(q) {
  q = q.trim().toLowerCase(); if (q.length < 2) return [];
  const kata = q.split(/\s+/), s = sini(), o = [];
  for (const d of [...titikku.map(dariTitik), ...D.kampung, ...D.titik]) {
    const teks = d.kunci ?? d.nama.toLowerCase(), semua = teks + ' ' + (d.jenis ?? '').toLowerCase() + ' ' + (d.kat ?? '').toLowerCase() + ' ' + (d.kab ?? '').toLowerCase();
    if (!kata.every(k => semua.includes(k))) continue;
    let n = teks === q ? 0 : teks.startsWith(q) ? 1 : teks.includes(q) ? 2 : 4;
    if (d.ragu) n += .7; if (d.kat === 'Taman') n += .5;
    n += d.kat === 'kampung' ? (d.u - 1) * .3 : WISATA.includes(d.kat) ? .4 : 1.5;
    if (s) n += Math.min(2, H.jarak(s, d.p) / 2e5);
    o.push([n, d]);
  }
  return o.sort((a, b) => a[0] - b[0]).slice(0, 30).map(x => x[1]);
}
const barisLokasi = d => `<button class="baris" data-id="${aman(d.id)}">${lencana(d)}<span><b>${aman(d.nama)}</b><small>${aman(ket(d))}</small></span>${sini() ? `<em>${H.fJarak(H.jarak(sini(), d.p))}</em>` : ''}</button>`;
const dariTitik = t => ({ id: t.id, nama: t.nama, kat: 'titikku', jenis: 'Titik saya', p: [t.lon, t.lat], catatan: t.catatan });
const temukan = id => D.titik.find(d => d.id === id) ?? D.kampung.find(d => d.id === id) ?? titikku.filter(t => t.id === id).map(dariTitik)[0];

// ---------- Lembar lokasi ----------
function tutupLembar() { terpilih = null; $('lembar').hidden = true; peta.getSource('pilih').setData(kumpul([])); tataTombol(); }
function tataTombol() {
  const t = $('lembar').hidden && $('panel-rekam').hidden;
  $('b-rekam').hidden = !!rekam || !$('lembar').hidden || !!replay;
  document.querySelector('.maplibregl-ctrl-bottom-left').style.visibility = t || innerWidth >= 760 ? '' : 'hidden';
  $('panel-rekam').hidden = !rekam || !$('lembar').hidden;
}
function terbang(p, z = 13) { peta.easeTo({ center: p, zoom: Math.max(peta.getZoom(), z), offset: innerWidth < 760 ? [0, -70] : [200, 0], duration: 900 }); }
async function buka(d, gerak = true) {
  keTab('peta'); berhentiReplay(); terpilih = d; ikut = false; tandaLokasi();
  peta.getSource('pilih').setData(kumpul([fitur({ type: 'Point', coordinates: d.p })]));
  if (gerak) terbang(d.p, d.kat === 'kampung' && d.u < 3 ? 11 : 13);
  const s = sini(), jauh = s && H.jarak(s, d.p);
  $('lembar').innerHTML = `<div class="kepala">${lencana(d, 42)}<div><h2>${aman(d.nama)}</h2><p>${aman(ket(d))}</p></div><button class="ikon" data-a="bagi" aria-label="Bagikan lokasi">${svg('bagi', 21)}</button><button class="ikon" data-a="tutup" aria-label="Tutup">${svg('x')}</button></div>
    ${d.catatan ? `<p style="margin-top:10px;white-space:pre-line">${aman(d.catatan)}</p>` : ''}
    <div class="fakta">${s ? `<div><b>${H.fJarak(jauh)}</b><small>garis lurus ke ${H.mataAngin(H.arah(s, d.p))}</small></div>` : ''}<div><b id="l-tinggi">…</b><small>ketinggian</small></div><div><b style="font-size:17px;line-height:24px">${H.fKoord(d.p)}</b><small>koordinat</small></div></div>
    ${d.ragu ? '<p class="catat">Letak titik ini berasal dari data unggahan pengguna internet dan belum tentu tepat. Cek dulu sebelum berangkat.</p>' : ''}
    <div class="aksi"><button class="btn biru" data-a="rute">${svg('rute', 20)}Rute</button>${d.kat === 'titikku' ? `<button class="btn merah" data-a="hapus-titik">${svg('hapus', 20)}Hapus</button>` : `<button class="btn" data-a="simpan-titik">${svg('tambah', 20)}Tandai</button>`}<button class="btn" data-a="ke-rencana">${svg('bendera', 20)}${konsep ? 'Jadikan pos' : 'Rencanakan'}</button></div><div class="foto" id="l-foto"></div>`;
  $('lembar').hidden = false; $('lembar').scrollTop = 0; tataTombol();
  const h = await tinggiDi(...d.p); if (terpilih === d && $('l-tinggi')) $('l-tinggi').textContent = h == null ? 'tidak ada' : `${h} mdpl`;
  if (d.kat === 'titikku') isiFoto($('l-foto'), (await S.semua('foto')).filter(f => f.titik === d.id));
}
function isiFoto(el, foto) { if (el) el.innerHTML = foto.map(f => `<a href="${URL.createObjectURL(f.blob)}" target="_blank" rel="noopener"><img alt="Foto ${H.fTgl(f.t)}" src="${URL.createObjectURL(f.blob)}"></a>`).join(''); }
async function bagikan(judul, p) {
  const isi = `${judul}\n${H.fKoord(p)}\nhttps://www.google.com/maps?q=${p[1].toFixed(6)},${p[0].toFixed(6)}`;
  try { if (navigator.share) await navigator.share({ title: judul, text: isi }); else { await navigator.clipboard.writeText(isi); toast('Koordinat disalin, tinggal tempel di WhatsApp'); } }
  catch (e) { if (e.name !== 'AbortError') toast(isi, 9000); }
}

// ---------- Rute ----------
let pekerja, tunggu = new Map(), noPesan = 0;
function minta(d, transfer = []) { return new Promise((ok, no) => { const id = ++noPesan; tunggu.set(id, [ok, no]); pekerja.postMessage({ id, ...d }, transfer); }); }
let siapRute;
function siapkanRute() {
  return siapRute ??= (async () => {
    // Di bingkai pratinjau (origin null) pekerja harus dimuat dari teksnya
    pekerja = new Worker(origin === 'null' ? 'data:text/javascript;charset=utf-8,' + encodeURIComponent(await (await fetch('rute-worker.js')).text()) : 'rute-worker.js');
    pekerja.onmessage = e => { const [ok, no] = tunggu.get(e.data.id); tunggu.delete(e.data.id); e.data.ok ? ok(e.data) : no(new Error(e.data.galat)); };
    const b = await S.dariPaket('data/jalan.bin') ?? await (async () => { const r = await fetch('data/jalan.bin'); if (!r.ok) throw new Error(r.status); return r.blob(); })();
    const buf = await b.arrayBuffer(); await minta({ buf }, [buf]);
  })().catch(e => { siapRute = null; throw e; });
}
let mode = 'mobil', asalManual = null;
const NAMA_MODE = { mobil: 'Mobil', motor: 'Motor', kaki: 'Jalan kaki' };
async function buatRute(tuju, asal = sini(), diam = false) {
  if (!asal) { pilihAsal(tuju); return; }
  if (!diam) $('lembar').innerHTML = `<div class="kepala"><div><h2>Ke ${aman(tuju.nama)}</h2><p>Menghitung rute di HP…</p></div></div>`;
  let r;
  try { await siapkanRute(); r = (await minta({ a: asal, b: tuju.p, mode })).rute; }
  catch (e) { console.error(e); toast('Data jalan belum ada di HP. Unduh dulu lewat tab Offline.'); buka(tuju, false); return; }
  if (!r) { toast('Tidak ada jalan yang tersambung ke titik ini'); buka(tuju, false); return; }
  const c = H.sepanjang(r.garis, 120), z = r.jarak > 3e5 ? 8 : r.jarak > 1e5 ? 9 : 10;
  r.tinggi = await Promise.all(c.map(p => tinggiDi(...p, z)));
  if (mode === 'kaki') r.waktu += H.tanjakan(r.tinggi).naik * 6; // tambahan 10 menit tiap naik 100 m
  rute = { ...r, tuju, asal, laju: r.jarak / r.waktu };
  peta.getSource('rute').setData(kumpul([fitur(garis(r.garis), { j: 'jalan' }), fitur(garis([asal, r.garis[0]]), { j: 'sambung' }), fitur(garis([r.garis.at(-1), tuju.p]), { j: 'sambung' })]));
  if (diam) return;
  set3d(false, false);
  const b = new maplibregl.LngLatBounds(); for (const p of [...r.garis, asal, tuju.p]) b.extend(p);
  peta.fitBounds(b, { padding: innerWidth < 760 ? { top: 130, bottom: 390, left: 40, right: 70 } : { left: 450, top: 90, right: 90, bottom: 60 }, pitch: 0, duration: 900 });
  lembarRute();
}
function pilihAsal(tuju) {
  $('lembar').hidden = false;
  $('lembar').innerHTML = `<div class="kepala"><div><h2>Berangkat dari mana?</h2><p>Lokasi GPS belum aktif.</p></div><button class="ikon" data-a="tutup" aria-label="Tutup">${svg('x')}</button></div><div class="aksi"><button class="btn biru" data-a="gps-rute">${svg('lokasi', 20)}Pakai lokasi saya</button></div><p style="margin:14px 0 6px;font-weight:600">Atau pilih kota:</p><div class="aksi" style="margin-top:0">${D.kampung.filter(k => k.u <= 1).map(k => `<button class="btn" data-asal="${k.id}">${aman(k.nama)}</button>`).join('')}</div>`;
  terpilih = tuju; tataTombol();
}
function profil(h, w = 340, t = 74) {
  const v = h.map(x => x ?? 0), a = Math.min(...v), b = Math.max(...v), r = Math.max(40, b - a);
  const p = v.map((y, i) => `${(i / (v.length - 1) * w).toFixed(1)},${(t - 18 - (y - a) / r * (t - 24)).toFixed(1)}`);
  return `<svg class="profil" viewBox="0 0 ${w} ${t}" preserveAspectRatio="none" role="img" aria-label="Profil ketinggian, terendah ${a} m, tertinggi ${b} m"><path d="M0,${t - 14}L${p.join('L')}L${w},${t - 14}Z" fill="#bfd9c5"/><path d="M${p.join('L')}" fill="none" stroke="#2f7d5b" stroke-width="2" vector-effect="non-scaling-stroke"/></svg><div style="display:flex;justify-content:space-between;color:var(--redup);font-size:14px;margin-top:-10px"><span>Terendah ${a} m</span><span>Tertinggi ${b} m</span></div>`;
}
function lembarRute() {
  const r = rute, jauh = Math.max(r.awalJauh, r.akhirJauh), t = H.tanjakan(r.tinggi);
  const buruk = ((r.kelas[8] ?? 0) + (r.kelas[9] ?? 0));
  $('lembar').innerHTML = `<div class="kepala"><div><h2>Ke ${aman(r.tuju.nama)}</h2><p>${asalManual ? 'Dari ' + aman(asalManual.nama) : 'Dari lokasi Anda'}</p></div><button class="ikon" data-a="tutup-rute" aria-label="Tutup rute">${svg('x')}</button></div>
    <div class="moda" role="group" aria-label="Kendaraan">${Object.entries(NAMA_MODE).map(([k, n]) => `<button data-mode="${k}" aria-pressed="${k === mode}">${svg(k, 20)}${n}</button>`).join('')}</div>
    <div class="fakta"><div><b>${H.fDurasi(r.waktu)}</b><small>perkiraan waktu</small></div><div><b>${H.fJarak(r.jarak)}</b><small>lewat jalan</small></div><div><b>${Math.round(t.naik)} m</b><small>total naik</small></div></div>
    ${profil(r.tinggi)}
    ${r.akhirJauh > 150 ? `<p class="catat">Jalan di peta berhenti ${H.fJarak(r.akhirJauh)} sebelum tujuan (garis putus-putus). Tanya warga setempat untuk sisanya.</p>` : jauh > 1000 ? `<p class="catat">Titik berangkat berjarak ${H.fJarak(r.awalJauh)} dari jalan terdekat di peta.</p>` : ''}
    ${mode !== 'kaki' && buruk > 2000 ? `<p class="catat">${H.fJarak(buruk)} di antaranya jalan tanah atau kebun.</p>` : ''}
    <div class="aksi"><button class="btn biru" data-a="mulai-rute">${svg('main', 20)}Mulai dan rekam</button><button class="btn" data-a="simulasi">Simulasi</button></div>
    <p style="color:var(--redup);font-size:14px;margin-top:10px">Belum memperhitungkan jalan satu arah, kapal feri, macet, atau jalan rusak.</p>`;
  $('lembar').hidden = false; tataTombol();
}
function hapusRute() { rute = null; peta.getSource('pos').setData(kumpul([])); asalManual = null; peta.getSource('rute').setData(kumpul([])); }
let ulangRute = 0;
function sisaRute() {
  if (rekam?.rencana && sini()) return sisaPos();
  if (!rute || !sini()) return null;
  const p = H.posisiDiGaris(sini(), rute.garis), s = p.sisa + rute.akhirJauh;
  const lurus = H.jarak(sini(), rute.tuju.p), waktu = p.sisa / rute.laju + rute.akhirJauh / 1.1;
  if (p.jauh > 200 && p.sisa > 300 && Date.now() - ulangRute > 20000 && !asalManual) { ulangRute = Date.now(); toast('Keluar dari rute, menghitung ulang'); buatRute(rute.tuju, sini(), true); }
  return { jarak: lurus < 60 ? 0 : s, waktu };
}

// Pos berikutnya pada rencana yang sedang dijalani: jarak dihitung sepanjang etape menuju pos itu
let ingatKeluar = 0;
function sisaPos() {
  const n = rekam.rencana, i = n.pos.findIndex((q, k) => k > (rekam.posAkhir ?? -1)); if (i < 0) return { nama: n.pos.at(-1).nama, jarak: 0 };
  const q = n.pos[i], e = n.etape[i - 1]; if (!e) return { nama: q.nama, jarak: H.jarak(sini(), q.p), waktu: H.jarak(sini(), q.p) / 1.1, lurus: true };
  const d = H.posisiDiGaris(sini(), e.garis);
  if (d.jauh > 100 && !rekam.jeda && Date.now() - ingatKeluar > 60000) { ingatKeluar = Date.now(); toast(`Anda ${H.fJarak(d.jauh)} dari jalur`, 6000); navigator.vibrate?.([300, 100, 300]); }
  return { nama: q.nama, jarak: d.sisa + d.jauh, waktu: d.sisa / (e.jarak / e.waktu || 1.1) + d.jauh / 1.1 };
}

// ---------- GPS ----------
function tandaLokasi() { const b = $('b-lokasi'); b.classList.toggle('aktif', !!pos && !ikut); b.classList.toggle('ikut', ikut); }
function mulaiGps() {
  if (pantau != null) return Promise.resolve();
  if (!navigator.geolocation) { toast('Perangkat ini tidak punya GPS yang bisa dipakai browser'); return Promise.reject(); }
  return new Promise((ok, no) => {
    let beres = false;
    pantau = navigator.geolocation.watchPosition(g => {
      const c = g.coords; if (!beres) { beres = true; ok(); }
      if (!simulasi) terimaPosisi({ lon: c.longitude, lat: c.latitude, akurasi: c.accuracy, laju: c.speed, arah: c.heading, t: g.timestamp });
    }, e => {
      if (e.code === 1) { navigator.geolocation.clearWatch(pantau); pantau = null; toast('Izin lokasi ditolak. Aktifkan lewat pengaturan situs di browser.', 6000); no(e); }
      else { toast('Mencari sinyal GPS. Coba di tempat terbuka.'); if (e.code === 2 && !beres) { navigator.geolocation.clearWatch(pantau); pantau = null; no(e); } }
    }, { enableHighAccuracy: true, maximumAge: 1000, timeout: 30000 });
  });
}
function lingkaran(p, r) { const o = []; for (let i = 0; i <= 40; i++) { const a = i / 20 * Math.PI; o.push([p[0] + Math.cos(a) * r / (111320 * Math.cos(p[1] * Math.PI / 180)), p[1] + Math.sin(a) * r / 110574]); } return fitur({ type: 'Polygon', coordinates: [o] }); }
function terimaPosisi(p) {
  const pertama = !pos; pos = p; const s = sini();
  if (!penanda) { const el = document.createElement('div'); el.className = 'saya'; penanda = new maplibregl.Marker({ element: el, rotationAlignment: 'map' }).setLngLat(s).addTo(peta); }
  penanda.setLngLat(s); const adaArah = p.arah != null && !Number.isNaN(p.arah) && p.laju > .7;
  penanda.getElement().classList.toggle('arah', adaArah); penanda.getElement().classList.remove('lama'); if (adaArah) penanda.setRotation(p.arah);
  peta.getSource('akurasi').setData(kumpul(p.akurasi > 15 ? [lingkaran(s, p.akurasi)] : []));
  if (ikut && !replay) peta.easeTo({ center: s, zoom: pertama ? Math.max(14, peta.getZoom()) : peta.getZoom(), offset: [0, rekam && innerWidth < 760 ? -60 : 0], duration: simulasi ? 250 : 700 });
  tandaLokasi(); if (rekam) catatTitik(p);
}
async function tekanLokasi() {
  if (!simulasi) { try { await mulaiGps(); } catch { return; } }
  ikut = true; tandaLokasi(); if (pos) peta.easeTo({ center: sini(), zoom: Math.max(14, peta.getZoom()), duration: 900 }); else toast('Mencari sinyal GPS…');
}

// ---------- Rekam jejak ----------
let kunciLayar, jamRekam, simpanT = 0;
async function kunci() { try { if (rekam && !document.hidden) kunciLayar = await navigator.wakeLock?.request('screen'); } catch { } }
document.addEventListener('visibilitychange', () => { if (!document.hidden) kunci(); else if (rekam) S.taruh('kv', rekam, 'aktif').catch(() => {}); });
async function mulaiRekam(lanjut, dariRencana) {
  if (!simulasi) { try { await mulaiGps(); } catch { return; } }
  rekam = lanjut ?? { id: 'j' + Date.now(), nama: dariRencana ? dariRencana.nama : rute ? `Ke ${rute.tuju.nama}` : `Jejak ${new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long' })}`, mulai: Date.now(), titik: [], cekin: [], simulasi: !!simulasi, ...(dariRencana && { rencana: { id: dariRencana.id, nama: dariRencana.nama, pos: dariRencana.pos, etape: dariRencana.etape.map(({ garis, jarak, waktu }) => ({ garis, jarak, waktu })) } }) };
  if (lanjut) rekam.putus = true;
  ikut = true; $('lembar').hidden = true; terpilih = null; peta.getSource('pilih').setData(kumpul([])); kunci();
  gambarJejak(rekam.titik); panelRekam(); tataTombol(); tandaLokasi(); if (!simulasi && peta.getZoom() < 14) peta.jumpTo({ zoom: 15 }); if (pos && !sinyalLama()) terimaPosisi(pos);
  clearInterval(jamRekam); jamRekam = setInterval(() => { panelRekam(); if (sinyalLama()) penanda?.getElement().classList.add('lama'); }, 1000);
}
function gambarJejak(t) {
  const seg = [[]]; for (const p of t) { if (p[5]) seg.push([]); seg.at(-1).push([p[0], p[1]]); }
  peta.getSource('jejak').setData(kumpul(seg.filter(s => s.length > 1).map(s => fitur(garis(s)))));
}
async function catatTitik(p) {
  const r = rekam; if (r.jeda || p.akurasi > 60) return;
  const akhir = r.titik.at(-1), jauh = akhir ? H.jarak(akhir, [p.lon, p.lat]) : Infinity;
  if (akhir && (p.t <= akhir[3] || jauh < Math.max(5, Math.min(20, p.akurasi * .5)))) return;
  // GPS berhenti lebih dari 90 detik lalu posisi meloncat: tandai terputus, jangan sambung garis
  const putus = r.putus || (akhir && !simulasi && p.t - akhir[3] > 90000 && jauh > 150) ? 1 : 0; r.putus = false;
  const baris = [+p.lon.toFixed(6), +p.lat.toFixed(6), null, p.t, Math.round(p.akurasi ?? 0), akhir ? putus : 0];
  r.titik.push(baris); gambarJejak(r.titik); cekIn(baris);
  baris[2] = await tinggiDi(baris[0], baris[1]);
  if (Date.now() - simpanT > 8000 && rekam === r) { simpanT = Date.now(); S.taruh('kv', r, 'aktif').catch(() => {}); }
}
function cekIn(b) {
  const r = rekam, dx = .003;
  const n = r.rencana; if (n) for (let k = (r.posAkhir ?? -1) + 1; k < n.pos.length; k++) { // pos rencana, boleh terlewat
    if (H.jarak(n.pos[k].p, b) > 80) continue;
    r.posAkhir = k; r.cekin.push({ id: 'pos' + k, nama: n.pos[k].nama, p: n.pos[k].p, t: b[3], pos: true });
    toast(`Tiba di ${n.pos[k].nama}`, 5000); navigator.vibrate?.([120, 80, 120]); break;
  }
  const calon = [...D.titik.filter(d => WISATA.includes(d.kat) && Math.abs(d.p[0] - b[0]) < dx && Math.abs(d.p[1] - b[1]) < dx), ...titikku.map(dariTitik)]; if (rute) calon.push(rute.tuju);
  for (const d of calon) {
    if (r.cekin.some(c => c.id === d.id || H.jarak(c.p, d.p) < 20) || n?.pos.some(q => H.jarak(q.p, d.p) < 20) || H.jarak(d.p, b) > (d.kat === 'titikku' ? 60 : 150)) continue;
    r.cekin.push({ id: d.id, nama: d.nama, p: d.p, t: b[3] }); toast(`Check-in: ${d.nama}`, 5000); navigator.vibrate?.([120, 80, 120]);
  }
}
const isiFakta = f => f.map(([a, b]) => `<div><b>${a}</b><small>${b}</small></div>`).join('');
function panelRekam() {
  if (!rekam) return;
  const s = H.statistik(rekam.titik), h = rekam.titik.at(-1)?.[2], sisa = sisaRute(), lama = simulasi ? s.total : (Date.now() - rekam.mulai) / 1000;
  const status = rekam.jeda ? 'Dijeda' : !pos || sinyalLama() ? 'Menunggu sinyal GPS…' : rekam.simulasi ? 'Simulasi, bukan posisi asli' : `Merekam, akurasi ${Math.round(pos.akurasi)} m`;
  if (!$('panel-rekam').firstChild) $('panel-rekam').innerHTML = `<p id="r-status" style="margin-bottom:6px;font-size:15px"></p><div class="fakta" id="r-fakta"></div><p id="r-sisa" style="color:#fff;font-weight:600;margin-top:6px"></p><div class="aksi"><button class="btn stop" data-a="selesai">${svg('stop', 18)}Selesai</button><button class="btn" data-a="jeda" id="r-jeda"></button><button class="btn" data-a="foto" aria-label="Ambil foto">${svg('kamera', 20)}</button><button class="btn" data-a="tandai" aria-label="Tandai titik">${svg('tambah', 20)}</button><button class="btn" data-a="gelap" aria-label="Gelapkan layar">${svg('bulan', 20)}</button></div>`;
  $('r-status').textContent = status;
  $('r-fakta').innerHTML = isiFakta([[H.fJarak(s.jarak), 'jarak'], [H.fJam(lama), 'waktu'], [h == null ? '…' : h + ' m', 'ketinggian'], [Math.round(s.naik) + ' m', 'naik']]);
  $('r-sisa').hidden = !sisa; if (sisa) $('r-sisa').textContent = sisa.jarak ? `${H.fJarak(sisa.jarak)} lagi ke ${sisa.nama ?? rute.tuju.nama}, sekitar ${H.fDurasi(sisa.waktu)}` : `Sampai di ${sisa.nama ?? rute.tuju.nama}`;
  $('r-jeda').innerHTML = rekam.jeda ? `${svg('main', 18)}Lanjut` : `${svg('jeda', 18)}Jeda`;
  if (!$('gelap').hidden) $('gelap').innerHTML = `<b>${H.fJarak(s.jarak)}</b>${H.fJam(lama)}<br>${aman(status)}<br><br>Ketuk dua kali untuk membuka layar`;
}
async function selesaiRekam() {
  const r = rekam; clearInterval(jamRekam); hentikanSimulasi(); rekam = null; ikut = false; kunciLayar?.release().catch(() => {});
  $('panel-rekam').innerHTML = ''; tataTombol(); tandaLokasi(); hapusRute();
  segmen = 'selesai'; delete r.jeda; delete r.putus; delete r.posAkhir; if (r.rencana) r.rencana = { id: r.rencana.id, nama: r.rencana.nama }; r.selesai = Date.now();
  if (r.titik.length < 2) { await S.buang('kv', 'aktif').catch(() => {}); gambarJejak([]); toast('Belum ada perpindahan yang terekam, jejak tidak disimpan'); return; }
  try { await S.taruh('jejak', r); await S.buang('kv', 'aktif'); } catch { toast('Jejak gagal disimpan. Cek sisa memori HP.', 7000); }
  bukaJejak(r, true);
}

// Simulasi: berjalan di sepanjang rute, untuk mencoba tanpa GPS
function mulaiSimulasi(n) {
  const jalan = n?.etape ? n : null; if (!rute && !jalan) return;
  let i = 0, jam = Date.now(); const t = [];
  if (jalan) { const total = jalan.etape.reduce((a, e) => a + e.jarak, 0); for (const e of jalan.etape) { const m = Math.max(12, Math.round(160 * e.jarak / total)), g = H.sepanjang(e.garis, m); g.forEach((p, k) => (k || !t.length) && t.push([...p, e.waktu / (m - 1) * 1000])); } }
  else for (const p of H.sepanjang(rute.garis, 160)) t.push([...p, rute.waktu / 159 * 1000]);
  hentikanSimulasi(); simulasi = setInterval(() => {
    if (rekam?.jeda) return; if (i >= t.length) { clearInterval(simulasi); pos.t = Infinity; return; }
    terimaPosisi({ lon: t[i][0], lat: t[i][1], akurasi: 5, laju: 2, arah: i ? H.arah(t[i - 1], t[i]) : null, t: jam }); jam += t[i][2]; i++;
  }, 250);
  peta.jumpTo({ zoom: (jalan ? jalan.etape.reduce((a, e) => a + e.jarak, 0) : rute.jarak) > 5e4 ? 11 : 13 }); mulaiRekam(null, jalan);
}
function hentikanSimulasi() { if (!simulasi) return; clearInterval(simulasi); simulasi = null; pos = null; penanda?.remove(); penanda = null; peta.getSource('akurasi').setData(kumpul([])); }

// ---------- Jejak tersimpan ----------
const KONDISI = [['Cerah', 1], ['Hujan', 0], ['Berkabut', 0], ['Pemandangan jelas', 1], ['Jalur jelas', 1], ['Jalur tertutup', 0], ['Berlumpur', 0], ['Licin', 0], ['Air tersedia', 1], ['Ada sinyal', 1], ['Sepi', 1], ['Ramai', 0], ['Bersih', 1], ['Banyak sampah', 0]];
const jamMenit = t => new Date(t).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
const bintang = (n, tombol) => [1, 2, 3, 4, 5].map(i => tombol ? `<button type="button" data-bintang="${i}" aria-label="${i} bintang" aria-pressed="${i <= n}" class="${i <= n ? 'isi' : ''}">${svg('bintang', 30)}</button>` : `<i class="${i <= n ? 'isi' : ''}">${svg('bintang', 18)}</i>`).join('');
const tinggiSaat = (j, t) => { let b = null; for (const p of j.titik) { if (b && p[3] > t) break; b = p; } return b?.[2]; };
function linimasa(j) {
  const a = j.titik[0], z = j.titik.at(-1), c = [{ nama: 'Mulai', t: a[3], jenis: 'awal' }, ...j.cekin.filter(c => c.t > a[3] || c.pos), { nama: 'Selesai', t: z[3], jenis: 'akhir' }];
  return `<ol class="lini">${c.map((q, i) => { const h = tinggiSaat(j, q.t), d = i ? (q.t - c[i - 1].t) / 1000 : 0; return `<li class="${q.jenis ?? (q.pos ? 'pos' : '')}"><b>${aman(q.nama)}</b><em>${h == null ? '' : `${h} mdpl`}</em><small>${q.jenis === 'awal' ? 'Berangkat' : 'Tiba'} jam ${jamMenit(q.t)}${d >= 60 ? `, ${H.fDurasi(d)} dari titik sebelumnya` : ''}</small></li>`; }).join('')}</ol>`;
}
function catatanHtml(j) {
  const c = j.catatan;
  return c ? `<div class="ulasan"><div class="bintang">${bintang(c.bintang)}</div>${c.kondisi.length ? `<div class="tag">${c.kondisi.map(k => `<span class="${KONDISI.find(x => x[0] === k)?.[1] ? 'baik' : 'awas'}">${aman(k)}</span>`).join('')}</div>` : ''}${c.teks ? `<p style="white-space:pre-line">${aman(c.teks)}</p>` : ''}<button class="btn" data-a="ubah-catatan">${svg('pensil', 18)}Ubah catatan</button></div>` : `<button class="btn" data-a="ubah-catatan">${svg('bintang', 18)}Beri bintang dan catatan</button>`;
}
function formCatatan() {
  const j = terpilih.jejak, c = j.catatan ?? { bintang: 0, kondisi: [], teks: '' };
  $('l-catatan').innerHTML = `<form id="f-catatan"><div class="bintang besar" role="group" aria-label="Penilaian" data-n="${c.bintang}">${bintang(c.bintang, true)}</div><div class="tag pilihan" role="group" aria-label="Kondisi di jalan">${KONDISI.map(([k, b]) => `<button type="button" data-kondisi="${k}" class="${b ? 'baik' : 'awas'}" aria-pressed="${c.kondisi.includes(k)}">${k}</button>`).join('')}</div><textarea class="pilih" id="c-teks" maxlength="1000" aria-label="Catatan" placeholder="Misal: parkir di rumah warga, jembatan kedua licin">${aman(c.teks)}</textarea><button class="btn utama" style="width:100%">Simpan catatan</button></form>`;
}
async function simpanCatatan(e) {
  e.preventDefault(); const j = terpilih.jejak, f = $('f-catatan');
  j.catatan = { bintang: +f.querySelector('.bintang').dataset.n, kondisi: [...f.querySelectorAll('[data-kondisi][aria-pressed=true]')].map(b => b.dataset.kondisi), teks: $('c-teks').value.trim() };
  try { await S.taruh('jejak', j); } catch { toast('Catatan gagal disimpan. Cek sisa memori HP.', 7000); return; }
  $('l-catatan').innerHTML = catatanHtml(j); toast('Catatan disimpan');
}
function paskan(titik) { const b = new maplibregl.LngLatBounds(); titik.forEach(p => b.extend([p[0], p[1]])); peta.fitBounds(b, { padding: innerWidth < 760 ? { top: 130, bottom: 380, left: 40, right: 70 } : { left: 450, top: 130, right: 90, bottom: 60 }, maxZoom: 16, pitch: 0, duration: 900 }); }
async function bukaJejak(j, baru) {
  keTab('peta'); berhentiReplay(); hapusRute(); set3d(false, false); gambarJejak(j.titik); ikut = false; tandaLokasi(); paskan(j.titik);
  const s = H.statistik(j.titik), puncak = Math.max(...j.titik.map(p => p[2] ?? 0));
  terpilih = { jejak: j };
  $('lembar').innerHTML = `<div class="kepala"><div><h2>${aman(j.nama)}</h2><p>${H.fTgl(j.mulai)}${j.simulasi ? ', simulasi' : ''}</p></div><button class="ikon" data-a="tutup-jejak" aria-label="Tutup">${svg('x')}</button></div>
    <div class="fakta">${isiFakta([[H.fDurasi(s.total), 'total waktu'], [H.fJarak(s.jarak), 'jarak'], [Math.round(s.naik) + ' m', 'total naik'], [puncak + ' mdpl', 'titik tertinggi'], [H.fDurasi(s.gerak), 'waktu bergerak'], [s.gerak ? (s.jarak / s.gerak * 3.6).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' km/j' : '0', 'rata-rata']])}</div>
    ${profil(j.titik.map(p => p[2]))}
    <div class="aksi"><button class="btn utama" data-a="replay">${svg('main', 20)}Putar ulang 3D</button>${bisaVideo() ? `<button class="btn" data-a="video">${svg('video', 20)}Simpan video</button>` : ''}</div>
    ${s.putus ? `<p class="catat">GPS sempat berhenti ${s.putus} kali, jadi jarak aslinya bisa berbeda.</p>` : ''}
    <h3 class="sub">Catatan perjalanan</h3><div id="l-catatan">${catatanHtml(j)}</div>
    <h3 class="sub">Cek poin</h3>${linimasa(j)}
    <div class="foto" id="l-foto"></div>
    <div class="aksi"><button class="btn" data-a="bagi-jejak">${svg('bagi', 20)}Bagikan GPX</button><button class="btn" data-a="jadi-rencana">${svg('rute', 20)}Jadikan rencana</button><button class="btn merah" data-a="hapus-jejak">${svg('hapus', 20)}Hapus</button></div>`;
  $('lembar').hidden = false; $('lembar').scrollTop = 0; tataTombol(); if (baru) formCatatan();
  isiFoto($('l-foto'), (await S.semua('foto')).filter(f => f.jejak === j.id));
}
async function bagiBerkas(nama, isi, jenis) {
  const b = isi instanceof Blob ? isi : new Blob([isi], { type: jenis }), f = new File([b], nama, { type: jenis });
  try { if (navigator.canShare?.({ files: [f] })) { await navigator.share({ files: [f] }); return; } } catch (e) { if (e.name === 'AbortError') return; }
  unduhFail(nama, b, jenis);
}
const namaBerkas = n => n.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'jalur';

// ---------- Rencana perjalanan ----------
const jumlah = (n, k) => n.etape.reduce((a, e) => a + e[k], 0);
async function hitungEtape(e, md) { // lengkapi ketinggian dan waktu
  e.tinggi = await Promise.all(H.sepanjang(e.garis, 40).map(p => tinggiDi(...p, e.jarak > 5e4 ? 9 : e.jarak > 1e4 ? 10 : 11))); e.naik = H.tanjakan(e.tinggi).naik;
  if (md === 'kaki') e.waktu = e.jarak / (4 / 3.6) + e.naik * 6;
  return e;
}
async function hitungRencana(n) {
  await siapkanRute(); const etape = [];
  for (let i = 1; i < n.pos.length; i++) {
    const a = n.pos[i - 1].p, b = n.pos[i].p, r = (await minta({ a, b, mode: n.mode })).rute, lurus = H.jarak(a, b);
    // Jaringan jalan tidak sampai ke pos: sambung lurus, dan tandai
    const e = r && r.awalJauh + r.akhirJauh < lurus ? { garis: [a, ...r.garis, b], jarak: r.jarak + r.awalJauh + r.akhirJauh, waktu: r.waktu + (r.awalJauh + r.akhirJauh) / 1.1, lepas: r.awalJauh + r.akhirJauh } : { garis: [a, b], jarak: lurus, waktu: lurus / 1.1, lepas: lurus };
    etape.push(await hitungEtape(e, n.mode));
  }
  n.etape = etape; n.pos = await Promise.all(n.pos.map(async q => ({ ...q, tinggi: await tinggiDi(...q.p) }))); return n;
}
const simpanKonsep = () => S.taruh('kv', konsep, 'konsep').catch(() => {});
const rencanaBaru = () => ({ id: 'r' + Date.now(), nama: '', tanggal: '', mode: 'mobil', pos: [], etape: [] });
function tambahPos(d) { konsep ??= rencanaBaru(); konsep.pos.push({ nama: d.nama, p: d.p }); simpanKonsep(); keTab('perjalanan'); }
function halEditor() {
  const n = konsep, kunciPos = !!n.impor;
  $('hal').innerHTML = `<div class="kepala"><div><h1>${rencana.some(r => r.id === n.id) ? 'Ubah rencana' : 'Rencana baru'}</h1></div><button class="ikon" data-a="batal-konsep" aria-label="Batal">${svg('x')}</button></div>
    <form id="f-rencana" style="margin-top:14px"><label for="k-nama">Nama perjalanan</label><input class="pilih" id="k-nama" maxlength="80" value="${aman(n.nama)}" placeholder="${n.pos.length ? aman('Ke ' + n.pos.at(-1).nama) : 'Misal: Labuan Cermin akhir pekan'}">
    <div class="dua"><div><label for="k-tgl">Tanggal</label><input class="pilih" id="k-tgl" type="date" value="${aman(n.tanggal)}"></div><div><label for="k-mode">Naik apa</label><select class="pilih" id="k-mode">${Object.entries(NAMA_MODE).map(([k, v]) => `<option value="${k}" ${k === n.mode ? 'selected' : ''}>${v}</option>`).join('')}</select></div></div>
    <h2 style="margin:6px 0 8px">Pos yang dilewati</h2>${kunciPos ? '<p class="ket">Jalur ini hasil impor, jadi urutan posnya mengikuti berkas aslinya.</p>' : ''}
    <div class="kartu">${n.pos.map((q, i) => `<div class="baris pos"><span class="nomor">${i + 1}</span><span><b>${aman(q.nama)}</b><small>${i ? (i === n.pos.length - 1 ? 'Tujuan akhir' : 'Pos') : 'Berangkat'}</small></span>${kunciPos ? '' : `<button type="button" class="ikon" data-pos="atas" data-i="${i}" aria-label="Naikkan ${aman(q.nama)}" ${i ? '' : 'disabled'}>${svg('atas', 20)}</button><button type="button" class="ikon" data-pos="hapus" data-i="${i}" aria-label="Buang ${aman(q.nama)}">${svg('x', 20)}</button>`}</div>`).join('') || '<p class="kosong">Mulai dari tempat berangkat, lalu tambahkan pos sampai tujuan.</p>'}</div>
    ${kunciPos ? '' : `<label for="k-cari">Tambah pos</label><input class="pilih" id="k-cari" type="search" autocomplete="off" placeholder="Cari kampung atau wisata" style="margin-bottom:8px"><div class="kartu" id="k-hasil" hidden></div><div class="aksi" style="margin:0 0 18px"><button type="button" class="btn" data-a="pos-gps">${svg('lokasi', 20)}Lokasi saya</button><button type="button" class="btn" data-a="pos-peta">${svg('peta', 20)}Pilih di peta</button></div>`}
    <button class="btn utama" style="width:100%" ${n.pos.length < 2 ? 'disabled' : ''}>Hitung dan simpan rencana</button></form>`;
}
function serapForm() { if (!$('k-nama')) return; konsep.nama = $('k-nama').value.trim(); konsep.tanggal = $('k-tgl').value; konsep.mode = $('k-mode').value; simpanKonsep(); }
async function simpanRencana(e) {
  e.preventDefault(); serapForm(); const n = konsep, b = e.target.querySelector('button.utama'); b.disabled = true; b.textContent = 'Menghitung jalur…';
  n.nama ||= `Ke ${n.pos.at(-1).nama}`;
  try { if (n.impor) { if (!n.dariJejak) for (const x of n.etape) await hitungEtape(x, 'kaki'); } else await hitungRencana(n); }
  catch (x) { console.error(x); toast('Data jalan belum ada di HP. Unduh dulu lewat tab Offline.', 6000); b.disabled = false; b.textContent = 'Hitung dan simpan rencana'; return; }
  try { await S.taruh('rencana', n); } catch { toast('Rencana gagal disimpan. Cek sisa memori HP.', 7000); b.disabled = false; return; }
  rencana = [...rencana.filter(r => r.id !== n.id), n]; konsep = null; await S.buang('kv', 'konsep').catch(() => {}); bukaRencana(n);
}
const fHari = t => new Date(t + 'T00:00').toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
function gambarRencana(n) {
  peta.getSource('rute').setData(kumpul(n.etape.map(e => fitur(garis(e.garis), { j: 'jalan' }))));
  peta.getSource('pos').setData(kumpul(n.pos.map((q, i) => fitur({ type: 'Point', coordinates: q.p }, { n: q.nama, no: String(i + 1) }))));
}
function bukaRencana(n) {
  keTab('peta'); berhentiReplay(); hapusRute(); set3d(false, false); ikut = false; tandaLokasi(); gambarRencana(n); terpilih = { rencana: n }; paskan(n.etape.flatMap(e => e.garis));
  const lepas = n.etape.reduce((a, e) => a + (e.lepas ?? 0), 0);
  $('lembar').innerHTML = `<div class="kepala"><div><h2>${aman(n.nama)}</h2><p>${[n.tanggal && fHari(n.tanggal), n.dariJejak ? 'dari jejak saya' : n.impor ? 'jalur impor' : NAMA_MODE[n.mode]].filter(Boolean).join(', ')}</p></div><button class="ikon" data-a="tutup-rencana" aria-label="Tutup">${svg('x')}</button></div>
    <div class="fakta">${isiFakta([[H.fDurasi(jumlah(n, 'waktu')), 'perkiraan waktu'], [H.fJarak(jumlah(n, 'jarak')), 'jarak'], [Math.round(jumlah(n, 'naik')) + ' m', 'total naik']])}</div>${profil(n.etape.flatMap(e => e.tinggi))}
    <div class="aksi"><button class="btn biru" data-a="mulai-rencana">${svg('main', 20)}Mulai perjalanan</button><button class="btn" data-a="simulasi-rencana">Simulasi</button></div>
    ${lepas > 300 ? `<p class="catat">${H.fJarak(lepas)} tidak ada jalannya di peta dan digambar garis lurus. Tanya warga setempat untuk bagian itu.</p>` : ''}
    <h3 class="sub">Pos</h3><ol class="lini">${n.pos.map((q, i) => { const e = n.etape[i - 1]; return `<li class="${i ? i === n.pos.length - 1 ? 'akhir' : 'pos' : 'awal'}"><b>${aman(q.nama)}</b><em>${q.tinggi == null ? '' : `${q.tinggi} mdpl`}</em><small>${e ? `${H.fJarak(e.jarak)}, sekitar ${H.fDurasi(e.waktu)}${e.naik >= 20 ? `, naik ${Math.round(e.naik)} m` : ''}` : 'Berangkat'}</small></li>`; }).join('')}</ol>
    <div class="aksi"><button class="btn" data-a="bagi-rencana">${svg('bagi', 20)}Bagikan GPX</button><button class="btn" data-a="ubah-rencana">${svg('pensil', 20)}Ubah</button><button class="btn merah" data-a="hapus-rencana">${svg('hapus', 20)}Hapus</button></div>`;
  $('lembar').hidden = false; $('lembar').scrollTop = 0; tataTombol();
}
const rencanaKeGpx = n => H.keGpx([{ nama: n.nama, titik: n.etape.flatMap(e => e.garis).map(p => [p[0], p[1], null, null]) }], n.pos.map(q => ({ nama: q.nama, lon: q.p[0], lat: q.p[1] })));
async function imporBerkas(file) {
  if (!file) return;
  try {
    const j = bacaJalur(await file.text(), file.name), n = { ...rencanaBaru(), nama: j.nama, mode: 'kaki', impor: true, pos: j.pos, etape: j.etape };
    for (const e of n.etape) await hitungEtape(e, 'kaki'); n.pos = await Promise.all(n.pos.map(async q => ({ ...q, tinggi: await tinggiDi(...q.p) })));
    await S.taruh('rencana', n); rencana.push(n); bukaRencana(n); toast(`Jalur masuk dengan ${n.pos.length} pos`);
  } catch (e) { console.error(e); toast(e.message === 'Tidak ada jalur di berkas ini' ? e.message : 'Berkas tidak bisa dibaca. Pakai GPX atau GeoJSON.', 6000); }
}
async function putarUlang(j, video) {
  $('lembar').hidden = true; set3d(true, false);
  const g = j.titik.map(p => [p[0], p[1]]), t = H.sepanjang(g, 600), lama = 20000, el = document.createElement('div'); el.className = 'pelari';
  const m = new maplibregl.Marker({ element: el }).setLngLat(t[0]).addTo(peta), jarakT = H.statistik(j.titik).jarak, z = jarakT > 1e5 ? 10.5 : jarakT > 2e4 ? 12 : jarakT > 4000 ? 13.4 : 14.8;
  let mulai = null, sudut = H.arah(t[0], t[30]); replay = { m, j, v: null }; tataTombol(); const stat = H.statistik(j.titik), puncak = Math.max(...j.titik.map(p => p[2] ?? 0));
  if (video) { try { replay.v = new PerekamVideo(peta, j.nama, '© OpenStreetMap contributors, Overture Maps Foundation' + ($('b-satelit').getAttribute('aria-pressed') === 'true' ? ', Copernicus data 2019 / Sentinel Hub' : '')); el.style.visibility = 'hidden'; } catch (e) { console.error(e); berhentiReplay(); bukaJejak(j); toast('HP ini tidak bisa membuat video'); return; } } peta.jumpTo({ center: t[0], zoom: z, pitch: 62, bearing: sudut });
  const langkah = w => {
    if (!replay || replay.m !== m) return; mulai ??= w; const f = Math.min(1, (w - mulai) / lama), i = Math.min(598, Math.floor(f * 599)), s = f * 599 - i;
    const p = [t[i][0] + (t[i + 1][0] - t[i][0]) * s, t[i][1] + (t[i + 1][1] - t[i][1]) * s];
    const tuju = H.arah(p, t[Math.min(599, i + 40)]); if (i < 570) sudut += ((tuju - sudut + 540) % 360 - 180) * .02;
    if (replay.v) replay.v.info = { p, fakta: [[H.fJarak(stat.jarak * f), 'jarak'], [H.fDurasi(stat.total * f), 'waktu'], [puncak + ' mdpl', 'tertinggi']] };
    m.setLngLat(p); peta.jumpTo({ center: p, bearing: sudut }); peta.getSource('jejak').setData(fitur(garis([...t.slice(0, i + 1), p])));
    if (f < 1) replay.f = requestAnimationFrame(langkah); else setTimeout(async () => { if (replay?.m !== m) return; const v = replay.v; replay.v = null; const b = v && await v.selesai(); berhentiReplay(); bukaJejak(j); if (b) { videoJadi = b; toast('Video siap'); tawarkanVideo(j); } }, 900);
  };
  peta.once('idle', () => { if (replay?.m === m) { replay.v?.mulai(); replay.f = requestAnimationFrame(langkah); } }); toast(video ? 'Merekam video 20 detik. Jangan tutup layar ini.' : 'Ketuk peta untuk berhenti');
}
let videoJadi = null;
function tawarkanVideo(j) { // berbagi berkas butuh ketukan baru, jadi tombolnya diganti
  const b = document.querySelector('[data-a=video]'); if (b) { b.dataset.a = 'bagi-video'; b.classList.add('biru'); b.innerHTML = `${svg('bagi', 20)}Bagikan video`; }
}
function berhentiReplay() { if (!replay) return; cancelAnimationFrame(replay.f); replay.v?.batal(); replay.m.remove(); replay = null; tataTombol(); }
function unduhFail(nama, isi, jenis) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([isi], { type: jenis })); a.download = nama; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }

// ---------- Titik dan foto ----------
function formTitik(p, nama = '') {
  $('lembar').innerHTML = `<div class="kepala"><div><h2>Tandai titik</h2><p>${H.fKoord(p)}</p></div><button class="ikon" data-a="tutup" aria-label="Batal">${svg('x')}</button></div><form id="f-titik" style="margin-top:12px"><label for="t-nama">Nama</label><input class="pilih" id="t-nama" required maxlength="80" value="${aman(nama)}" placeholder="Misal: Pos 1, jembatan putus"><label for="t-cat">Catatan</label><textarea class="pilih" id="t-cat" maxlength="1000"></textarea><div class="aksi" style="margin-top:0"><button class="btn utama">Simpan titik</button></div></form>`;
  $('lembar').hidden = false; tataTombol(); terpilih = { form: p };
  peta.getSource('pilih').setData(kumpul([fitur({ type: 'Point', coordinates: p })]));
}
async function simpanTitik(e) {
  e.preventDefault(); const p = terpilih.form;
  const t = { id: 't' + Date.now(), nama: $('t-nama').value.trim(), catatan: $('t-cat').value.trim(), lon: +p[0].toFixed(6), lat: +p[1].toFixed(6), t: Date.now(), tinggi: await tinggiDi(...p) };
  try { await S.taruh('titik', t); } catch { toast('Titik gagal disimpan. Cek sisa memori HP.', 7000); return; }
  titikku.push(t); gambarTitik(); toast('Titik disimpan'); if (rekam) tutupLembar(); else buka(dariTitik(t), false);
}
const gambarTitik = () => peta.getSource('titik').setData(kumpul(titikku.map(t => fitur({ type: 'Point', coordinates: [t.lon, t.lat] }, { id: t.id, n: t.nama }))));
async function simpanFoto(file) {
  const s = sini(); if (!file) return; if (!s) { toast('Foto belum disimpan karena posisi GPS belum ada'); return; }
  try {
    const b = await createImageBitmap(file, { imageOrientation: 'from-image' }), k = Math.min(1, 1600 / Math.max(b.width, b.height)), c = document.createElement('canvas');
    c.width = Math.round(b.width * k); c.height = Math.round(b.height * k); const x = c.getContext('2d'); x.drawImage(b, 0, 0, c.width, c.height);
    // Cap lokasi di foto
    const u = Math.max(18, c.width / 38), h = await tinggiDi(...s); x.fillStyle = 'rgba(0,0,0,.55)'; x.fillRect(0, c.height - u * 3.3, c.width, u * 3.3); x.fillStyle = '#fff'; x.font = `600 ${u}px "Barlow Semi Condensed",sans-serif`;
    x.fillText(`${H.fKoord(s)}${h == null ? '' : `   ${h} mdpl`}`, u, c.height - u * 1.95); x.fillText(H.fTgl(Date.now()), u, c.height - u * .7);
    const blob = await new Promise(ok => c.toBlob(ok, 'image/jpeg', .85)), t = Date.now(), id = 't' + t;
    await S.taruh('foto', { id: 'f' + t, blob, lon: s[0], lat: s[1], t, jejak: rekam?.id, titik: id });
    const ti = { id, nama: `Foto ${new Date(t).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}`, catatan: '', lon: s[0], lat: s[1], t, tinggi: h };
    await S.taruh('titik', ti); titikku.push(ti); gambarTitik(); toast('Foto disimpan bersama lokasinya');
  } catch (e) { console.error(e); toast('Foto gagal disimpan'); }
}

// ---------- Halaman ----------
let segmen = 'rencana', kurun = 'tahun', tab = 'peta', jKab = '', jKat = '';
const TAB = [['peta', 'Peta', 'peta'], ['perjalanan', 'Perjalanan', 'jejak'], ['jelajah', 'Jelajah', 'jelajah'], ['offline', 'Offline', 'unduh']];
function keTab(t) {
  $('toast').classList.toggle('bawah', t !== 'peta');
  if (t !== tab || t !== 'peta') { tab = t; $('layar').style.display = t === 'peta' ? '' : 'none'; $('hal').hidden = t !== 'peta' ? false : true; if (t === 'peta') { $('hal').innerHTML = ''; peta?.resize(); } else { $('hal').scrollTop = 0; ({ jelajah: halJelajah, perjalanan: halPerjalanan, offline: halOffline })[t](); } }
  $('tab').innerHTML = TAB.map(([k, n, i]) => `<button data-t="${k}" ${k === tab ? 'aria-current="page"' : ''}><span>${svg(i, 22)}</span>${n}</button>`).join('');
}
function halJelajah() {
  const s = sini(), w = D.titik.filter(d => WISATA.includes(d.kat) && (!jKab || d.kab === jKab) && (!jKat || d.kat === jKat));
  w.sort((a, b) => s ? H.jarak(s, a.p) - H.jarak(s, b.p) : (a.ragu - b.ragu) || ((a.kat === 'Taman') - (b.kat === 'Taman')) || a.nama.localeCompare(b.nama));
  $('hal').innerHTML = `<h1>Jelajah wisata</h1><p class="ket">${w.length} tempat${s ? ', urut dari yang terdekat' : ''}</p>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px"><select class="pilih" id="j-kab" aria-label="Kabupaten atau kota"><option value="">Semua daerah</option>${D.kab.map(k => `<option ${k === jKab ? 'selected' : ''}>${k}</option>`).join('')}</select>
    <select class="pilih" id="j-kat" aria-label="Kategori"><option value="">Semua kategori</option>${WISATA.map(k => `<option ${k === jKat ? 'selected' : ''}>${k}</option>`).join('')}</select></div>
    <div class="kartu">${w.length ? w.slice(0, 150).map(barisLokasi).join('') : '<p class="kosong">Belum ada tempat untuk pilihan ini. Coba daerah atau kategori lain.</p>'}</div>${w.length > 150 ? '<p class="ket">Menampilkan 150 teratas. Pilih daerah untuk mempersempit.</p>' : ''}`;
}
async function halPerjalanan() {
  if (konsep && !konsep.sembunyi) { halEditor(); return; }
  const j = (await S.semua('jejak')).sort((a, b) => b.mulai - a.mulai); if (tab !== 'perjalanan') return;
  const isi = { rencana: segRencana, jalan: segJalan, selesai: () => segSelesai(j), titik: segTitik }[segmen]();
  $('hal').innerHTML = `<h1>Perjalanan</h1><button class="btn utama tebal" data-a="rencana-baru">${svg('plus', 22)}Perjalanan baru</button>
    <div class="moda segmen" role="group" aria-label="Tampilkan">${[['rencana', 'Rencana'], ['jalan', 'Di jalur'], ['selesai', 'Selesai'], ['titik', 'Titik']].map(([k, n]) => `<button data-seg="${k}" aria-pressed="${k === segmen}">${n}</button>`).join('')}</div>${isi}`;
}
function segRencana() {
  const u = rencana.slice().sort((a, b) => (a.tanggal || '9').localeCompare(b.tanggal || '9'));
  return `<div class="kartu">${konsep ? `<button class="baris" data-a="lanjut-konsep"><span class="bulat" style="background:#a8691a;flex:none">${svg('pensil', 19)}</span><span><b>${aman(konsep.nama || 'Rencana belum selesai')}</b><small>${konsep.pos.length} pos, lanjutkan menyusun</small></span></button>` : ''}${u.map(n => `<button class="baris" data-rencana="${n.id}"><span class="bulat" style="background:#1668d6;flex:none">${svg('rute', 20)}</span><span><b>${aman(n.nama)}</b><small>${[n.tanggal && fHari(n.tanggal), `${n.pos.length} pos`].filter(Boolean).join(', ')}</small></span><em>${H.fJarak(jumlah(n, 'jarak'))}</em></button>`).join('')}${u.length || konsep ? '' : '<p class="kosong">Belum ada rencana. Susun pos dari berangkat sampai tujuan, nanti jarak dan waktunya dihitung.</p>'}</div>
    <button class="btn putih" data-a="impor">${svg('unggah', 20)}Impor jalur GPX</button><p class="ket" style="margin-top:8px">Punya rekaman jalur dari teman atau aplikasi lain? Masukkan, lalu ikuti pos demi pos.</p>`;
}
function segJalan() {
  if (!rekam) return '<div class="kartu"><p class="kosong">Tidak ada perjalanan yang sedang berjalan. Mulai dari rencana, atau tekan “Rekam jejak” di peta.</p></div>';
  const s = H.statistik(rekam.titik), q = sisaRute();
  return `<div class="kartu isi"><h2>${aman(rekam.nama)}</h2><p class="ket" style="margin:2px 0 0">Berangkat jam ${jamMenit(rekam.titik[0]?.[3] ?? rekam.mulai)}${rekam.simulasi ? ', simulasi' : ''}</p><div class="fakta">${isiFakta([[H.fJarak(s.jarak), 'jarak'], [H.fDurasi(s.total), 'waktu'], [Math.round(s.naik) + ' m', 'naik']])}</div>${q?.jarak ? `<p style="font-weight:600;margin-top:10px">${H.fJarak(q.jarak)} lagi ke ${aman(q.nama ?? rute.tuju.nama)}</p>` : ''}${rekam.cekin.length ? `<ol class="lini" style="margin-top:14px">${rekam.cekin.map(c => `<li class="${c.pos ? 'pos' : ''}"><b>${aman(c.nama)}</b><small>Tiba jam ${jamMenit(c.t)}</small></li>`).join('')}</ol>` : ''}<div class="aksi"><button class="btn utama" data-t="peta">${svg('peta', 20)}Kembali ke peta</button></div></div>`;
}
function segSelesai(j) {
  const th = new Date().getFullYear(), pakai = j.filter(x => !x.simulasi && (kurun === 'semua' || new Date(x.mulai).getFullYear() === th)), st = pakai.map(x => H.statistik(x.titik)), tempat = new Set(pakai.flatMap(x => x.cekin.map(c => c.nama)));
  const t = k => st.reduce((a, s) => a + s[k], 0);
  return `${j.length ? `<div class="kartu isi rekor"><div class="kepala"><div><h3>Catatan saya</h3></div><div class="moda kecil" role="group" aria-label="Kurun"><button data-kurun="tahun" aria-pressed="${kurun === 'tahun'}">${th}</button><button data-kurun="semua" aria-pressed="${kurun === 'semua'}">Semua</button></div></div><div class="fakta">${isiFakta([[pakai.length, 'perjalanan'], [H.fJarak(t('jarak')), 'total jarak'], [Math.round(t('naik')).toLocaleString('id-ID') + ' m', 'total naik'], [tempat.size, 'tempat didatangi']])}</div>${j.some(x => x.simulasi) ? '<p style="font-size:14px;margin-top:8px">Simulasi tidak ikut dihitung.</p>' : ''}</div>` : ''}
    <div class="kartu">${j.length ? j.map(x => { const s = H.statistik(x.titik); return `<button class="baris" data-jejak="${x.id}"><span class="bulat" style="background:#c2185b;flex:none">${svg('jejak', 20)}</span><span><b>${aman(x.nama)}</b><small>${H.fTgl(x.mulai)}${x.simulasi ? ', simulasi' : ''}</small>${x.catatan?.bintang ? `<span class="bintang">${bintang(x.catatan.bintang)}</span>` : ''}</span><em>${H.fJarak(s.jarak)}</em></button>`; }).join('') : '<p class="kosong">Belum ada perjalanan selesai.</p>'}</div>${j.length ? eksporHtml() : ''}`;
}
const eksporHtml = () => `<div class="aksi" style="margin:0"><button class="btn putih" data-a="ekspor-geojson">${svg('unduh', 20)}Semua ke QGIS</button><button class="btn putih" data-a="ekspor-gpx">${svg('unduh', 20)}Semua ke GPX</button></div><p class="ket" style="margin-top:8px">Tersimpan di HP ini saja. Ekspor secara berkala supaya tidak hilang.</p>`;
function segTitik() {
  return `<div class="kartu">${titikku.length ? titikku.slice().reverse().map(t => barisLokasi(dariTitik(t))).join('') : '<p class="kosong">Belum ada titik. Tekan lama di peta untuk menandai lokasi, atau ambil foto saat merekam.</p>'}</div>${titikku.length ? eksporHtml() : ''}`;
}
let batalUnduh = null;
const adaKerangka = () => { try { return !!navigator.serviceWorker?.controller; } catch { return false; } };
const bisaSimpan = () => { try { return !!window.caches; } catch { return false; } };
async function halOffline() {
  const ada = await S.paketLengkap(), mb = Math.round(S.TOTAL / 1e6), kerangka = adaKerangka(); if (tab !== 'offline' || batalUnduh) { if (batalUnduh) tampilUnduh(); return; }
  $('hal').innerHTML = `<h1>${ada ? 'Peta offline siap' : 'Unduh peta offline'}</h1><p class="ket">${ada ? 'Peta, ketinggian, dan hitung rute bisa dipakai tanpa sinyal.' : 'Unduh sekali saat ada Wi-Fi, lalu peta seluruh Kaltim bisa dipakai tanpa sinyal.'}</p>
    <div class="kartu isi"><h3>Seluruh Kalimantan Timur</h3><p style="color:var(--redup)">${mb} MB: jalan, sungai, kampung, relief 3D, kontur, citra satelit, dan jaringan rute</p><div id="u-proses"></div><div class="aksi">${ada ? `<button class="btn merah" data-a="hapus-paket">${svg('hapus', 20)}Hapus dari HP</button>` : `<button class="btn utama" data-a="unduh">${svg('unduh', 20)}Unduh ${mb} MB</button>`}</div>${ada && !kerangka ? '<p class="catat">Aplikasinya sendiri belum tersimpan. Muat ulang halaman ini sekali selagi masih ada internet.</p>' : ''}</div>
    <div class="kartu isi"><h3>Pasang di layar utama</h3><ul class="daftar"><li>Android: buka menu titik tiga di Chrome, pilih “Tambahkan ke layar utama” atau “Instal aplikasi”.</li><li>iPhone: buka di Safari, tekan tombol Bagikan, pilih “Tambah ke Layar Utama”.</li></ul></div>
    <div class="kartu isi"><h3>Yang perlu diketahui</h3><ul class="daftar"><li>Rekaman berhenti kalau layar HP mati atau pindah ke aplikasi lain. Pakai tombol bulan saat merekam supaya layar gelap tetapi rekaman tetap jalan.</li><li>Ketinggian berasal dari data satelit berketelitian sekitar 76 m, jadi bisa meleset beberapa meter sampai puluhan meter di lereng curam.</li><li>Citra satelitnya dari tahun 2019 dengan ketelitian 120 m: cukup untuk melihat hutan, sungai, dan tambang, tetapi tidak sampai rumah atau jalan.</li><li>Jalur dan lokasi bisa sudah berubah. Jangan jadikan aplikasi ini satu-satunya penunjuk arah di hutan.</li></ul></div>
    <div class="kartu isi"><h3>Sumber data</h3><p style="color:var(--redup)">© OpenStreetMap contributors, Overture Maps Foundation. Ketinggian: Mapzen Terrain Tiles di AWS (SRTM, GMTED2010, ETOPO1). Citra satelit: Contains modified Copernicus data 2019 processed by Sentinel Hub, CC BY 4.0. Peta: MapLibre.</p></div>`;
}
function tampilUnduh(f = tampilUnduh.f ?? 0) { tampilUnduh.f = f; const el = $('u-proses'); if (!el) return; if (!el.firstChild) { el.innerHTML = '<div class="batang"><i></i></div><p></p>'; document.querySelector('[data-a=unduh]')?.setAttribute('hidden', ''); } el.querySelector('i').style.width = f * 100 + '%'; el.querySelector('p').textContent = `${Math.round(f * S.TOTAL / 1e6)} dari ${Math.round(S.TOTAL / 1e6)} MB`; }
async function unduh() {
  if (batalUnduh) return; if (!bisaSimpan()) { toast('Browser ini tidak bisa menyimpan peta. Pakai Chrome atau Safari lewat alamat https.', 7000); return; }
  batalUnduh = new AbortController(); tampilUnduh(0);
  try { await S.unduhPaket(tampilUnduh, batalUnduh.signal); toast('Peta offline siap dipakai'); }
  catch (e) { console.error(e); toast(e.name === 'QuotaExceededError' ? 'Memori HP tidak cukup' : 'Unduhan terputus. Coba lagi, bagian yang sudah selesai tidak diulang.', 7000); }
  batalUnduh = null; if (tab === 'offline') halOffline();
}

// ---------- 3D ----------
function set3d(ya, gerak = true) {
  $('b-3d').setAttribute('aria-pressed', ya); peta.setTerrain(ya ? { source: 'medan', exaggeration: 1.6 } : null);
  if (gerak) peta.easeTo({ pitch: ya ? 62 : 0, bearing: ya ? peta.getBearing() || -15 : 0, zoom: ya ? Math.max(peta.getZoom(), 9.5) : peta.getZoom(), duration: 1100 });
}

// ---------- Aksi ----------
function yakin(e, f) { const b = e.target.closest('button'); if (b.dataset.yakin) return f(); b.dataset.yakin = 1; b.textContent = 'Yakin hapus?'; }
const AKSI = {
  tutup: tutupLembar,
  'rencana-baru': () => { if (konsep) konsep.sembunyi = false; else konsep = rencanaBaru(); keTab('perjalanan'); }, 'lanjut-konsep': () => { konsep.sembunyi = false; halEditor(); },
  'batal-konsep': async () => { serapForm(); if (konsep.pos.length && !rencana.some(r => r.id === konsep.id)) konsep.sembunyi = true; else { konsep = null; await S.buang('kv', 'konsep').catch(() => {}); } halPerjalanan(); },
  'ke-rencana': () => { if (!konsep) { konsep = rencanaBaru(); if (sini()) konsep.pos.push({ nama: 'Lokasi saya', p: sini() }); } konsep.sembunyi = false; tambahPos(terpilih); },
  'pos-gps': async () => { serapForm(); if (!pos) { toast('Mencari sinyal GPS…'); try { await mulaiGps(); } catch { return; } } for (let i = 0; i < 40 && !pos; i++) await new Promise(o => setTimeout(o, 200)); if (pos && konsep) { konsep.pos.push({ nama: 'Lokasi saya', p: sini() }); simpanKonsep(); if (tab === 'perjalanan') halEditor(); } },
  'pos-peta': () => { serapForm(); keTab('peta'); toast('Ketuk tempat di peta atau tekan lama titik mana saja, lalu pilih “Jadikan pos”', 6000); },
  'tutup-rencana': () => { hapusRute(); tutupLembar(); }, 'mulai-rencana': () => mulaiRekam(null, terpilih.rencana), 'simulasi-rencana': () => mulaiSimulasi(terpilih.rencana),
  'ubah-rencana': () => { konsep = structuredClone(terpilih.rencana); hapusRute(); tutupLembar(); keTab('perjalanan'); },
  'bagi-rencana': () => bagiBerkas(namaBerkas(terpilih.rencana.nama) + '.gpx', rencanaKeGpx(terpilih.rencana), 'application/gpx+xml'),
  'hapus-rencana': e => yakin(e, async () => { const id = terpilih.rencana.id; await S.buang('rencana', id); rencana = rencana.filter(r => r.id !== id); hapusRute(); tutupLembar(); toast('Rencana dihapus'); }),
  'jadi-rencana': async () => { const j = terpilih.jejak, g = j.titik.map(p => [p[0], p[1]]), { potongPerPos } = await import('./impor.js'); const n = { ...rencanaBaru(), nama: j.nama, mode: 'kaki', impor: true, ...potongPerPos(g, j.cekin.map(c => ({ nama: c.nama, p: c.p }))) }; const s = H.statistik(j.titik), v = s.gerak ? s.jarak / s.gerak : 1.1; for (const e of n.etape) { await hitungEtape(e, 'kaki'); e.waktu = e.jarak / v; } n.dariJejak = true; n.pos = await Promise.all(n.pos.map(async q => ({ ...q, tinggi: await tinggiDi(...q.p) }))); await S.taruh('rencana', n); rencana.push(n); gambarJejak([]); bukaRencana(n); toast('Tersimpan sebagai rencana'); },
  impor: () => $('f-impor').click(), 'ubah-catatan': formCatatan,
  video: () => putarUlang(terpilih.jejak, true), 'bagi-video': () => videoJadi && bagiBerkas(`${namaBerkas(terpilih.jejak.nama)}.${videoJadi.type.includes('mp4') ? 'mp4' : 'webm'}`, videoJadi, videoJadi.type),
  'bagi-jejak': () => bagiBerkas(namaBerkas(terpilih.jejak.nama) + '.gpx', H.keGpx([terpilih.jejak], terpilih.jejak.cekin.map(c => ({ nama: c.nama, lon: c.p[0], lat: c.p[1], t: c.t }))), 'application/gpx+xml'),
  rute: () => buatRute(terpilih), 'gps-rute': async () => { const d = terpilih; try { await mulaiGps(); } catch { return; } asalManual = null; const cek = setInterval(() => { if (pos) { clearInterval(cek); buatRute(d); } }, 200); },
  'tutup-rute': () => { const d = rute?.tuju; hapusRute(); d ? buka(d, false) : tutupLembar(); },
  'mulai-rute': () => { if (asalManual) { toast('Rute akan dihitung ulang dari posisi GPS Anda'); asalManual = null; } mulaiRekam(); }, simulasi: mulaiSimulasi,
  bagi: () => bagikan(terpilih.nama, terpilih.p), 'simpan-titik': () => formTitik(terpilih.p, terpilih.kat ? terpilih.nama : ''),
  'hapus-titik': async () => { const id = terpilih.id; await S.buang('titik', id); for (const f of await S.semua('foto')) if (f.titik === id && !f.jejak) await S.buang('foto', f.id); titikku = titikku.filter(t => t.id !== id); gambarTitik(); tutupLembar(); toast('Titik dihapus'); },
  selesai: selesaiRekam, jeda: () => { rekam.jeda = !rekam.jeda; if (!rekam.jeda) rekam.putus = true; panelRekam(); }, foto: () => $('f-foto').click(),
  tandai: () => sini() ? formTitik(sini()) : toast('Posisi GPS belum ada'), gelap: () => { $('gelap').hidden = false; panelRekam(); },
  'tutup-jejak': () => { gambarJejak([]); tutupLembar(); }, replay: () => putarUlang(terpilih.jejak),
  'hapus-jejak': e => yakin(e, async () => { await S.buang('jejak', terpilih.jejak.id); gambarJejak([]); tutupLembar(); toast('Perjalanan dihapus'); }),
  'ekspor-geojson': async () => unduhFail('jelajah-kaltim.geojson', H.keGeojson(await S.semua('jejak'), titikku), 'application/geo+json'),
  'ekspor-gpx': async () => unduhFail('jelajah-kaltim.gpx', H.keGpx(await S.semua('jejak'), titikku), 'application/gpx+xml'),
  unduh, 'hapus-paket': async () => { await S.hapusPaket(); lepasPaket(); halOffline(); toast('Peta offline dihapus'); },
};
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if (d.a) AKSI[d.a]?.(e);
  else if (d.seg) { segmen = d.seg; halPerjalanan(); }
  else if (d.kurun) { kurun = d.kurun; halPerjalanan(); }
  else if (d.rencana) bukaRencana(rencana.find(r => r.id === d.rencana));
  else if (d.pos) { serapForm(); const i = +d.i, p = konsep.pos; if (d.pos === 'atas') [p[i - 1], p[i]] = [p[i], p[i - 1]]; else p.splice(i, 1); simpanKonsep(); halEditor(); }
  else if (d.bintang) { const w = b.parentElement; w.dataset.n = d.bintang; w.innerHTML = bintang(+d.bintang, true); }
  else if (d.kondisi) b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') !== 'true');
  else if (d.id && b.closest('#k-hasil')) { serapForm(); const l = temukan(d.id); konsep.pos.push({ nama: l.nama, p: l.p }); simpanKonsep(); halEditor(); }
  else if (d.t) keTab(d.t);
  else if (d.k != null) { filter = d.k || null; const x = $('chip').scrollLeft; gambarChip(); $('chip').scrollLeft = x; gambarPoi(); }
  else if (d.id) { const l = temukan(d.id); $('hasil').hidden = true; $('cari').blur(); if (l) { if (KAT[l.kat] && !WISATA.includes(l.kat)) { filter = l.kat; gambarChip(); gambarPoi(); } buka(l); } }
  else if (d.jejak) S.ambil('jejak', d.jejak).then(j => j && bukaJejak(j));
  else if (d.mode) { mode = d.mode; buatRute(rute.tuju, rute.asal); }
  else if (d.asal) { asalManual = temukan(d.asal); buatRute(terpilih, asalManual.p); }
});
document.addEventListener('submit', e => { if (e.target.id === 'f-titik') simpanTitik(e); if (e.target.id === 'f-rencana') simpanRencana(e); if (e.target.id === 'f-catatan') simpanCatatan(e); });
document.addEventListener('change', e => { if (e.target.id === 'j-kab') { jKab = e.target.value; halJelajah(); } if (e.target.id === 'j-kat') { jKat = e.target.value; halJelajah(); } });
document.addEventListener('input', e => { if (e.target.id !== 'k-cari') return; const h = cari(e.target.value), k = $('k-hasil'); k.hidden = e.target.value.trim().length < 2; k.innerHTML = h.length ? h.slice(0, 8).map(barisLokasi).join('').replaceAll('<button', '<button type="button"') : '<p class="kosong">Tidak ketemu. Coba nama yang lebih pendek.</p>'; });
document.addEventListener('keydown', e => { if (e.target.id === 'k-cari' && e.key === 'Enter') { e.preventDefault(); $('k-hasil').querySelector('button')?.click(); } });
$('f-impor').onchange = e => { imporBerkas(e.target.files[0]); e.target.value = ''; };
$('f-foto').onchange = e => { simpanFoto(e.target.files[0]); e.target.value = ''; };
$('gelap').ondblclick = () => { $('gelap').hidden = true; };
$('chip').addEventListener('wheel', e => { if (!e.deltaX) { $('chip').scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });
let ketuk = 0; $('gelap').addEventListener('touchend', () => { const n = Date.now(); if (n - ketuk < 450) setTimeout(() => { $('gelap').hidden = true; }, 60); ketuk = n; });
let cariT; $('cari').oninput = $('cari').onfocus = () => { clearTimeout(cariT); cariT = setTimeout(() => {
  const q = $('cari').value, h = cari(q); $('cari-hapus').hidden = !q; $('hasil').hidden = q.trim().length < 2;
  $('hasil').innerHTML = h.length ? h.map(barisLokasi).join('') : '<p class="kosong">Tidak ketemu. Coba nama yang lebih pendek.</p>'; }, 90); };
$('cari').onkeydown = e => { if (e.key === 'Enter') $('hasil').querySelector('button')?.click(); };
$('cari-hapus').onclick = () => { $('cari').value = ''; $('hasil').hidden = true; $('cari-hapus').hidden = true; };
$('b-3d').onclick = () => set3d($('b-3d').getAttribute('aria-pressed') !== 'true');
$('b-satelit').onclick = () => { const y = $('b-satelit').getAttribute('aria-pressed') !== 'true'; $('b-satelit').setAttribute('aria-pressed', y); aturSatelit(peta, y); };
$('b-lokasi').onclick = tekanLokasi; $('b-rekam').onclick = () => mulaiRekam();
$('b-utara').onclick = () => peta.easeTo({ bearing: 0, duration: 500 });

// ---------- Mulai ----------
async function mulai() {
  $('ik-cari').innerHTML = svg('cari'); $('cari-hapus').innerHTML = svg('x', 20); $('b-lokasi').innerHTML = svg('lokasi', 24); $('b-satelit').innerHTML = `${svg('lapis', 21)}<small>Satelit</small>`; keTab('peta'); gambarChip();
  try { navigator.serviceWorker?.register('sw.js').catch(e => console.warn('Mode offline tidak aktif:', e.message)); } catch { /* halaman berjalan di bingkai yang tidak mengizinkannya */ }
  await Promise.all([muatData(), buatPeta('peta').then(p => { peta = p; })]);
  if (location.hostname === 'localhost') window.__peta = peta;
  [titikku, rencana, konsep] = await Promise.all([S.semua('titik'), S.semua('rencana'), S.ambil('kv', 'konsep').then(k => k ? { ...k, sembunyi: true } : null)]); gambarPoi(); gambarTitik(); tataTombol();
  peta.on('dragstart', () => { ikut = false; tandaLokasi(); });
  peta.on('rotate', () => { $('b-utara').hidden = Math.abs(peta.getBearing()) < 1; $('b-utara').firstChild.style.transform = `rotate(${-peta.getBearing()}deg)`; });
  peta.on('click', e => {
    $('hasil').hidden = true; $('cari').blur(); if (replay) { const j = replay.j; berhentiReplay(); bukaJejak(j); return; }
    if (rute || terpilih?.form || terpilih?.jejak || terpilih?.rencana) return;
    const r = 14, f = peta.queryRenderedFeatures([[e.point.x - r, e.point.y - r], [e.point.x + r, e.point.y + r]], { layers: ['titik', 'poi', 'poi-bulat'] })[0];
    if (f) buka(temukan(f.properties.id), false); else if (!$('lembar').hidden) tutupLembar();
  });
  const tahan = p => { if (rute || replay) return; navigator.vibrate?.(30); buka({ nama: 'Titik di peta', jenis: 'Pilihan Anda', p: [p.lng, p.lat] }, false); };
  let th; peta.on('touchstart', e => { clearTimeout(th); if (e.points.length === 1) th = setTimeout(() => tahan(e.lngLat), 600); });
  for (const n of ['touchend', 'touchcancel', 'move']) peta.on(n, () => clearTimeout(th)); peta.on('contextmenu', e => { if (e.originalEvent.pointerType !== 'touch') tahan(e.lngLat); });
  $('muat').remove();
  const aktif = await S.ambil('kv', 'aktif'); if (aktif?.titik?.length > 1) { rekam = aktif; await selesaiRekam(); toast('Rekaman yang terputus tadi sudah diselamatkan', 6000); }
}
mulai().catch(e => { console.error(e); $('muat-teks').textContent = navigator.onLine ? 'Peta gagal dibuka. Muat ulang halaman, atau coba Chrome versi terbaru.' : 'Belum bisa dibuka tanpa internet. Buka sekali dulu saat ada sinyal.'; });
