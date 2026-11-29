// src/world/grid.js
// Data grid: simpan & baca tile per koordinat.
//
// Grid adalah SATU-SATUNYA sumber kebenaran dunia. Semua modul render/input
// membaca dari sini, tidak pernah menyimpan salinan data ubin sendiri.
//
// Sejak versi 3D, grid juga menyimpan HEIGHTMAP: tinggi permukaan di setiap
// TITIK SUDUT (width+1) x (height+1). Tinggi disimpan dalam piksel dunia
// (0 = dasar, makin besar makin tinggi). Ubin memakai 4 tinggi sudut itu
// untuk membentuk permukaan miring yang halus (bukan tangga).

export class Grid {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.tiles = []; // [x][y] = nama tipe tile (string)
    this.elevation = []; // [x][y] = ketinggian 0..4 (integer, ringkasan gameplay)
    this.entities = []; // daftar entitas di dunia
    this.version = 0; // naik setiap kali tile berubah (untuk invalidasi cache render)
    this.waterLevel = 0; // tinggi permukaan air (piksel dunia)
    // Heightmap sudut: index = j * (width + 1) + i
    this.heights = new Float32Array((width + 1) * (height + 1));
    this.init();
  }

  init() {
    for (let x = 0; x < this.width; x++) {
      this.tiles[x] = [];
      this.elevation[x] = [];
      for (let y = 0; y < this.height; y++) {
        this.tiles[x][y] = "grass"; // default
        this.elevation[x][y] = 0;
      }
    }
  }

  inBounds(x, y) {
    return x >= 0 && x < this.width && y >= 0 && y < this.height;
  }

  getTile(x, y) {
    if (x < 0 || x >= this.width || y < 0 || y >= this.height) return null;
    return this.tiles[x][y];
  }

  setTile(x, y, type) {
    if (x < 0 || x >= this.width || y < 0 || y >= this.height) return false;
    if (this.tiles[x][y] === type) return true;
    this.tiles[x][y] = type;
    this.version++;
    return true;
  }

  // -------------------------------------------------------------------------
  // Heightmap
  // -------------------------------------------------------------------------

  /** Tinggi di titik sudut (i, j). i: 0..width, j: 0..height. */
  cornerHeight(i, j) {
    if (i < 0) i = 0;
    if (j < 0) j = 0;
    if (i > this.width) i = this.width;
    if (j > this.height) j = this.height;
    return this.heights[j * (this.width + 1) + i];
  }

  setCornerHeight(i, j, value) {
    if (i < 0 || j < 0 || i > this.width || j > this.height) return false;
    this.heights[j * (this.width + 1) + i] = value;
    return true;
  }

  /**
   * Tinggi permukaan pada koordinat pecahan (fx, fy) dengan interpolasi
   * bilinear — dipakai untuk menaruh objek & memilih ubin dengan tepat.
   */
  heightAt(fx, fy) {
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const tx = fx - x0;
    const ty = fy - y0;
    const h00 = this.cornerHeight(x0, y0);
    const h10 = this.cornerHeight(x0 + 1, y0);
    const h01 = this.cornerHeight(x0, y0 + 1);
    const h11 = this.cornerHeight(x0 + 1, y0 + 1);
    const a = h00 + (h10 - h00) * tx;
    const b = h01 + (h11 - h01) * tx;
    return a + (b - a) * ty;
  }

  /** Tinggi tertinggi seluruh peta (untuk batas kamera). */
  maxHeight() {
    let max = 0;
    for (let k = 0; k < this.heights.length; k++) {
      if (this.heights[k] > max) max = this.heights[k];
    }
    return max;
  }

  getElevation(x, y) {
    if (!this.inBounds(x, y)) return 0;
    return this.elevation[x][y];
  }

  setElevation(x, y, level) {
    if (!this.inBounds(x, y)) return false;
    const next = Math.max(0, Math.min(4, Math.round(level)));
    if (this.elevation[x][y] === next) return true;
    this.elevation[x][y] = next;
    this.version++;
    return true;
  }

  /** Iterasi semua ubin: cb(tile, x, y, elevation). */
  forEachTile(cb) {
    for (let x = 0; x < this.width; x++) {
      for (let y = 0; y < this.height; y++) {
        cb(this.tiles[x][y], x, y, this.elevation[x][y]);
      }
    }
  }

  addEntity(entity) {
    this.entities.push(entity);
  }

  removeEntity(entity) {
    const idx = this.entities.indexOf(entity);
    if (idx !== -1) this.entities.splice(idx, 1);
  }

  getEntities() {
    return this.entities;
  }

  getEntitiesAt(x, y) {
    return this.entities.filter((e) => e.x === x && e.y === y);
  }

  isPassable(x, y) {
    const tile = this.getTile(x, y);
    const blocked = ["mountain", "water", "deepWater"];
    return Boolean(tile) && !blocked.includes(tile);
  }
}
