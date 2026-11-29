// src/render/renderer.js
// Renderer pemandangan alam 3D isometrik realistis & hidup (tanpa garis kotak).
//
// Arsitektur lapisan render:
//   1. Langit dinamis 24 jam + bintang malam + awan cakrawala (atmosphere.js)
//   2. Permukaan medan kontinu per-piksel dalam potongan ruang-dunia
//      bebas sambungan ubin (terrain-surface.js + terrain-cache.js)
//   3. Animasi air hidup: buih pantai bernapas, riak angin, arus sungai,
//      kilau matahari/bulan, dan lingkaran riak ikan (water-fx.js)
//   4. Rumput padang, bunga liar, & alang-alang tepi danau bergoyang angin (foliage-fx.js)
//   5. Pohon, semak berbunga, dan batu berlumut berlapis yang bergoyang
//      selaras hembusan angin + bayangan terarah (props.js)
//   6. Bayangan awan melintas + kabut pagi lembah (atmosphere.js)
//   7. Kehidupan alam ambien: kawanan burung, kupu-kupu, serbuk sari,
//      dan kunang-kunang malam (ambient-life.js)
//   8. Pewarnaan atmosfer jam emas / malam + vinyet halus (atmosphere.js)

import { tileToScreen, screenToTile } from "./iso.js";
import { getWorldProps, drawPropsForDepth, drawShoreReflections, drawCanopyOverview } from "./props.js";
import { tileMesh } from "./mesh.js";
import { TerrainCache } from "./terrain-cache.js";
import { drawWaterFx } from "./water-fx.js";
import { drawFoliageFx } from "./foliage-fx.js";
import { Atmosphere, daylightAt } from "./atmosphere.js";
import { drawAmbientLife } from "./ambient-life.js";

export class Renderer {
  constructor(world, opts = {}) {
    this.world = world;
    this.tileW = opts.tileWidth ?? 64;
    this.tileH = opts.tileHeight ?? 32;
    this.slabDepth = opts.slabDepth ?? 30;

    this.canvas = null;
    this.ctx = null;
    this.dpr = 1;
    this.cssWidth = 1;
    this.cssHeight = 1;
    this.time = 0;

    this._visible = { x0: 0, y0: 0, x1: 0, y1: 0 };
    // Kualitas adaptif untuk HP RAM 4GB / perangkat kelas bawah.
    this.quality = 1;
    this._frameMs = 16;
    this._slowFrames = 0;
    this._fastFrames = 0;
    this._qCooldown = 0;
    this._tilesDrawn = 0;

    this.terrainCache = new TerrainCache(this.world, this.tileW, this.tileH, this.slabDepth);
    this.atmosphere = new Atmosphere();
  }

  attach(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d", { alpha: false });
    this.terrainCache = new TerrainCache(this.world, this.tileW, this.tileH, this.slabDepth);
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
    canvasSize(this.canvas, cssWidth, cssHeight, this.dpr * this.quality);
  }

  /** Pantau durasi frame dan sesuaikan rasio piksel otomatis di perangkat lambat. */
  updateQuality(moving = false) {
    if (this._qCooldown > 0) this._qCooldown--;
    // Jangan pernah ubah ukuran backbuffer canvas saat pengguna sedang menggeser/zoom!
    if (moving) return;

    const ms = this._frameMs;
    if (ms > 28) {
      this._slowFrames++;
      this._fastFrames = 0;
    } else if (ms < 16) {
      this._fastFrames++;
      this._slowFrames = 0;
    } else {
      this._slowFrames = 0;
      this._fastFrames = 0;
    }

    if (this._qCooldown === 0 && this._slowFrames >= 18 && this.quality > 0.6) {
      this.quality = Math.max(0.6, this.quality - 0.15);
      this._slowFrames = 0;
      this._qCooldown = 48;
      this.applyQuality();
    } else if (this._qCooldown === 0 && this._fastFrames >= 110 && this.quality < 1) {
      this.quality = Math.min(1, this.quality + 0.1);
      this._fastFrames = 0;
      this._qCooldown = 72;
      this.applyQuality();
    }
  }

  applyQuality() {
    if (!this.canvas) return;
    const eff = Math.max(1, this.dpr * this.quality);
    canvasSize(this.canvas, this.cssWidth, this.cssHeight, eff);
  }

  reportFrame(ms) {
    this._frameMs = this._frameMs * 0.8 + Math.min(200, ms) * 0.2;
  }

