// Menyimpan kerangka aplikasi supaya tetap terbuka tanpa internet.
// Naikkan VERSI setiap kali ada berkas aplikasi yang diubah, supaya HP mengambil versi baru.
const VERSI = 'app-2';
const KERANGKA = ['./', 'index.html', 'gaya.css', 'app.js', 'peta.js', 'simpan.js', 'hitung.js', 'ikon.js', 'rute-worker.js', 'impor.js', 'video.js',
  'manifest.webmanifest', 'data/titik.json', 'data/sekitar.json', 'ikon/ikon-192.png', 'ikon/ikon-512.png',
  'lib/maplibre-gl.mjs', 'lib/maplibre-gl-worker.mjs', 'lib/maplibre-gl.css', 'lib/maplibre-contour.js', 'lib/pmtiles.js',
  'lib/barlow-500.woff2', 'lib/barlow-600.woff2', 'lib/barlow-700.woff2'];

self.addEventListener('install', e => e.waitUntil(
  caches.open(VERSI).then(c => c.addAll(KERANGKA.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())));

self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('app-') && n !== VERSI).map(n => caches.delete(n)))).then(() => self.clients.claim())));

self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || e.request.headers.has('range')) return;
  e.respondWith(caches.open(VERSI).then(async c =>
    (await c.match(e.request, { ignoreSearch: true }))
    || (e.request.mode === 'navigate' && await c.match('index.html'))
    || fetch(e.request)));
});
