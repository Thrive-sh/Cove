// src/render/renderer.js
// Renderer permukaan 3D isometrik.
//
// Perbedaan utama dengan versi "petak datar" sebelumnya:
//   - Tiap ubin digambar sebagai 2 SEGITIGA dari heightmap sudut, jadi
//     permukaan bisa miring ke segala arah (bukit & lembah terlihat nyata).
//   - Tiap segitiga memakai gradien 3 warna (satu per titik) sehingga
//     transisi rumput/pasir/air tidak berpola kotak.
//   - Cahaya matahari dari kiri-atas: sisi yang menghadap matahari lebih
//     terang, sisi sebaliknya lebih gelap (membentuk bukit terlihat timbul).
//   - Permukaan air adalah bidang datar di ketinggian air, dengan warna
//     menurut kedalaman dasar + kilau bergerak.
//
// Urutan gambar tetap painter's algorithm per kedalaman (x + y): ubin depan
// (kedalaman lebih besar) digambar setelah ubin belakang sehingga saling
// menutupi dengan benar. Karena tinggi maksimum dibatasi, ini cukup akurat.

import { tileToScreen, screenToTile, shadeColor, tileNoise } from "./iso.js";
import { isWaterTile, getVisual } from "./tileset.js";
import { collectPropsByDepth, drawPropsForDepth } from "./props.js";
import { tileMesh, lightFactor, faceNormal } from "./mesh.js";
import { TerrainCache } from "./terrain-cache.js";

// Batas keras jumlah ubin yang digambar dalam satu frame. Ini pengaman untuk
// perangkat lambat / zoom-out penuh: lebih baik satu baris terakhir tidak
// tergambar sesaat daripada frame drop sampai terasa "nge-crash".
const MAX_TILES_PER_FRAME = 5200;
const PROP_BAND = 6; // baris properti digabung per 6 baris

export class Renderer {
  constructor(world, opts = {}) {
    this.world = world;
    this.tileW = opts.tileWidth ?? 64;
    this.tileH = opts.tileHeight ?? 32;
    this.slabDepth = opts.slabDepth ?? 26;

    this.canvas = null;
    this.ctx = null;
    this.dpr = 1;
    this.cssWidth = 1;
    this.cssHeight = 1;
    this.time = 0;

    this._visible = { x0: 0, y0: 0, x1: 0, y1: 0 };
    // Kualitas adaptif: turun otomatis bila frame lambat (HP kelas bawah).
    // 1.0 = kualitas penuh; 0.5 = hanya separuh resolusi piksel.
    this.quality = 1;
    this._frameMs = 16;
    this._slowFrames = 0;
    this._fastFrames = 0;
    this._qCooldown = 0;
    this._sky = null;
    this._vignette = null;
    this.terrainCache = new TerrainCache(this.world, this.tileW, this.tileH);
  }

  attach(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d", { alpha: false });
    this.terrainCache = new TerrainCache(this.world, this.tileW, this.tileH);
    return this;
  }

  /** Ganti dunia (tombol "Dunia Baru") tanpa membuat ulang renderer. */
  setWorld(world) {
    this.world = world;
    this.terrainCache.setWorld(world);
  }

  resize(cssWidth, cssHeight, dpr = 1) {
    this.cssWidth = cssWidth;
    this.cssHeight = cssHeight;
    this.dpr = Math.max(1, Math.min(dpr, 2));
    if (!this.canvas) return;
    canvasSize(this.canvas, cssWidth, cssHeight, this.dpr);
    this._sky = null;
    this._vignette = null;
    this.terrainCache = new TerrainCache(this.world, this.tileW, this.tileH);
  }

