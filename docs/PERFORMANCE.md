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
- **Batas cache.** `MAX_TILES = 2400`; entri terlama dibuang saat melewati
  batas, jadi RAM tidak tumbuh tanpa henti saat kamera digeser jauh.
- **Warna titik sudut di-cache** per `world.version` (`buildColorField`), tidak
  dihitung ulang tiap frame.
- **Culling.** Hanya ubin yang terlihat di layar yang dibangun/digambar.