  // -------------------------------------------------------------------------

  render(camera, state = {}) {
    const ctx = this.ctx;
    if (!ctx) return;
    this.time = state.time ?? this.time;
    const hours = state.hours ?? 11.5;
    const moving = typeof camera.isMoving === "function" ? camera.isMoving() : false;

    this.updateQuality(moving);

    const w = this.cssWidth;
    const h = this.cssHeight;
    const effDpr = Math.max(1, this.dpr * this.quality);
    const z = camera.zoom;
    const originX = w / 2 - camera.x * z;
    const originY = h / 2 - camera.y * z;
    this._originX = originX;
    this._originY = originY;

    // 1) Langit dinamis 24 jam + bintang malam + awan cakrawala (gradien di-cache)
    ctx.setTransform(effDpr, 0, 0, effDpr, 0, 0);
    this.atmosphere.drawSky(ctx, w, h, hours, this.time);

    // Pastikan cache sinkron dengan dunia aktif
    if (this.terrainCache.world !== this.world) this.terrainCache.setWorld(this.world);
    this.terrainCache.setZoom(z);
    this.terrainCache.begin();
    const surface = this.terrainCache.surface();

    this.computeVisible(camera);

    const halfW = w / 2 / z;
    const halfH = h / 2 / z;
    const viewBounds = {
      minX: camera.x - halfW,
      maxX: camera.x + halfW,
      minY: camera.y - halfH,
      maxY: camera.y + halfH,
    };

    // 2) Masuk koordinat dunia (piksel isometrik kontinu)
    ctx.setTransform(effDpr * z, 0, 0, effDpr * z, effDpr * originX, effDpr * originY);

    // 2a) Permukaan medan bebas garis kotak:
    //     - Saat kamera digeser/di-zoom: allowBuild=false (0 ms beban CPU!)
    //     - Saat kamera tenang: bangun maks 1-2 potongan kecil (~4 ms) per frame
    const budgetMs = this._frameMs > 22 ? 5 : 8;
    this._tilesDrawn = this.terrainCache.drawVisible(
      ctx,
      viewBounds.minX,
      viewBounds.minY,
      viewBounds.maxX,
      viewBounds.maxY,
      z,
      budgetMs,
      !moving,
    );

    // 2b) Pantulan pepohonan tepi danau + animasi air hidup (buih, riak, kilau)
    drawShoreReflections(ctx, this.world, surface, viewBounds, this.tileW, this.tileH, z, this.time);
    drawWaterFx(
      ctx,
      surface,
      viewBounds.minX,
      viewBounds.minY,
      viewBounds.maxX,
      viewBounds.maxY,
      z,
      this.time,
      hours,
    );

    // 2c) Rumput padang, bunga liar, & alang-alang tepi danau bergoyang angin
    drawFoliageFx(
      ctx,
      surface,
      viewBounds.minX,
      viewBounds.minY,
      viewBounds.maxX,
      viewBounds.maxY,
      z,
      this.time,
    );

    // 2d) Pohon, semak berbunga, dan batu berlumut (urutan kedalaman + goyangan angin)
    if (z < 0.52) {
      // Zoom jauh: kanopi hutan yang sudah dipanggang -> 1 drawImage ter-crop!
      drawCanopyOverview(ctx, this.world, surface, viewBounds, this.tileW, this.tileH);
    } else {
      const allowSway = !(moving && this._frameMs > 25);
      this.drawProps(ctx, viewBounds, surface, z, hours, allowSway);
    }

    // 2e) Bayangan awan & kabut danau di ruang layar (source-cropped -> bebas crash GPU di zoom 3x!)
    const worldBounds = surface.worldPixelBounds();
    ctx.setTransform(effDpr, 0, 0, effDpr, 0, 0);
    this.atmosphere.drawCloudShadowsScreen(ctx, worldBounds, originX, originY, z, w, h, this.time, hours);
    this.atmosphere.drawValleyMistScreen(ctx, surface, originX, originY, z, w, h, this.time, hours);

    // 2f) Kehidupan ambien di atas kabut: burung melayang, serbuk sari, kupu-kupu, kunang-kunang
    ctx.setTransform(effDpr * z, 0, 0, effDpr * z, effDpr * originX, effDpr * originY);
    drawAmbientLife(ctx, this.world, surface, viewBounds, {
      zoom: z,
      time: this.time,
      hours,
    });

    this.terrainCache.end(camera.x, camera.y);

    // 3) Overlay layar (kisi opsional, sorotan lembut tanpa kotak, atmosfer jam emas/malam)
    ctx.setTransform(effDpr, 0, 0, effDpr, 0, 0);
    if (state.showGrid) this.drawGrid(ctx, camera, surface);
    if (state.hover && state.hover.tx != null && !moving) {
      this.drawHover(ctx, camera, state.hover, Boolean(state.showGrid), surface);
    }
    this.atmosphere.drawScreenAtmosphere(ctx, w, h, hours, this.time, state.nightOverlay);
  }

