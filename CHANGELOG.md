# Changelog Cove

Semua perubahan penting di catat di sini.

## [0.4.4] - Ganti nama: EcoBox menjadi Cove

Nama "Cove" dipilih (bahasa Inggris untuk teluk kecil yang terlindung),
menggambarkan pulau dengan danau di lembah.

### Diubah
- `index.html`: judul tab, meta description, label kanvas, teks loading.
- `manifest.webmanifest`: `name` dan `short_name`.
- `metadata.json`, `src/i18n/id.json`, `src/i18n/en.json` (`app.title`).
- `src/core/logger.js`: prefix log menjadi `[Cove]`.
- `src/main.js`: teks error + memakai `config.brandName`.
- `src/ui/panels/help.js`, `src/ui/landscape-guard.js`, `src/lib/firebase.js`.
- `config/game.config.json`: tambah `brandName: "Cove"` supaya nama hanya
  didefinisikan di satu tempat.
- CSS: `.ecobox-ui` menjadi `.cove-ui`; `package.json` name menjadi `cove`.
- Dokumentasi: README, DESIGN, BALANCE, ROADMAP, CONTRIBUTING, CI, blueprint
  Firebase.

### Sengaja TIDAK diubah
- Kunci penyimpanan `ecobox_save_*` di `src/save/slots.js` tetap dipakai agar
  save pemain lama tidak hilang.

## [0.4.3] - Perbaikan besar: gerak & zoom jadi mulus
Laporan: "game susah digerakkan, nge-crash, berat". Penyebabnya bukan satu bug,
tapi empat hal yang saling menumpuk.

### Penyebab & perbaikan
- **Cache dibangun ulang tiap frame.** Anggaran byte selalu mentok, dan
  eviction "paling lama dipakai" ikut membuang ubin yang sedang tampil.
  Akibatnya ratusan ubin dibangun ulang SETIAP frame (terukur 971 -> 979 ubin
  baru per frame). Sekarang ubin yang dipakai frame ini tidak pernah dibuang,
  dan kandidat dipilih dari yang paling jauh dari kamera.
- **Zoom-out menggambar 9216 ubin.** Pada zoom 0.45 bbox culling menutupi
  seluruh peta. Ditambah *mode peta*: di bawah zoom 0.62 seluruh pulau digambar
  sebagai satu thumbnail (satu `drawImage`), dibangun sekali per dunia.
- **Culling per diagonal tidak bisa memotong layar.** Diganti urutan
  baris-per-baris + batas keras `MAX_TILES_PER_FRAME`, sehingga ubin di luar
  layar benar-benar dilewati.
- **Pohon dikumpulkan O(n^2)** (memindai seluruh list per ubin). Sekarang
  dikelompokkan per baris sekali, digambar per kelompok 6 baris agar pohon di
  balik bukit tetap tertutup dengan benar.

### Ditambah
- **Kualitas adaptif**: bila frame > 26 ms terus-menerus, rasio piksel turun
  bertahap (min 0.55); naik lagi setelah 90 frame lancar. Ini yang membuat
  perangkat lambat tetap bisa dimainkan.
- Cache byte dinaikkan ke 176 MB *hanya untuk kasus ekstrem*, tetapi karena
  eviction kini sadar-layar, pemakaian nyata jauh di bawahnya.

### Hasil pengukuran (Node, tanpa biaya rasterisasi)
| zoom | sebelum | sesudah |
| --- | --- | --- |
| 1.35 (normal) | 33 ms | **1.0 ms** |
| 0.85 | 35 ms | 2.8 ms |
| 0.55 (zoom-out) | ~50 ms | **0.02 ms** |
| geser kamera | - | 0.8-2.8 ms |

Tes: 18/18 lulus; boot + 90 frame di DOM tiruan tanpa exception.

### Diperbaiki juga
- `camera.centerOnTile` dipanggil sebelum viewport diketahui -> clamp memaksa
  `x = 0` sehingga peta terlihat bergeser. Kini viewport diset lebih dulu.
