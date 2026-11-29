# Desain Game EcoBox

## Pilar desain
- **God-sandbox**: pemain adalah Tuhan yang mencipta & menghancurkan dunia
- **Ekosistem hidup**: makhluk makan, berkembang biak, mati, bertarung secara mandiri
- **Ringan untuk HP 4GB**: tidak ada aset berat, simulasi tick-based, batas entitas
- **Modular**: setiap fitur terpisah file, mudah diupdate & dipindah ke Godot

## Loop main
1. Pemain memilih tool (terrain, spawn, disaster, magic, dll)
2. Pemain menyentuh layar untuk menerapkan tool
3. Dunia simulasi berjalan di background (makan, reproduksi, bencana)
4. Pemain amati hasil, sesuaikan tool, ulangi

## Genre
God sandbox / ekosistem simulasi (inspirasi WorldBox, tapi versi mini)

## Target platform
- Web (HTML5 Canvas) — validasi gameplay
- Android (Godot 4 export APK) — rilis native

## Medan 3D (heightmap)

Sejak v0.4.0 tanah bukan lagi satu warna per ubin, melainkan permukaan 3D:

1. **Heightmap di titik sudut.** `grid.heights` menyimpan tinggi di setiap
   titik sudut ubin (`(w+1) x (h+1)`). Ubin membaca 4 sudutnya, sehingga
   permukaan antar ubin menyambung tanpa tangga.
2. **Warna per titik sudut.** `terrain-paint.js` merata-ratakan warna 4 ubin di
   sekitar titik lalu menambah mottling. Hasilnya rumput → pasir → batu
   bergradasi halus.
3. **Cache per ubin.** `terrain-cache.js` memecah ubin menjadi 6x6 segitiga,
   mewarnai tiap segitiga dari 4 sudut (bilinear) dan menambahkan dinding
   tebing bila tetangga lebih rendah, lalu menyimpannya sebagai canvas kecil.
   Saat frame, renderer hanya `drawImage` — murah untuk HP kelas bawah.
4. **Cahaya.** `mesh.js` memakai arah matahari tetap dan menghitung
   `lightFactor` dari kemiringan lereng: bukit menghadap matahari lebih terang.
5. **Air per cekungan.** Danau dan sungai punya level sendiri (bukan garis air
   global), jadi tepi peta tidak pernah ikut tenggelam.

Prinsip yang dipegang: **semua bentuk diselesaikan dulu, baru lereng
dihaluskan, baru ubin diketik**. Membalik urutan ini pernah menghasilkan dinding
setinggi 60 px di tepi air.

### Detail permukaan (0.4.1)

Medan dasar saja terasa datar, jadi tiap permukaan diberi detail yang
digambar sekali ke kanvas ubin:

- **Rumput**: bintik gelap/terang rapat + 1-4 rumpun helai rumput dengan
  tinggi, kemiringan, dan jumlah helai yang berbeda tiap ubin. Pola seragam
  terbaca sebagai tekstur buatan, jadi jumlahnya diacak dari hash ubin.
- **Tebing**: dinding vertikal di sisi timur/selatan saat beda tinggi > 0.45 px,
  diberi lapisan sedimen, retakan, dan bayangan atas.
- **Air**: riak melengkung dan kilau tipis di permukaan. Garis pantai mengikuti
  tinggi sub-sel, bukan batas ubin, sehingga danau terlihat organik.
- **Pohon/batu**: pinus berlapis runcing, rimba berblok rimbun, batu berfaset
  dengan lumut; bayangan memanjang sesuai arah matahari.

Semua detail ini adalah gambar statis di cache ubin. Tidak ada perhitungan
per frame selain satu `drawImage` per ubin.
