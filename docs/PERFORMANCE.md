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