- Bug fatal di `start()`: pemanggilan `reportFrame` memakai variabel yang tidak
  ada dan membuat game gagal start.

## [0.4.2] - Peta 2x lebih luas (96 x 96)
Permintaan: "luaskan mapnya sebesar 2x lipat".

### Diubah
- `config/game.config.json`: `gridWidth`/`gridHeight` 48 -> **96**. Peta kini
  9216 ubin (4x luas area, 2x panjang tiap sisi).
- Generator tetap stabil di ukuran baru: tepi kering (0 ubin air di tepi),
  danau + `deepWater` ada, `maxStep` ~6-7 px, generate 120-300 ms.

### Diperbaiki (ditemukan saat uji peta besar)
- **Kebocoran memori cache medan.** `padTop` dulu memakai tinggi gunung
  TERTINGGI seluruh peta, sehingga tiap kanvas ubin setinggi ~544 px (272 KB)
  dan `MAX_TILES = 2400` berpotensi memakai **~637 MB RAM** - mustahil di HP
  4 GB. Sekarang padding dihitung per ubin (hanya setinggi ubin itu sendiri):
  rata-rata 15 KB/ubin saat zoom jauh, 60 KB saat dekat.
- **Eviction berbasis byte** (`BUDGET_BYTES = 72 MB`), bukan hanya jumlah ubin.
- **Resolusi mengikuti zoom**: supersampling 2x hanya saat dekat; zoom jauh
  memakai 1x sehingga memori turun 4x.
- **Lubang putih & "sisik cokelat" di lereng**: padding atas dibatasi 48 px
  padahal ada ubin setinggi 50 px di atas air, sehingga puncaknya terpotong.
  Batas itu dihapus.
- Tebing hanya digambar di bibir air/tepi peta (`lowSideIsWater`), tidak lagi
  di tengah daratan.
- Sudut tebing tidak lagi dihitung dengan tanda salah (`-Math.min(...)`).

## [0.4.1] - Detail Permukaan: rumput, tebing, air, pohon
Permintaan: "suasana rumput, pohon, bukit, air, tanah kurang detail". Versi ini
menambah tekstur nyata pada semua permukaan, tanpa biaya per frame.

### Ditambah
- `src/render/terrain-detail.js` (baru): detail permukaan murah, digambar sekali
  ke kanvas ubin lalu di-blit.
  - `paintGroundDetail`: bintik gelap/terang, rumpun rumput 1-4 helai dengan
    kemiringan & tinggi acak per ubin (tidak berpola), butir pasir, kerikil.
  - `paintCliffDetail`: lapisan sedimen ter-klip, retakan, bayangan atas tebing.
  - `paintWaterDetail`: riak melengkung + kilau tipis.
- Pencahayaan lereng dihitung dari **beda pusat titik sudut**, jadi kontinu
  antar ubin (sebelumnya per ubin -> terlihat blok).
- Tessellation pita adaptif: `SUBDIV_NEAR=12`, `SUBDIV_FAR=7`, 6 kolom per pita.
  Permukaan melengkung halus di zoom dekat maupun jauh.
- Garis pantai kini ditentukan oleh **tinggi sub-sel**, bukan status ubin.
  Danau mengikuti kontur, tidak lagi berbentuk berlian berundak.
- `paintGroundDetail`/`paintCliffDetail` dipanggil dari cache ubin, sehingga
  biaya render per frame tetap satu `drawImage` per ubin.
- Bayangan pohon memanjang sesuai arah matahari + inti bayangan di kaki pohon.
- Pohon & batu digambar ulang: pinus berlapis runcing, rimba berblok rimbun,
  batu berfaset dengan lumut.

### Diperbaiki
- Tepi peta tidak lagi tergenang: generator mengangkat tepi dengan ramp halus
  bila tepi lebih rendah dari level danau.