  /**
   * Pantau durasi frame dan sesuaikan kualitas.
   *
   * Kenapa perlu: di HP RAM 4GB / perangkat lambat, menggambar penuh bisa
   * turun di bawah 30 fps dan terasa seperti "nge-crash". Dengan menurunkan
   * rasio piksel (bukan jumlah ubin), tampilan tetap utuh tapi jauh lebih
   * ringan; kualitas naik lagi saat perangkat sudah lancar.
   */
  updateQuality() {
    if (this._qCooldown > 0) this._qCooldown--;

    const ms = this._frameMs;
    if (ms > 26) {
      this._slowFrames++;
      this._fastFrames = 0;
    } else if (ms < 15) {
      this._fastFrames++;
      this._slowFrames = 0;
    } else {
      this._slowFrames = 0;
      this._fastFrames = 0;
    }

    if (this._qCooldown === 0 && this._slowFrames >= 12 && this.quality > 0.55) {
      this.quality = Math.max(0.55, this.quality - 0.15);
      this._slowFrames = 0;
      this._qCooldown = 30;
      this.applyQuality();
    } else if (this._qCooldown === 0 && this._fastFrames >= 90 && this.quality < 1) {
      this.quality = Math.min(1, this.quality + 0.1);
      this._fastFrames = 0;
      this._qCooldown = 60;
      this.applyQuality();
    }
  }

  /** Terapkan kualitas ke rasio piksel kanvas. */
  applyQuality() {
    if (!this.canvas) return;
    const eff = Math.max(1, this.dpr * this.quality);
    canvasSize(this.canvas, this.cssWidth, this.cssHeight, eff);
    this._sky = null;
    this._vignette = null;
    // Cache medan tidak perlu dibuang: isinya identik, hanya diperkecil saat
    // digambar, jadi tidak ada biaya bangun ulang.
  }

  /** Dipanggil main.js setelah render untuk memberi umpan balik durasi frame. */
  reportFrame(ms) {
    this._frameMs = this._frameMs * 0.8 + Math.min(200, ms) * 0.2;
  }

  // -------------------------------------------------------------------------

  render(camera, state = {}) {
    const ctx = this.ctx;
    if (!ctx) return;
    this.time = state.time ?? this.time;

    this.updateQuality();

    const w = this.cssWidth;
    const h = this.cssHeight;
    const z = camera.zoom;
    const originX = w / 2 - camera.x * z;
    const originY = h / 2 - camera.y * z;
    this._originX = originX;
    this._originY = originY;

    // Langit: gradien sejuk seperti cakrawala pada referensi.
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    if (!this._sky) {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, "#bcd9ea");
      g.addColorStop(0.35, "#dceaf0");
      g.addColorStop(0.75, "#eef2e2");
      g.addColorStop(1, "#e4ecd4");
      this._sky = g;
    }
    ctx.fillStyle = this._sky;
    ctx.fillRect(0, 0, w, h);

    this.computeVisible(camera);
    const vis = this._visible;
    if (vis.x1 < vis.x0 || vis.y1 < vis.y0) return;
    if (this.terrainCache.world !== this.world) this.terrainCache.setWorld(this.world);
    this.terrainCache.setZoom(z);
    this.terrainCache.begin();

    // Ke koordinat dunia (piksel isometrik).
    ctx.setTransform(this.dpr * z, 0, 0, this.dpr * z, this.dpr * originX, this.dpr * originY);

    // ---------------------------------------------------------------
    // Zoom sangat jauh: gambar seluruh peta sebagai SATU gambar thumbnail.
    // Menggambar 9216 ubin satu per satu di sini adalah penyebab utama game
    // terasa berat/nge-crash saat zoom-out.
    // ---------------------------------------------------------------
    // Ambang 0,62: di bawah itu luas pandang menutupi > ~4000 ubin sehingga
    // cache tidak lagi nyaman ditampung RAM. Di atas ambang ini render per
    // ubin sudah cukup cepat (~1-3 ms), jadi detail penuh dipertahankan.
    if (z < 0.62) {
      const mapImg = this.terrainCache.mapImage();
      if (mapImg) {
        this.drawMapImage(ctx, mapImg, z);
        this._tilesDrawn = 0;
        ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
        if (state.showGrid) this.drawGrid(ctx, camera);
        this.drawVignette(ctx, w, h);
        return;
      }
    }

    this.drawSlab(ctx);
    this.drawSurface(ctx, vis, z, camera);

