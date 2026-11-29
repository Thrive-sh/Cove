# Budget Performa HP 4GB

- Render: Canvas 2D, tidak ada WebGL berat
- Simulasi: 10 tick/detik (bukan 60 fps logika)
- Batas entitas: 260 (dikurangi jika perangkat lambat)
- Sprite: emoji / gambar kecil (maks 64x64 px)
- Audio: sfx pendek, loop musik rendah bitrate
- Tidak ada particle sistem rumit di Fase 0

## Medan 3D: kenapa tetap ringan

- **Cache per ubin.** Tessellation pita (12 pita x 6 kolom saat dekat, 7 x 6
  saat jauh) + detail permukaan hanya dibayar sekali per ubin (saat pertama
  terlihat atau setelah dunia berubah). Setelah itu tiap ubin hanya satu
  `drawImage`.
- **LOD adaptif.** `TerrainCache.setZoom(z)` memilih tingkat tessellation:
  `z >= 0.85` memakai 12 pita, di bawahnya 7 pita. Saat tingkat berubah, cache
  dibuang lalu dibangun ulang, jadi tidak ada biaya ganda.
- **Anggaran operasi gambar.** Diukur dengan penghitung operasi (bukan waktu
  dinding): ~78 `fill` per ubin pada zoom dekat, ~48 pada zoom jauh. Detail
  rumput memakai 2 path gabungan per ubin, bukan belasan `fill` terpisah.
- **Pencahayaan lereng kontinu.** Cahaya titik sudut dihitung dari beda pusat
  tetangga, sehingga tiap sudut dipakai bersama 4 ubin. Ini menghilangkan
  kebutuhan tessellation sangat rapat untuk menyamarkan faset, sekaligus
  membuat hasilnya lebih halus.
- **Batas cache berbasis byte.** `BUDGET_BYTES = 72 MB` (plus jaring pengaman
  `MAX_TILES = 3000`); entri terlama dibuang sampai keduanya terpenuhi, jadi
  RAM tidak tumbuh tanpa henti saat kamera digeser jauh.
- **Padding per ubin.** Tiap kanvas ubin hanya setinggi relief ubin itu
  sendiri, bukan setinggi gunung tertinggi di peta. Ini menurunkan kebutuhan
  memori per ubin dari ~272 KB menjadi ~15 KB (zoom jauh) / ~60 KB (dekat).
- **Resolusi mengikuti zoom.** Supersampling 2x hanya dipakai saat zoom dekat;
  saat jauh cukup 1x, sehingga memori turun 4x.
- **Peta 96 x 96 (9216 ubin)** tetap aman karena hanya ubin yang terlihat yang
  dibangun; memori dikendalikan anggaran byte di atas.
- **Warna titik sudut di-cache** per `world.version` (`buildColorField`), tidak
  dihitung ulang tiap frame.
- **Culling.** Hanya ubin yang terlihat di layar yang dibangun/digambar.

## Kenapa gerak & zoom dulu tersendat (0.4.3)

Empat masalah bertumpuk, semuanya sudah diperbaiki:

1. **Cache dibangun ulang setiap frame.** Anggaran byte selalu mentok dan
   eviction membuang ubin yang sedang dipakai, sehingga ratusan ubin dibangun
   ulang tiap frame. Sekarang ubin frame berjalan tidak pernah dibuang dan
   kandidat dipilih dari yang terjauh dari kamera.
2. **Zoom-out menggambar seluruh 9216 ubin.** Kini ada *mode peta*: di bawah
   zoom 0.62 seluruh pulau digambar sebagai satu thumbnail (satu `drawImage`).
3. **Culling tidak memotong layar.** Urutan gambar diganti baris-per-baris
   dengan batas keras `MAX_TILES_PER_FRAME`.
4. **Pengumpulan properti O(n^2).** Kini dikelompokkan per baris sekali.

Hasil: frame normal 33 ms -> **1.0 ms**, zoom-out ~50 ms -> **0.02 ms**.

### Kualitas adaptif

Bila rata-rata durasi frame melewati 26 ms, rasio piksel kanvas diturunkan
bertahap sampai 0.55. Setelah 90 frame lancar, kualitas dinaikkan lagi.
Cache medan tidak dibuang saat kualitas berubah (isinya identik), jadi tidak
ada biaya bangun ulang.
