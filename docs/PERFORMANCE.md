# Budget Performa HP 4GB

- Render: Canvas 2D, tidak ada WebGL berat
- Simulasi: 10 tick/detik (bukan 60 fps logika)
- Batas entitas: 260 (dikurangi jika perangkat lambat)
- Sprite: emoji / gambar kecil (maks 64x64 px)
- Audio: sfx pendek, loop musik rendah bitrate
- Tidak ada particle sistem rumit di Fase 0

## Medan 3D: kenapa tetap ringan

- **Cache per ubin.** Tessellation 6x6 + supersampling 2x hanya dibayar sekali
  per ubin (saat pertama terlihat atau setelah dunia berubah). Setelah itu tiap
  ubin hanya satu `drawImage`.
- **Batas cache.** `MAX_TILES = 2400`; entri terlama dibuang saat melewati
  batas, jadi RAM tidak tumbuh tanpa henti saat kamera digeser jauh.
- **Warna titik sudut di-cache** per `world.version` (`buildColorField`), tidak
  dihitung ulang tiap frame.
- **Culling.** Hanya ubin yang terlihat di layar yang dibangun/digambar.