- Bercak air di tanah kering dihilangkan (sub-sel air hanya di ubin pantai).
- Faset segitiga/segi besar pada medan dihilangkan lewat pencahayaan kontinu.
- Limiter `clampSlope` tidak lagi melonggarkan 2x yang meninggalkan tanjakan
  linear panjang ("pita").
- `limitSlope` tidak dipanggil setelah ramp tepi (akan meratakan dasar danau).

### Catatan performa
- Build cache ubin diukur lewat jumlah operasi gambar (bukan waktu dinding):
  ~78 fill/ubin di zoom dekat, ~48 fill/ubin di zoom jauh. Cache dibuang dan
  dibangun ulang saat tingkat LOD berubah (zoom melewati 0.85).

## [0.4.0] - Medan 3D Sejati (heightmap)

### Ditambahkan
- **Heightmap di `src/world/grid.js`**: `heights` (Float32Array titik sudut),
  `cornerHeight`, `setCornerHeight`, `heightAt` (bilinear), `maxHeight`.
  Tinggi dihitung per TITIK SUDUT ubin, jadi tanah mengalir mulus dan tidak
  lagi bertangga per petak.
- **`src/render/mesh.js`**: normal permukaan, model cahaya matahari
  (`lightFactor`), `tileMesh`, `waterDepth`, `SEA_EPSILON`.
- **`src/render/terrain-paint.js`**: `buildColorField` — warna titik sudut =
  rata-rata 4 ubin di sekelilingnya + mottling noise, sehingga transisi
  rumput → pasir → air tidak terlihat sebagai kotak. Plus `waterCornerHex`
  untuk gradasi kedalaman danau.
- **`src/render/terrain-cache.js`**: tiap ubin dipra-render ke canvas kecil
  (tessellation 6x6 segitiga, supersampling 2x, dinding tebing, bintik rumput),
  lalu cukup `drawImage` per ubin saat menggambar frame. Ini yang menghilangkan
  pola kotak/garis diagonal dan tetap ringan di HP RAM 4GB.
- **Generator v3-v5**: fBm 3 oktaf + bukit gaussian, cekungan danau mangkuk
  halus, sungai yang mengalir menurun mengikuti kontur, `limitSlope` +
  `clampSlope` agar tidak ada dinding curam, dan pengeringan tepi peta.
  Air memakai model per-cekungan (danau/sungai punya level sendiri).
- **Tes baru**: heightmap mulus (selisih tinggi antar sudut < 14 px), ubin air
  selalu di bawah garis air, dan tidak ada ubin air di tepi peta.

### Diperbaiki
- Pola papan catur / pita diagonal pada tanah (gradien per segitiga diganti
  cache per ubin).
- Danau yang tidak tergenang dan sungai yang menghilang setelah penghalusan.
- Dinding setinggi 60+ px di tepi danau/sungai akibat pemotongan `Math.min`.
- Pohon yang tampak seperti bayangan gelap (bayangan terlalu pekat, semak
  terlalu gelap) serta tinggi pohon yang terlalu kecil.

### Diubah
- Tipe ubin `mountain` dihapus; ketinggian sekarang murni dari heightmap.

## [0.3.0] - Padang Isometrik (versi kosong)

### Ditambahkan
- **Renderer isometrik nyata** (`src/render/renderer.js`): tanah berbentuk belah
  ketupat 2:1 (64x32), tebing/ketinggian, garis pantai berbusa, riak air, kisi
  isometrik opsional, sorotan ubin, slab dasar seperti diorama.
- **`src/render/iso.js`**: proyeksi tile <-> piksel (bolak-balik persis),
  helper warna, `tileNoise` deterministik, `smoothNoise` untuk pola besar.
- **`src/render/props.js`**: pohon, pinus, semak, batu, rumput liar digambar
  vektor Canvas, dipra-render ke atlas kecil (drawImage) supaya ringan di HP.
