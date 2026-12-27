// Penyimpanan di HP: jejak, titik, foto (IndexedDB) dan paket peta offline (Cache API)
const NAMA = 'jelajah-kaltim';
let _db;
function db() {
  return _db ??= new Promise((ok, no) => {
    const r = indexedDB.open(NAMA, 2);
    r.onupgradeneeded = () => {
      const ada = r.result.objectStoreNames;
      for (const s of ['jejak', 'titik', 'foto', 'rencana']) if (!ada.contains(s)) r.result.createObjectStore(s, { keyPath: 'id' });
      if (!ada.contains('kv')) r.result.createObjectStore('kv');
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => { _db = null; no(r.error); };
  });
}
async function op(toko, mode, f) {
  const d = await db();
  return new Promise((ok, no) => {
    const t = d.transaction(toko, mode), q = f(t.objectStore(toko));
    t.oncomplete = () => ok(q?.result);
    t.onerror = t.onabort = () => no(t.error);
  });
}
export const semua = toko => op(toko, 'readonly', s => s.getAll()).catch(() => []);
export const ambil = (toko, id) => op(toko, 'readonly', s => s.get(id)).catch(() => undefined);
export const taruh = (toko, nilai, kunci) => op(toko, 'readwrite', s => s.put(nilai, kunci));
export const buang = (toko, id) => op(toko, 'readwrite', s => s.delete(id));

// ---------- Paket peta ----------
// Naikkan angka PAKET hanya kalau isi folder data/ berubah: pengguna harus mengunduh ulang.
export const PAKET = 'peta-kaltim-2';
export const BERKAS = [
  { url: 'data/peta.pmtiles', besar: 11321358 },
  { url: 'data/ketinggian.pmtiles', besar: 21511604 },
  { url: 'data/satelit.pmtiles', besar: 4358926 },
  { url: 'data/jalan.bin', besar: 3606700 },
];
export const TOTAL = BERKAS.reduce((a, b) => a + b.besar, 0);

export async function dariPaket(url) {
  try { return await (await (await caches.open(PAKET)).match(url))?.blob(); } catch { return undefined; }
}
export async function paketLengkap() {
  for (const b of BERKAS) if ((await dariPaket(b.url))?.size !== b.besar) return false;
  return true;
}
export async function unduhPaket(kabar, sinyal) {
  for (const k of await caches.keys()) if (k.startsWith('peta-kaltim-') && k !== PAKET) await caches.delete(k); // paket lama
  const c = await caches.open(PAKET);
  await navigator.storage?.persist?.().catch(() => {});
  let sudah = 0;
  for (const b of BERKAS) {
    if ((await dariPaket(b.url))?.size === b.besar) { sudah += b.besar; kabar(sudah / TOTAL); continue; }
    const r = await fetch(b.url, { signal: sinyal });
    if (!r.ok) throw new Error('Server menjawab ' + r.status);
    const potong = [], baca = r.body.getReader();
    let n = 0;
    for (;;) {
      const { done, value } = await baca.read();
      if (done) break;
      potong.push(value); n += value.length;
      kabar((sudah + n) / TOTAL);
    }
    if (n !== b.besar) throw new Error('Unduhan terpotong');
    await c.put(b.url, new Response(new Blob(potong)));
    sudah += n;
  }
}
export const hapusPaket = () => caches.delete(PAKET);