    // Overlay layar.
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    if (state.showGrid) this.drawGrid(ctx, camera);
    if (state.hover && state.hover.tx != null) this.drawHover(ctx, camera, state.hover);
    if (state.nightOverlay) {
      ctx.fillStyle = state.nightOverlay;
      ctx.fillRect(0, 0, w, h);
    }
    this.drawVignette(ctx, w, h);
  }

  drawVignette(ctx, w, h) {
    if (!this._vignette) {
      const g = ctx.createRadialGradient(w / 2, h * 0.46, Math.min(w, h) * 0.45, w / 2, h * 0.5, Math.max(w, h) * 0.8);
      g.addColorStop(0, "rgba(18, 30, 20, 0)");
      g.addColorStop(1, "rgba(18, 30, 20, 0.22)");
      this._vignette = g;
    }
    ctx.fillStyle = this._vignette;
    ctx.fillRect(0, 0, w, h);
  }

  // -------------------------------------------------------------------------
  // Culling
  // -------------------------------------------------------------------------

  computeVisible(camera) {
    const z = camera.zoom;
    const halfW = this.cssWidth / 2 / z;
    const halfH = this.cssHeight / 2 / z;
    const corners = [
      screenToTile(camera.x - halfW, camera.y - halfH, this.tileW, this.tileH),
      screenToTile(camera.x + halfW, camera.y - halfH, this.tileW, this.tileH),
      screenToTile(camera.x - halfW, camera.y + halfH, this.tileW, this.tileH),
      screenToTile(camera.x + halfW, camera.y + halfH, this.tileW, this.tileH),
    ];
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const c of corners) {
      x0 = Math.min(x0, c.tx);
      y0 = Math.min(y0, c.ty);
      x1 = Math.max(x1, c.tx);
      y1 = Math.max(y1, c.ty);
    }
    const pad = 2;
    this._visible.x0 = Math.max(0, Math.floor(x0) - pad);
    this._visible.y0 = Math.max(0, Math.floor(y0) - pad);
    this._visible.x1 = Math.min(this.world.width - 1, Math.ceil(x1) + pad);
    this._visible.y1 = Math.min(this.world.height - 1, Math.ceil(y1) + pad);
    return this._visible;
  }

  /** Layar sebuah titik sudut (i, j) pada piksel dunia. */
  pointOf(i, j) {
    const p = tileToScreen(i, j, this.tileW, this.tileH);
    const hgt = this.world.cornerHeight(i, j) - this.world.waterLevel;
    return { x: p.x, y: p.y - hgt, h: hgt };
  }

  // -------------------------------------------------------------------------
  // Slab sisi (tepi tebal) — memberi kesan "pulau 3D" yang padat
  // -------------------------------------------------------------------------

  drawSlab(ctx) {
    const w = this.world.width;
    const h = this.world.height;
    const t = this.tileW;
    const th = this.tileH;
    const depth = this.slabDepth;

    // Sisi menghadap kamera: tepi selatan (y = height) dan timur (x = width).
    const southA = this.pointOf(0, h);
    const southB = this.pointOf(w, h);
    const eastA = this.pointOf(w, 0);
    const eastB = this.pointOf(w, h);

    ctx.beginPath();
    ctx.moveTo(southA.x, southA.y);
    ctx.lineTo(southB.x, southB.y);
    ctx.lineTo(southB.x, southB.y + depth);
    ctx.lineTo(southA.x, southA.y + depth);
    ctx.closePath();
    ctx.fillStyle = "#6d5b3f";
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(eastA.x, eastA.y);
    ctx.lineTo(eastB.x, eastB.y);
    ctx.lineTo(eastB.x, eastB.y + depth);
    ctx.lineTo(eastA.x, eastA.y + depth);
    ctx.closePath();
    ctx.fillStyle = "#5c4c35";
    ctx.fill();

    // Garis tepi terang supaya siluet pulau tegas.
    ctx.beginPath();
    ctx.moveTo(southA.x, southA.y);
    ctx.lineTo(southB.x, southB.y);
    ctx.lineTo(eastA.x, eastA.y);
    ctx.strokeStyle = "rgba(255,255,255,0.12)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    void t;
    void th;
  }

  // -------------------------------------------------------------------------
  // Permukaan
  // -------------------------------------------------------------------------

  drawSurface(ctx, vis, zoom, camera = null) {
    const world = this.world;
    const tileH = this.tileH;
    const tileW = this.tileW;

    // Properti dikelompokkan per BARIS (y) sekali saja. Sebelumnya loop x
    // memindai seluruh list per kedalaman, sehingga O(n^2) dan memakan waktu.
    const propsByRow = new Map();
    for (const [, list] of collectPropsByDepth(world, vis)) {
      for (const item of list) {
        let row = propsByRow.get(item.y);
        if (!row) propsByRow.set(item.y, (row = []));
        row.push(item);
      }
    }
    const surfaceOffset = (x, y) => -tileMesh(world, x, y).avg;

    // ---------------------------------------------------------------------
    // Urutan gambar: BARIS demi baris (y naik), lalu x naik.
    // Pada permukaan isometrik, ubin (x, y+1) selalu tampil di depan ubin
    // (x, y) karena bergeser ke bawah layar. Jadi urutan baris sudah benar
    // untuk menutupi ("painter's algorithm") dan lebih cepat daripada urutan
    // diagonal: ubin yang tidak terlihat bisa dilewati per baris.
    // ---------------------------------------------------------------------
    // Posisi layar ubin (x,y): X = (x-y)*tileW/2, Y = (x+y)*tileH/2.
    // originX/originY adalah titik dunia (0,0) di layar, jadi:
    //   layarX = originX + X*z,  layarY = originY + Y*z
    const z = zoom;
    const originX = this._originX;
    const originY = this._originY;
    const halfW = tileW / 2;
    const halfH = tileH / 2;
    // Cadangan vertikal: tinggi bukit di atas + tebing di bawah.
    // Nilai dari cache bisa kecil di awal (sebelum ubin tinggi dibangun),
    // jadi pakai lantai yang aman supaya baris tidak salah dibuang.
    const oyTop = Math.max(this.terrainCache.padTopMax || 0, 96) * z;
    const oyBot = Math.max(this.terrainCache.padBottomMax || 0, 96) * z;

    let drawn = 0;
    const budget = MAX_TILES_PER_FRAME;
    const bandProps = [];
    const screenW = this.cssWidth;
    const screenH = this.cssHeight;

    // ---------------------------------------------------------------------
    // Urutan gambar: BARIS demi baris (y naik), lalu x naik. Pada isometrik,
    // ubin (x, y+1) selalu di depan (x, y), jadi urutan baris sudah benar
    // untuk saling menutupi, dan ubin di luar layar bisa dilewati per baris.
    // ---------------------------------------------------------------------
    for (let y = vis.y0; y <= vis.y1; y++) {
      // Y dunia sebuah ubin = (x + y) * tileH/2, jadi pada satu baris y,
      // Y bergantung pada x juga. Pakai ujung-ujung rentang x baris ini.
      const rowTopY = originY + (vis.x0 + y) * halfH * z; // x terkecil -> paling atas
      const rowBotY = originY + (vis.x1 + y) * halfH * z; // x terbesar -> paling bawah
      // Baris sepenuhnya di atas layar? (cadangan puncak bukit)
      if (rowTopY - oyTop > screenH) continue;
      // Baris sepenuhnya di bawah layar? (cadangan tebing)
      if (rowBotY + halfH * 2 * z + oyBot < 0) continue;

      for (let x = vis.x0; x <= vis.x1; x++) {
        if (drawn >= budget) break;
        // Cek horizontal: cukup satu per ubin.
        const sx = originX + (x - y) * halfW * z;
        if (sx < -tileW * z || sx > screenW + tileW * z) continue;
        const tl = world.getTile(x, y);
        if (!tl) continue;
        this.drawTile(ctx, x, y, tl);
        drawn++;
      }


      // Properti untuk kelompok baris ini. Dikelompokkan (bukan per baris)
      // agar path bayangan digabung hemat, tapi tetap disisipkan di antara
      // tanah supaya pohon di balik bukit tertutup dengan benar.
      const bandEnd = y;
      const bandStart = bandEnd - PROP_BAND + 1;
      if (bandEnd === vis.y1 || (y + 1) % PROP_BAND === 0) {
        for (let by = Math.max(vis.y0, bandStart); by <= bandEnd; by++) {
          const rowProps = propsByRow.get(by);
          if (rowProps) for (const item of rowProps) bandProps.push(item);
        }
        if (bandProps.length) {
          bandProps.sort((a, b) => a.x - b.x);
          drawPropsForDepth(ctx, bandProps, surfaceOffset, tileW, tileH, zoom, world);
          bandProps.length = 0;
        }
      }

      if (drawn >= budget) break;
    }

    this._tilesDrawn = drawn;
    // Pusat kamera dalam koordinat ubin: eviction tahu mana yang paling jauh
    // dari layar (bukan sekadar yang paling lama tak dipakai).
    if (camera) {
      // Pusat kamera -> koordinat ubin kasar (cukup untuk memilih kandidat buang).
      const c = screenToTile(camera.x, camera.y, this.tileW, this.tileH);
      this.terrainCache.end(c.tx, c.ty);
    } else {
      this.terrainCache.end();
    }
  }

  /**
   * Gambar satu ubin dari cache offscreen (lihat terrain-cache.js).
   * Warna antar ubin menyambung mulus karena tiap ubin mewarnai titik
   * sudutnya menurut heightmap dan rata-rata tipe tanah di sekitarnya.
   */
  drawTile(ctx, x, y, tile) {
    const entry = this.terrainCache.get(x, y);
    const p = tileToScreen(x, y, this.tileW, this.tileH);
    ctx.drawImage(entry.canvas, p.x - entry.ox, p.y - entry.oy, entry.w, entry.h);
    void tile;
  }

  /**
   * Gambar thumbnail seluruh peta tepat di posisi ubin aslinya.
   *
   * Thumbnail digambar dengan rumus yang sama dengan tileToScreen, hanya
   * dengan ukuran ubin lebih kecil (TW/TH). Jadi untuk menaruhnya di layar:
   *   layar = origin + (thumbnailPx - off) * scale * zoom
   * dengan scale = tileW / TW.
   */
  drawMapImage(ctx, img, z) {
    const k = img.scale; // px thumbnail -> px dunia
    const originX = this._originX;
    const originY = this._originY;
    // Posisi kiri-atas kanvas thumbnail di koordinat dunia.
    const worldX = -img.offX * k;
    const worldY = -img.offY * k;
    const s = z * k;
    ctx.setTransform(
      this.dpr * s, 0, 0, this.dpr * s,
      this.dpr * (originX + worldX * z),
      this.dpr * (originY + worldY * z),
    );
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(img.canvas, 0, 0, img.canvas.width, img.canvas.height);
  }

  /** Kilau bergerak pada ubin air (batch stroke, hemat). */
  drawWaterSparkle(ctx, vis) {
    if (ctx.getTransform().a < 0.55) return;
    const world = this.world;
    const phase = this.time * 0.9;
    ctx.beginPath();
    let any = false;
    for (let x = vis.x0; x <= vis.x1; x++) {
      for (let y = vis.y0; y <= vis.y1; y++) {
        const tile = world.getTile(x, y);
        if (!isWaterTile(tile)) continue;
        const m = tileMesh(world, x, y);
        if (m.avg > -1.2) continue;
        const n = tileNoise(x, y, 3);
        if (n < 0.66) continue;
        const p = tileToScreen(x, y, this.tileW, this.tileH);
        const cx = p.x + Math.sin(phase + n * 7) * 2;
        const cy = p.y + this.tileH * 0.52;
        ctx.moveTo(cx - 6, cy);
        ctx.quadraticCurveTo(cx, cy + 2.4, cx + 6, cy);
        any = true;
      }
    }
    if (any) {
      ctx.strokeStyle = "rgba(255,255,255,0.35)";
      ctx.lineWidth = 1.3;
      ctx.stroke();
    }
  }

  // -------------------------------------------------------------------------
  // Overlay
  // -------------------------------------------------------------------------

  drawGrid(ctx, camera) {
    const vis = this._visible;
    const z = camera.zoom;
    if (z < 0.6) return;
    const originX = this.cssWidth / 2 - camera.x * z;
    const originY = this.cssHeight / 2 - camera.y * z;
    const world = this.world;
    const hw = (this.tileW / 2) * z;
    const hh = (this.tileH / 2) * z;

    ctx.save();
    ctx.globalAlpha = Math.min(1, (z - 0.6) / 0.5) * 0.5;
    ctx.strokeStyle = "rgba(36, 54, 26, 0.6)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = vis.x0; x <= vis.x1; x++) {
      for (let y = vis.y0; y <= vis.y1; y++) {
        if (world.getTile(x, y) === null) continue;
        const m = tileMesh(world, x, y);
        if (m.isWater) continue;
        const p = tileToScreen(x, y, this.tileW, this.tileH);
        const sx = p.x * z + originX;
        const sy = p.y * z + originY;
        // Keliling ubin mengikuti tinggi tiap sudut.
        ctx.moveTo(sx, sy - m.h00 * z);
        ctx.lineTo(sx + hw, sy + hh - m.h10 * z);
        ctx.lineTo(sx, sy + this.tileH * z - m.h11 * z);
        ctx.lineTo(sx - hw, sy + hh - m.h01 * z);
        ctx.closePath();
      }
    }
    ctx.stroke();
    ctx.restore();
  }

  drawHover(ctx, camera, hover) {
    const z = camera.zoom;
    const originX = this.cssWidth / 2 - camera.x * z;
    const originY = this.cssHeight / 2 - camera.y * z;
    const m = tileMesh(this.world, hover.tx, hover.ty);
    const p = tileToScreen(hover.tx, hover.ty, this.tileW, this.tileH);
    const hw = (this.tileW / 2) * z;
    const hh = (this.tileH / 2) * z;
    const sx = p.x * z + originX;
    const sy = p.y * z + originY;
    const lift = m.isWater ? 0 : 0;

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(sx, sy - (m.h00 + lift) * z);
    ctx.lineTo(sx + hw, sy + hh - (m.h10 + lift) * z);
    ctx.lineTo(sx, sy + this.tileH * z - (m.h11 + lift) * z);
    ctx.lineTo(sx - hw, sy + hh - (m.h01 + lift) * z);
    ctx.closePath();
    ctx.fillStyle = "rgba(255,255,255,0.16)";
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.95)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.strokeStyle = "rgba(28,44,24,0.45)";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }

  /** Posisi layar pusat sebuah ubin (untuk efek/panel). */
  tileScreenPos(camera, tx, ty) {
    const z = camera.zoom;
    const originX = this.cssWidth / 2 - camera.x * z;
    const originY = this.cssHeight / 2 - camera.y * z;
    const p = tileToScreen(tx, ty, this.tileW, this.tileH);
    const m = tileMesh(this.world, tx, ty);
    return { x: p.x * z + originX, y: (p.y + this.tileH / 2) * z + originY - m.avg * z };
  }

  /**
   * Layar -> ubin. Ketinggian bervariasi, jadi kita uji beberapa kandidat
   * di sekitar titik dan pilih yang paling dekat secara vertikal.
   */
  pickTile(camera, screenX, screenY) {
    const z = camera.zoom;
    const originX = this.cssWidth / 2 - camera.x * z;
    const originY = this.cssHeight / 2 - camera.y * z;
    const wx = (screenX - originX) / z;
    const wy = (screenY - originY) / z;

    let best = null;
    let bestErr = Infinity;

    // Coba beberapa offset tinggi (tanah bisa setinggi puluhan piksel).
    for (const guess of [0, 8, 18, 30, 44, 60, 80]) {
      const t = screenToTile(wx, wy + guess, this.tileW, this.tileH);
      const tx = Math.floor(t.tx);
      const ty = Math.floor(t.ty);
      if (!this.world.inBounds(tx, ty)) continue;
      const m = tileMesh(this.world, tx, ty);
      const hWorld = m.isWater ? 0 : m.avg;
      const err = Math.abs(hWorld - guess);
      if (err < bestErr) {
        bestErr = err;
        best = { tx, ty };
      }
    }
    return best;
  }
}

export function canvasSize(canvas, cssWidth, cssHeight, dpr) {
  canvas.width = Math.max(1, Math.round(cssWidth * dpr));
  canvas.height = Math.max(1, Math.round(cssHeight * dpr));
  canvas.style.width = cssWidth + "px";
  canvas.style.height = cssHeight + "px";
}

function blendHex(a, b, t) {
  const ca = parseInt(a.replace("#", ""), 16);
  const cb = parseInt(b.replace("#", ""), 16);
  const ar = (ca >> 16) & 255;
  const ag = (ca >> 8) & 255;
  const ab = ca & 255;
  const br = (cb >> 16) & 255;
  const bg = (cb >> 8) & 255;
  const bb = cb & 255;
  const to = (v) => Math.round(v).toString(16).padStart(2, "0");
  return "#" + to(ar + (br - ar) * t) + to(ag + (bg - ag) * t) + to(ab + (bb - ab) * t);
}