- **`src/render/camera.js`**: kamera pan, cubit-zoom di titik jari, roda mouse,
  lemparan (inertia), batas dunia, `fitZoom` untuk melihat seluruh peta.
- **`src/render/tileset.js`**: warna permukaan/tebing per jenis tanah, tanpa emoji.
- **`src/render/minimap.js`**: peta kecil + kotak area pandang, klik untuk pindah.
- **`src/world/generator.js`**: generator ber-seed — bukit landai, rimbunan
  hutan, danau, sungai berkelok, garis pantai pasir. Seed sama = dunia sama.
- **`src/world/grid.js`**: tambah peta `elevation`, `version`, `forEachTile`,
  `getEntitiesAt`, `setElevation`.
- **`src/core/clock.js`**: jam simulasi 24 jam, hitungan hari, jeda, kecepatan
  1x/2x/4x, label fase hari, overlay malam.
- **UI lengkap** (`src/ui/`): `hud.js` (jam, hari, dana, penduduk), `toolbar.js`
  (geser, info, kisi, zoom, tengah, dunia baru, peta, bantuan), `ui-controller.js`,
  `panels/info.js`, `panels/help.js`, `toast.js`, `icons.js` (SVG vektor),
  `styles.js` (CSS disuntik dari modul, bukan di index.html).
- **Input** (`src/input/pointer.js`): seret-pan, cubit dua jari, roda mouse,
  ketuk ubin, deteksi ketukan vs geser, lemparan kamera.
- **Tes & CI**: `tests/run.mjs` + `tests/unit/world.test.mjs` (13 tes, tanpa
  dependensi). CI kini mengecek sintaks semua file, validitas JSON, menjalankan
  tes, dan menolak emoji di kode game.
- **Aset**: ikon PWA `assets/icons/icon-192.png` & `icon-512.png` (dibuat
  sebagai gambar, bukan emoji). Tangkapan layar di `docs/preview-*.jpg`.

### Diperbaiki
- `src/core/config.js`: path JSON salah (`../config/` -> `../../config/`) dan
  import JSON kini memakai `with { type: "json" }` sehingga berjalan di browser.
- `src/i18n/index.js`: import JSON diberi atribut tipe + fallback terjemahan.
- Canvas kini benar-benar terhubung ke renderer (sebelumnya `draw()` kosong).
- `src/main.js` ditulis ulang: loop render + tick, resize, keyboard, penanganan
  error yang menampilkan pesan bila modul gagal dimuat.
- File emoji (`tileset.js`, `sprites.js`) diganti data warna & gaya vektor.
- `manifest.webmanifest`: ikon yang dirujuk kini benar-benar ada.

### Catatan versi ini
- **Belum ada pembangunan**: tidak ada jalan, rumah, atau makhluk. Sesuai
  permintaan, fokusnya dulu bentang alam kosong yang bisa dijelajahi.
- Uang & penduduk ditampilkan sebagai 0 / dana awal (pratinjau HUD).

## [0.2.0] - Struktur Modular Ambisius
- Tambah struktur folder modular per modul (core, world, entities, systems, tools, ui, render, save, dll)
- Tambah `manifest.webmanifest` untuk install sebagai PWA di Android
- Tambah `.github/workflows/ci.yml` untuk CI cek sintaks otomatis
- Tambah `CHANGELOG.md`, `CONTRIBUTING.md`
- Folder `godot/` siap untuk port Fase 3

## [0.1.0] - Prototipe Web (index.html)
- Grid dunia: air/pasir/rumput/hutan/gunung, generate pulau acak
- Ekosistem: domba makan rumput → serigala makan domba → manusia makan domba & tebang hutan
- Bencana: api menyebar, meteor, hujan, hapus
- Tool: terrain brush, spawn, disaster (sentuh + mouse)
- HUD populasi & hari, jeda, speed 1x–4x, dunia baru acak
- Simulasi tick-based 10x/detik, batas 260 entitas, sprite emoji gratis