  /** Kumpulkan & gambar properti yang terlihat dalam urutan kedalaman isometrik. */
  drawProps(ctx, viewBounds, surface, zoom, hours, allowSway = true) {
    const all = getWorldProps(this.world, surface, this.tileW, this.tileH);
    if (!all.length) return;

    const minX = viewBounds.minX - 64;
    const maxX = viewBounds.maxX + 64;
    const minY = viewBounds.minY - 32;
    const maxY = viewBounds.maxY + 112;

    const visible = [];
    for (let i = 0; i < all.length; i++) {
      const item = all[i];
      if (item.cx < minX || item.cx > maxX || item.cy < minY || item.cy > maxY) continue;
      visible.push(item);
    }
    if (!visible.length) return;

    const surfaceOffset = (x, y) => -surface.surfaceHeightAt(x + 0.5, y + 0.5);
    const day = daylightAt(hours);
    const shadowAlpha = 0.28 + day * 0.72;

    drawPropsForDepth(ctx, visible, surfaceOffset, this.tileW, this.tileH, zoom, this.world, {
      time: this.time,
      surface,
      shadowAlpha,
      preSorted: true,
      allowSway,
    });
  }

  // -------------------------------------------------------------------------
  // Culling
  // -------------------------------------------------------------------------

  computeVisible(camera) {
    const z = camera.zoom;
    const halfW = this.cssWidth / 2 / z;
    const halfH = this.cssHeight / 2 / z;
    // Tambah margin vertikal untuk tinggi bukit & tajuk pohon.
    const corners = [
      screenToTile(camera.x - halfW, camera.y - halfH - 40, this.tileW, this.tileH),
      screenToTile(camera.x + halfW, camera.y - halfH - 40, this.tileW, this.tileH),
      screenToTile(camera.x - halfW, camera.y + halfH + 96, this.tileW, this.tileH),
      screenToTile(camera.x + halfW, camera.y + halfH + 96, this.tileW, this.tileH),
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
    const pad = 3;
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
  // Overlay
  // -------------------------------------------------------------------------

  /** Kisi isometrik opsional (hanya tampil bila pemain menekan tombol Kisi). */
  drawGrid(ctx, camera, surface = null) {
    const vis = this._visible;
    const z = camera.zoom;
    if (z < 0.6) return;
    const originX = this.cssWidth / 2 - camera.x * z;
    const originY = this.cssHeight / 2 - camera.y * z;
    const world = this.world;
    const hw = (this.tileW / 2) * z;
    const hh = (this.tileH / 2) * z;

    ctx.save();
    ctx.globalAlpha = Math.min(1, (z - 0.6) / 0.5) * 0.42;
    ctx.strokeStyle = "rgba(32, 48, 24, 0.55)";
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
        const h00 = surface ? surface.surfaceHeightAt(x, y) : m.h00;
        const h10 = surface ? surface.surfaceHeightAt(x + 1, y) : m.h10;
        const h11 = surface ? surface.surfaceHeightAt(x + 1, y + 1) : m.h11;
        const h01 = surface ? surface.surfaceHeightAt(x, y + 1) : m.h01;
        ctx.moveTo(sx, sy - h00 * z);
        ctx.lineTo(sx + hw, sy + hh - h10 * z);
        ctx.lineTo(sx, sy + this.tileH * z - h11 * z);
        ctx.lineTo(sx - hw, sy + hh - h01 * z);
        ctx.closePath();
      }
    }
    ctx.stroke();
    ctx.restore();
  }

