# Jelajah Kaltim

Peta offline 3D Kalimantan Timur untuk HP: cari wisata dan fasilitas, hitung rute, susun rencana dengan pos, rekam jejak GPS, check-in otomatis, catatan perjalanan, foto berlokasi, putar ulang jejak, ekspor ke QGIS.

## Memasang di GitHub Pages

1. Buat repositori baru di https://github.com/new, misalnya `jelajah-kaltim`, pilih **Public**.
2. Tekan **uploading an existing file**, lalu seret **semua isi** folder ini (bukan foldernya), termasuk folder `data`, `lib`, dan `ikon`. Tekan **Commit changes**.
3. Buka **Settings > Pages**, pada **Branch** pilih `main` dan `/ (root)`, tekan **Save**.
4. Tunggu beberapa menit, lalu buka `https://NAMA-ANDA.github.io/jelajah-kaltim/` di HP.
5. Di aplikasi buka tab **Offline**, tekan **Unduh**, lalu tambahkan ke layar utama.

Aplikasi harus dibuka lewat alamat https. Membuka `index.html` langsung dari folder tidak akan jalan.

## Kalau mengubah berkas

- Mengubah tampilan atau kode: naikkan `VERSI` di `sw.js`.
- Mengganti isi folder `data`: naikkan `PAKET` di `simpan.js`, dan sesuaikan angka `besar` (ukuran berkas dalam byte).

## Sumber data dan lisensi

- Jalan, batas, wisata, fasilitas, sungai, kampung: © OpenStreetMap contributors (ODbL), Overture Maps Foundation.
- Ketinggian: Mapzen Terrain Tiles di AWS (SRTM, GMTED2010, ETOPO1).
- Citra satelit: Contains modified Copernicus data 2019 processed by Sentinel Hub (Sentinel-2 L2A 120m Mosaic, CC BY 4.0).
- Pustaka: MapLibre GL JS, PMTiles, maplibre-contour (BSD-3), ikon Lucide (ISC), huruf Barlow (OFL).
