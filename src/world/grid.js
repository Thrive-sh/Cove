// src/world/grid.js
// Data grid: simpan & baca tile per koordinat.
//
// Grid adalah SATU-SATUNYA sumber kebenaran dunia. Semua modul render/input
// membaca dari sini, tidak pernah menyimpan salinan data ubin sendiri.

export class Grid {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.tiles = []; // [x][y] = nama tipe tile (string)
    this.elevation = []; // [x][y] = ketinggian 0..4 (integer)
    this.entities = []; // daftar entitas di dunia
    this.version = 0; // naik setiap kali tile berubah (untuk invalidasi cache render)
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