  /**
   * Sorotan pointer:
   *   - Saat Kisi mati (default): lingkaran cahaya lembut organik di tanah
   *     supaya tidak memunculkan garis kotak saat menggerakkan kursor.
   *   - Saat Kisi menyala: sorotan belah ketupat petak yang tegas.
   */
  drawHover(ctx, camera, hover, showGrid = false, surface = null) {
    const z = camera.zoom;
    const originX = this.cssWidth / 2 - camera.x * z;
    const originY = this.cssHeight / 2 - camera.y * z;

    if (!showGrid) {
      const cx = hover.tx + 0.5;
      const cy = hover.ty + 0.5;
      const p = tileToScreen(cx, cy, this.tileW, this.tileH);
      const hgt = surface
        ? surface.surfaceHeightAt(cx, cy)
        : tileMesh(this.world, hover.tx, hover.ty).avg;
      const sx = p.x * z + originX;
      const sy = (p.y - hgt) * z + originY;
      const rx = this.tileW * 0.30 * z;
      const ry = this.tileH * 0.30 * z;

      ctx.save();
      const pulse = 0.88 + 0.12 * Math.sin(this.time * 3.2);
      ctx.fillStyle = `rgba(255, 252, 232, ${(0.12 * pulse).toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(sx, sy, rx * 1.05, ry * 1.05, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = `rgba(255, 252, 236, ${(0.42 * pulse).toFixed(3)})`;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.ellipse(sx, sy, rx * 0.78, ry * 0.78, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      return;
    }

    const m = tileMesh(this.world, hover.tx, hover.ty);
    const p = tileToScreen(hover.tx, hover.ty, this.tileW, this.tileH);
    const hw = (this.tileW / 2) * z;
    const hh = (this.tileH / 2) * z;
    const sx = p.x * z + originX;
    const sy = p.y * z + originY;

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(sx, sy - m.h00 * z);
    ctx.lineTo(sx + hw, sy + hh - m.h10 * z);
    ctx.lineTo(sx, sy + this.tileH * z - m.h11 * z);
    ctx.lineTo(sx - hw, sy + hh - m.h01 * z);
    ctx.closePath();
    ctx.fillStyle = "rgba(255,255,255,0.14)";
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.88)";
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();
  }

  /** Posisi layar pusat sebuah ubin (untuk efek/panel). */
  tileScreenPos(camera, tx, ty) {
    const z = camera.zoom;
    const originX = this.cssWidth / 2 - camera.x * z;
    const originY = this.cssHeight / 2 - camera.y * z;
    const p = tileToScreen(tx + 0.5, ty + 0.5, this.tileW, this.tileH);
    const surf = this.terrainCache.surface();
    const hgt = surf ? surf.surfaceHeightAt(tx + 0.5, ty + 0.5) : tileMesh(this.world, tx, ty).avg;
    return { x: p.x * z + originX, y: (p.y - hgt) * z + originY };
  }

  /**
   * Layar -> ubin dengan invers proyeksi kontinu memakai tinggi permukaan
   * TerrainSurface, sehingga ketukan di puncak bukit maupun lembah selalu tepat.
   */
  pickTile(camera, screenX, screenY) {
    const z = camera.zoom;
    const originX = this.cssWidth / 2 - camera.x * z;
    const originY = this.cssHeight / 2 - camera.y * z;
    const wx = (screenX - originX) / z;
    const wy = (screenY - originY) / z;

    const surf = this.terrainCache.surface();
    const halfW = this.tileW * 0.5;
    const halfH = this.tileH * 0.5;
    const u = wx / halfW;

    // Iterasi titik tetap cepat (identik dengan rasterizer medan)
    let v = wy / halfH;
    for (let i = 0; i < 6; i++) {
      const fx = 0.5 * (u + v);
      const fy = 0.5 * (v - u);
      const hgt = surf
        ? surf.surfaceHeightAt(fx, fy)
        : this.world.heightAt(fx, fy) - this.world.waterLevel;
      v = (wy + hgt) / halfH;
    }

    const tx = Math.floor(0.5 * (u + v));
    const ty = Math.floor(0.5 * (v - u));
    if (!this.world.inBounds(tx, ty)) return null;
    return { tx, ty };
  }
}

export function canvasSize(canvas, cssWidth, cssHeight, dpr) {
  const nw = Math.max(1, Math.round(cssWidth * dpr));
  const nh = Math.max(1, Math.round(cssHeight * dpr));
  if (canvas.width !== nw) canvas.width = nw;
  if (canvas.height !== nh) canvas.height = nh;
  const sw = cssWidth + "px";
  const sh = cssHeight + "px";
  if (canvas.style.width !== sw) canvas.style.width = sw;
  if (canvas.style.height !== sh) canvas.style.height = sh;
}
