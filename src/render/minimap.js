// src/render/minimap.js
// Peta kecil: pratinjau seluruh dunia + kotak area pandang kamera.
// Digambar ulang hanya saat grid berubah (grid.version) atau kamera bergeser
// cukup jauh, jadi murah untuk dijalankan tiap frame.

import { TILE_COLORS } from "./tileset.js";

export class Minimap {
  constructor(world, opts = {}) {
    this.world = world;
    this.size = opts.size ?? 148;
    this.canvas = null;
    this.ctx = null;
    this.dpr = 1;
    this.cacheCanvas = null;
    this.cacheVersion = -1;
    this.el = null;
    this.visible = opts.visible ?? true;
    this.cell = 2; // ukuran 1 ubin di cache (piksel)
  }

  mount(root = document.body) {
    if (this.el) return this.el;
    const box = document.createElement("aside");
    box.className = "minimap";
    box.innerHTML = `
      <div class="minimap-head">
        <span class="minimap-title">Peta</span>
        <span class="minimap-sub" data-ref="coord">—</span>
      </div>
      <canvas class="minimap-canvas"></canvas>
      <div class="minimap-foot">Seret peta untuk melihat sekeliling</div>
    `;
    root.appendChild(box);
    this.el = box;
    this.canvas = box.querySelector("canvas");
    this.ctx = this.canvas.getContext("2d");
    this.coordEl = box.querySelector('[data-ref="coord"]');
    this.resize();
    return box;
  }

  resize() {
    if (!this.canvas) return;
    this.dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, 2));
    const w = this.size;
    const h = Math.round((this.size * this.world.height) / this.world.width);
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    this.canvas.style.width = w + "px";
    this.canvas.style.height = h + "px";
    this.cssW = w;
    this.cssH = h;
    this.buildCache();
  }

  /** Render statis seluruh dunia ke canvas cache kecil. */
  buildCache() {
    const cell = this.cell;
    const w = this.world.width;
    const h = this.world.height;
    if (!this.cacheCanvas) this.cacheCanvas = document.createElement("canvas");
    const cache = this.cacheCanvas;
    cache.width = w * cell;
    cache.height = h * cell;
    const c = cache.getContext("2d");
    c.clearRect(0, 0, cache.width, cache.height);

    // Satu warna per tile digambar sebagai kotak (bukan isometrik) —
    // ini peta, jadi orientasi kotak lebih mudah dibaca.
    for (let x = 0; x < w; x++) {
      for (let y = 0; y < h; y++) {
        const tile = this.world.getTile(x, y);
        c.fillStyle = TILE_COLORS[tile] || "#8aa853";
        // Sedikit variasi agar tidak terlihat blok warna datar.
        const elev = this.world.getElevation(x, y);
        c.fillRect(x * cell, y * cell, cell, cell);
        if (elev > 0) {
          c.fillStyle = "rgba(0,0,0,0.06)";
          c.fillRect(x * cell, y * cell, cell, cell);
        }
      }
    }
    this.cacheVersion = this.world.version;
    this._lastDrawKey = "";
  }

  /**
   * @param {import("./camera.js").Camera} camera
   * @param {object} state { hoverTile, camera }
   */
  draw(camera, state = {}) {
    if (!this.ctx || !this.visible) return;
    if (this.cacheVersion !== this.world.version) this.buildCache();

    const ht = state.hoverTile;
    const drawKey = (camera ? `${Math.round(camera.x * 2)},${Math.round(camera.y * 2)},${camera.zoom.toFixed(2)}` : "")
      + "|" + (ht ? `${ht.tx},${ht.ty}` : "")
      + "|" + this.cacheVersion;
    if (drawKey === this._lastDrawKey) return;
    this._lastDrawKey = drawKey;

    const ctx = this.ctx;
    const dpr = this.dpr;
    const w = this.cssW;
    const h = this.cssH;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(this.cacheCanvas, 0, 0, w, h);

    // Bingkai.
    ctx.strokeStyle = "rgba(255,255,255,0.35)";
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, w - 1, h - 1);

    // Kotak area kamera, dihitung dari 4 sudut layar yang diproyeksikan balik
    // ke koordinat grid, lalu dipetakan ke ruang peta (bukan isometrik).
    if (camera) {
      const pts = this.visibleTileRect(camera);
      ctx.beginPath();
      ctx.rect(pts.x * w, pts.y * h, pts.w * w, pts.h * h);
      ctx.strokeStyle = "rgba(255,255,255,0.9)";
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.fillStyle = "rgba(255,255,255,0.08)";
      ctx.fill();
    }

    // Sorotan ubin yang dipilih.
    if (state.hoverTile) {
      const { tx, ty } = state.hoverTile;
      const gw = this.world.width;
      const gh = this.world.height;
      ctx.fillStyle = "rgba(255, 214, 90, 0.95)";
      ctx.fillRect((tx / gw) * w, (ty / gh) * h, Math.max(2, w / gw), Math.max(2, h / gh));
      if (this.coordEl) this.coordEl.textContent = `(${tx}, ${ty})`;
    }
  }

  /** Area grid yang sedang terlihat kamera, dinormalisasi 0..1. */
  visibleTileRect(camera) {
    const world = this.world;
    const halfW = (camera.viewport.width / 2) / camera.zoom;
    const halfH = (camera.viewport.height / 2) / camera.zoom;
    const corners = [
      [camera.x - halfW, camera.y - halfH],
      [camera.x + halfW, camera.y - halfH],
      [camera.x - halfW, camera.y + halfH],
      [camera.x + halfW, camera.y + halfH],
    ];
    const tw = camera.tileW || 64;
    const th = camera.tileH || 32;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const [px, py] of corners) {
      const tx = (px / (tw / 2) + py / (th / 2)) / 2;
      const ty = (py / (th / 2) - px / (tw / 2)) / 2;
      minX = Math.min(minX, tx);
      minY = Math.min(minY, ty);
      maxX = Math.max(maxX, tx);
      maxY = Math.max(maxY, ty);
    }
    const clamp01 = (v) => Math.max(0, Math.min(1, v));
    const x0 = clamp01(minX / world.width);
    const y0 = clamp01(minY / world.height);
    const x1 = clamp01(maxX / world.width);
    const y1 = clamp01(maxY / world.height);
    return { x: x0, y: y0, w: Math.max(0.02, x1 - x0), h: Math.max(0.02, y1 - y0) };
  }

  /** Klik pada peta kecil -> ubin tujuan (untuk navigasi). */
  tileAt(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const fx = (clientX - rect.left) / rect.width;
    const fy = (clientY - rect.top) / rect.height;
    return {
      tx: Math.max(0, Math.min(this.world.width - 1, Math.floor(fx * this.world.width))),
      ty: Math.max(0, Math.min(this.world.height - 1, Math.floor(fy * this.world.height))),
    };
  }

  setVisible(visible) {
    this.visible = visible;
    if (this.el) this.el.classList.toggle("is-hidden", !visible);
  }

  contains(target) {
    return Boolean(this.el && this.el.contains(target));
  }
}
