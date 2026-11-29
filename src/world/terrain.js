// src/world/terrain.js
// Definisi tile dasar: air, pasir, rumput, hutan, gunung, api.
//
// Catatan: TIDAK ada data warna/tampilan di sini (itu tugas src/render/).
// File ini hanya "aturan dunia": apa yang bisa dilewati, mana yang punya
// tebing, dan urutan prioritas saat dua tipe bertemu.

export const Terrain = {
  types: {
    deepWater: "deepWater",
    water: "water",
    sand: "sand",
    grass: "grass",
    forest: "forest",
    mountain: "mountain",
    fire: "fire",
  },

  passable: ["grass", "sand", "forest"],

  /** Tile yang memakai blok tebing (cliff) di bawah permukaannya. */
  cliffed: ["grass", "forest", "sand", "mountain"],

  /** Prioritas tampilan: tile dengan angka lebih besar menutupi tepi tetangganya. */
  drawPriority: {
    deepWater: 0,
    water: 1,
    sand: 2,
    grass: 3,
    forest: 3,
    fire: 3,
    mountain: 4,
  },

  init(grid) {
    // Tidak ada yang perlu diinisialisasi: bentuk dasar grid sudah rumput kosong.
    // Generator yang bertugas mengisi bentang alam.
    return grid;
  },
};
