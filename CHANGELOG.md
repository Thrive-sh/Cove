# Changelog EcoBox

Semua perubahan penting di catat di sini.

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
