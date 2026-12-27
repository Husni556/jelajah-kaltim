// Hitung rute di HP, tanpa server. Jaringan jalan dibaca dari data/jalan.bin
let N, M, X, Y, A, B, K, P, S0, SX, SY, awal, isi, komp, utama;
function muat(buf) {
  const u = new Uint8Array(buf); let o = 0;
  const v = () => { let r = 0, m = 1, b; do { b = u[o++]; r += (b & 127) * m; m *= 128; } while (b & 128); return r % 2 ? -(r + 1) / 2 : r / 2; };
  N = v(); M = v();
  X = new Float64Array(N); Y = new Float64Array(N);
  let x = 0, y = 0;
  for (let i = 0; i < N; i++) { x += v(); y += v(); X[i] = x / 1e5; Y[i] = y / 1e5; }
  A = new Int32Array(M); B = new Int32Array(M); K = new Uint8Array(M); P = new Float64Array(M); S0 = new Int32Array(M + 1);
  const sx = [], sy = []; let a = 0;
  for (let i = 0; i < M; i++) {
    a += v(); A[i] = a; B[i] = a + v(); K[i] = v(); P[i] = v();
    let n = v(), px = Math.round(X[a] * 1e5), py = Math.round(Y[a] * 1e5);
    while (n-- > 0) { px += v(); py += v(); sx.push(px / 1e5); sy.push(py / 1e5); }
    S0[i + 1] = sx.length;
  }
  SX = Float64Array.from(sx); SY = Float64Array.from(sy);
  awal = new Int32Array(N + 1);
  for (let i = 0; i < M; i++) { awal[A[i] + 1]++; awal[B[i] + 1]++; }
  for (let i = 0; i < N; i++) awal[i + 1] += awal[i];
  isi = new Int32Array(2 * M); const pos = awal.slice();
  for (let i = 0; i < M; i++) { isi[pos[A[i]]++] = i; isi[pos[B[i]]++] = i; }
}
// km/jam per kelas jalan 1..9; 0 = tidak boleh lewat
const LAJU = { mobil: [0, 80, 45, 40, 35, 30, 22, 18, 12, 0], motor: [0, 0, 45, 40, 38, 32, 25, 20, 16, 0], kaki: [0, 0, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.2, 4] };
let modeKomp;
function komponen(mode) { // bagian jaringan yang saling tersambung untuk mode ini
  if (modeKomp === mode) return;
  const L = LAJU[mode]; komp = new Int32Array(N).fill(-1); let id = 0, besar = 0;
  const t = new Int32Array(N);
  for (let s = 0; s < N; s++) {
    if (komp[s] >= 0) continue;
    let n = 1, h = 0; t[0] = s; komp[s] = id;
    while (h < n) { const q = t[h++]; for (let i = awal[q]; i < awal[q + 1]; i++) { const e = isi[i]; if (!L[K[e]]) continue; const w = A[e] === q ? B[e] : A[e]; if (komp[w] < 0) { komp[w] = id; t[n++] = w; } } }
    if (n > besar) { besar = n; utama = id; } id++;
  }
  modeKomp = mode;
}
const kyl = 110574;
function bentuk(e) { const p = [[X[A[e]], Y[A[e]]]]; for (let i = S0[e]; i < S0[e + 1]; i++) p.push([SX[i], SY[i]]); p.push([X[B[e]], Y[B[e]]]); return p; }
function dekat(p, mode, k) { // ruas terdekat; k = komponen yang boleh dipakai
  const L = LAJU[mode], kx = Math.cos(p[1] * Math.PI / 180) * 111320; let min = Infinity, h = null;
  for (let e = 0; e < M; e++) {
    if (!L[K[e]] || (k >= 0 && komp[A[e]] !== k)) continue;
    let ax = (X[A[e]] - p[0]) * kx, ay = (Y[A[e]] - p[1]) * kyl;
    if (Math.hypot(ax, ay) - P[e] > min) continue;
    const z = S0[e + 1]; let lalu = 0;
    for (let i = S0[e]; i <= z; i++) {
      const bx = ((i < z ? SX[i] : X[B[e]]) - p[0]) * kx, by = ((i < z ? SY[i] : Y[B[e]]) - p[1]) * kyl;
      const dx = bx - ax, dy = by - ay, q = dx * dx + dy * dy, l = Math.sqrt(q), t = q ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / q)) : 0;
      const d = Math.hypot(ax + t * dx, ay + t * dy);
      if (d < min) { min = d; h = { e, i: i - S0[e], dari: lalu + t * l, titik: [p[0] + (ax + t * dx) / kx, p[1] + (ay + t * dy) / kyl] }; }
      lalu += l; ax = bx; ay = by;
    }
    if (h?.e === e) h.panjang = lalu;
  }
  if (h) { h.jauh = min; h.f = h.panjang ? h.dari / h.panjang : 0; }
  return h;
}
function cari(a, b, mode) {
  komponen(mode); const L = LAJU[mode];
  let s = dekat(a, mode, -1), t = dekat(b, mode, -1); if (!s || !t) return null;
  if (komp[A[s.e]] !== komp[A[t.e]]) { // salah satu menempel di jalan yang terputus dari jaringan
    const calon = [komp[A[s.e]], komp[A[t.e]], utama].map(k => { const p = dekat(a, mode, k), q = dekat(b, mode, k); return { p, q, d: p.jauh + q.jauh }; });
    const c = calon.sort((x, y) => x.d - y.d)[0]; s = c.p; t = c.q;
  }
  const potong = (h, ke) => { const g = bentuk(h.e); return ke ? [h.titik, ...g.slice(h.i + 1)] : [h.titik, ...g.slice(0, h.i + 1).reverse()]; };
  if (s.e === t.e) {
    const g = bentuk(s.e), maju = s.dari <= t.dari, m = maju ? g.slice(s.i + 1, t.i + 1) : g.slice(t.i + 1, s.i + 1).reverse();
    const d = P[s.e] * Math.abs(s.f - t.f);
    return hasil([s.titik, ...m, t.titik], d, d / (L[K[s.e]] / 3.6), s, t, { [K[s.e]]: d });
  }
  const vmax = Math.max(...L) / 3.6, kx = Math.cos(b[1] * Math.PI / 180) * 111000, H = i => Math.hypot((X[i] - t.titik[0]) * kx, (Y[i] - t.titik[1]) * 110500) / vmax * .995;
  const G = new Float64Array(N).fill(Infinity), dr = new Int32Array(N).fill(-1), beres = new Uint8Array(N);
  const hk = [], hv = []; // antrean prioritas
  const masuk = (k, v) => { let i = hk.length; while (i > 0) { const p = (i - 1) >> 1; if (hk[p] <= k) break; hk[i] = hk[p]; hv[i] = hv[p]; i = p; } hk[i] = k; hv[i] = v; };
  const keluar = () => { const r = hv[0], k = hk.pop(), v = hv.pop(), n = hk.length; if (n) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && hk[c + 1] < hk[c]) c++; if (hk[c] >= k) break; hk[i] = hk[c]; hv[i] = hv[c]; i = c; } hk[i] = k; hv[i] = v; } return r; };
  const w = e => P[e] / (L[K[e]] / 3.6);
  for (const [n, f] of [[A[s.e], s.f], [B[s.e], 1 - s.f]]) { G[n] = Math.min(G[n], w(s.e) * f); masuk(G[n] + H(n), n); }
  let akhir = Infinity, tiba = -1;
  while (hk.length) {
    if (hk[0] >= akhir) break;
    const n = keluar(); if (beres[n]) continue; beres[n] = 1;
    for (const [u, f] of [[A[t.e], t.f], [B[t.e], 1 - t.f]]) if (u === n && G[n] + w(t.e) * f < akhir) { akhir = G[n] + w(t.e) * f; tiba = n; }
    for (let i = awal[n]; i < awal[n + 1]; i++) {
      const e = isi[i]; if (!L[K[e]]) continue; const m = A[e] === n ? B[e] : A[e], g = G[n] + w(e);
      if (g < G[m]) { G[m] = g; dr[m] = e; masuk(g + H(m), m); }
    }
  }
  if (tiba < 0) return null;
  const jalur = []; let n = tiba, d = 0; const kelas = {};
  const tambah = (e, m) => { d += m; kelas[K[e]] = (kelas[K[e]] || 0) + m; };
  while (dr[n] >= 0) { const e = dr[n], b2 = B[e] === n; const g = bentuk(e); jalur.push(b2 ? g : g.reverse()); tambah(e, P[e]); n = b2 ? A[e] : B[e]; }
  const kepala = potong(s, n === B[s.e]); tambah(s.e, P[s.e] * (n === B[s.e] ? 1 - s.f : s.f));
  const ekor = potong(t, tiba === B[t.e]).reverse(); tambah(t.e, P[t.e] * (tiba === B[t.e] ? 1 - t.f : t.f));
  const g = [...kepala]; for (const j of jalur.reverse()) g.push(...j.slice(1)); g.push(...ekor.slice(1));
  return hasil(g, d, akhir, s, t, kelas);
}
const hasil = (garis, jarak, waktu, s, t, kelas) => ({ garis, jarak, waktu, awalJauh: s.jauh, akhirJauh: t.jauh, kelas });
self.onmessage = e => {
  const { id, buf, a, b, mode } = e.data;
  try { if (buf) { muat(buf); self.postMessage({ id, ok: true, n: N }); } else self.postMessage({ id, ok: true, rute: cari(a, b, mode) }); }
  catch (x) { self.postMessage({ id, ok: false, galat: String(x) }); }
};
