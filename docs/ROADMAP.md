# Roadmap EcoBox

Fase pengembangan untuk solo dev, HP Android 4GB/128GB, modal Rp0.

## Fase 0 — Prototipe Web (SELESAI)
- `index.html` satu file, HTML5 Canvas
- Grid dunia, ekosistem dasar, bencana, tool Tuhan
- Deploy gratis: GitHub Pages / Netlify Drop / itch.io

## Fase 0.5 — Padang Isometrik Kosong (SELESAI)
- Renderer isometrik 2:1 dengan tebing, pesisir, properti pohon/batu
- Generator landai ber-seed: danau, sungai, hutan, garis pantai
- Kamera pan/cubit-zoom + lemparan, peta kecil, kisi opsional
- HUD jam/hari/dana/penduduk, bilah alat, panel info ubin, panel bantuan
- Jam simulasi tick-based 24 jam, kecepatan 1x/2x/4x
- Tes unit + CI (sintaks, JSON, tes, larangan emoji)
- Belum ada pembangunan/bangunan — sengaja, ini fondasi visual

## Fase 1 — Sistem Intian (MVP)
- Musim & cuaca (hujan, salju, efek ke tumbuh)
- Penyakit / wabah pada makhluk
- Save/load dunia ke localStorage (multi-slot)
- Rumah sederhana / struktur dasar
- Panel statistik populasi + grafik

## Fase 2 — Konten & Aset Gratis
- Spesies tambahan (ayam, naga, unikorn, iblis)
- Trait acak (kuat, cepat, rakus, sosial)
- Bencana tambahan (gempa, tornado, banjir, petir)
- SFX & musik dari freesound.org / Kenney.nl (cek lisensi)
- Ikon tool & panel

## Fase 3 — Port ke Godot 4 (Export APK)
- Pindah logika dari web ke Godot 4 (GDScript)
- Struktur `godot/` cerminkan `src/`
- Export APK Android native, ukuran kecil untuk HP 4GB
- Kontrol sentuh native, zoom/pin kamera

## Fase 4 — Rilis
- itch.io (gratis, tanpa biaya)
- Google Play Store setelah kumpulkan $25 biaya pendaftaran sekali seumur hidup
