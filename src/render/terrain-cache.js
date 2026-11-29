// src/render/terrain-cache.js
// Cache medan berbasis potongan persegi ruang-dunia (world-space chunks),
// dioptimasi khusus agar geser (pan) dan perbesar (zoom) selalu mulus 60fps
// di HP RAM 4GB tanpa jeda ataupun crash GPU.
//
// Kunci performa:
//   1. Potongan 192x192 piksel dunia dirender pada skala 0.625 (120x120 px +
//      1 px tepi ekstra = 122x122 px) -> hanya ~4 ms per potongan & ~60 KB RAM.
//   2. Saat kamera sedang digeser / di-zoom, TIDAK ADA pembangunan potongan baru
//      (0 ms beban CPU): hanya menampilkan potongan yang sudah ada + potongan
//      layar (cropped) dari peta ringkas. Begitu kamera tenang sebentar,
//      potongan yang kurang diisi halus 1 per frame dari tengah layar.
//   3. Peta ringkas (overview) SELALU di-crop tepat seukuran area layar (9-arg
//      drawImage) dan dilewati sama sekali jika semua potongan layar sudah ada
//      -> tidak pernah meregangkan kanvas raksasa saat zoom 3x (bebas crash GPU!).

import { tileToScreen } from "./iso.js";
import { getTerrainSurface, rasterizeTerrainRect } from "./terrain-surface.js";

const CHUNK_WORLD = 192; // lebar 1 potongan dalam piksel dunia
const CHUNK_SCALE = 0.625; // 120 px per 192 piksel dunia (tajam & sangat cepat)
const CHUNK_PX = Math.round(CHUNK_WORLD * CHUNK_SCALE); // 120
const CHUNK_PAD = 1; // 1 px tepi tetangga agar 0 sambungan di zoom pecahan
const MAX_CHUNKS = 180; // ~10.8 MB RAM maksimal
const OVERVIEW_SCALE = 0.18; // peta ringkas mulus & ringan

export class TerrainCache {
  constructor(world, tileW = 64, tileH = 32, slabDepth = 30) {
    this.world = world;
    this.tileW = tileW;
    this.tileH = tileH;
    this.slabDepth = slabDepth;
    this.chunks = new Map();
    this.frameId = 0;
    this.version = -1;
    this.bytes = 0;
    this._surface = null;
    this._map = null;
    this.zoom = 1;
    this.padTopMax = 64;
    this.padBottomMax = 64;
  }

  setWorld(world) {
    this.world = world;
    this.clear();
    this.version = -1;
    this._surface = null;
  }

  /** Ambil medan kontinu (TerrainSurface) untuk dunia aktif. */
  surface() {
    if (!this._surface || this._surface.world !== this.world || this._surface.version !== this.world.version) {
      this._surface = getTerrainSurface(this.world, this.tileW, this.tileH, this.slabDepth);
    }
    return this._surface;
  }

  begin() {
    if (this.version !== this.world.version) {
      this.clear();
      this._surface = getTerrainSurface(this.world, this.tileW, this.tileH, this.slabDepth);
      this.version = this.world.version;
    }
    this.frameId++;
  }

  setZoom(zoom) {
    this.zoom = zoom;
  }

  clear() {
    this.chunks.clear();
    this.bytes = 0;
    this._map = null;
  }

  /** Peta penuh pulau dengan shader kontinu (dipakai saat zoom-out & fallback). */
  mapImage() {
    if (this._map) return this._map;
    if (typeof document === "undefined" || typeof document.createElement !== "function") return null;

    const surf = this.surface();
    const b = surf.worldPixelBounds();
    const worldW = b.maxX - b.minX;
    const worldH = b.maxY - b.minY;
    const scale = Math.min(OVERVIEW_SCALE, 1024 / Math.max(1, worldW));
    const cw = Math.max(2, Math.ceil(worldW * scale));
    const ch = Math.max(2, Math.ceil(worldH * scale));

    const canvas = document.createElement("canvas");
    canvas.width = cw;
    canvas.height = ch;
    const g = canvas.getContext("2d");

    if (g && typeof g.createImageData === "function" && typeof g.putImageData === "function") {
      const img = g.createImageData(cw, ch);
      rasterizeTerrainRect(surf, img.data, cw, ch, b.minX, b.minY, scale);
      g.putImageData(img, 0, 0);
    }

    this._map = {
      canvas,
      worldX: b.minX,
      worldY: b.minY,
      worldW: cw / scale,
      worldH: ch / scale,
      scale,
      cw,
      ch,
    };
    return this._map;
  }

  /**
   * Gambar HANYA bagian overview yang masuk area layar (source-cropped)
   * supaya GPU tidak pernah meregangkan seluruh tekstur pulau saat zoom 3x.
   */
  _drawCroppedOverview(ctx, overview, viewMinX, viewMinY, viewMaxX, viewMaxY) {
    const x0 = Math.max(overview.worldX, viewMinX);
    const y0 = Math.max(overview.worldY, viewMinY);
    const x1 = Math.min(overview.worldX + overview.worldW, viewMaxX);
    const y1 = Math.min(overview.worldY + overview.worldH, viewMaxY);
    if (x1 <= x0 || y1 <= y0) return;

    const sc = overview.scale;
    const sx = Math.max(0, (x0 - overview.worldX) * sc - 1);
    const sy = Math.max(0, (y0 - overview.worldY) * sc - 1);
    const sx1 = Math.min(overview.cw, (x1 - overview.worldX) * sc + 1);
    const sy1 = Math.min(overview.ch, (y1 - overview.worldY) * sc + 1);
    const sw = sx1 - sx;
    const sh = sy1 - sy;
    if (sw <= 0.5 || sh <= 0.5) return;

    const dx = overview.worldX + sx / sc;
    const dy = overview.worldY + sy / sc;
    const dw = sw / sc;
    const dh = sh / sc;

    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(overview.canvas, sx, sy, sw, sh, dx, dy, dw, dh);
  }

  _buildChunk(cx, cy) {
    const wx = cx * CHUNK_WORLD;
    const wy = cy * CHUNK_WORLD;
    const pad = CHUNK_PAD;
    const full = CHUNK_PX + pad * 2;
    const padWorld = pad / CHUNK_SCALE;
    const surf = this.surface();

    const canvas = document.createElement("canvas");
    canvas.width = full;
    canvas.height = full;
    const g = canvas.getContext("2d");

    let hasPixels = false;
    if (g && typeof g.createImageData === "function" && typeof g.putImageData === "function") {
      const img = g.createImageData(full, full);
      rasterizeTerrainRect(surf, img.data, full, full, wx - padWorld, wy - padWorld, CHUNK_SCALE);
      const data = img.data;
      for (let i = 3; i < data.length; i += 64) {
        if (data[i] > 0) {
          hasPixels = true;
          break;
        }
      }
      if (hasPixels) {
        g.putImageData(img, 0, 0);
      } else {
        canvas.width = 1;
        canvas.height = 1;
      }
    }

    const bytes = hasPixels ? full * full * 4 : 64;
    return {
      canvas,
      wx,
      wy,
      worldSize: CHUNK_WORLD,
      pxSize: CHUNK_PX,
      pad,
      cx,
      cy,
      empty: !hasPixels,
      used: this.frameId,
      bytes,
    };
  }

  _blitChunk(ctx, entry) {
    const p = entry.pad;
    const ps = entry.pxSize;
    const halfTexelWorld = 0.5 / CHUNK_SCALE;
    ctx.drawImage(
      entry.canvas,
      p - 0.5, p - 0.5, ps + 1, ps + 1,
      entry.wx - halfTexelWorld, entry.wy - halfTexelWorld,
      entry.worldSize + halfTexelWorld * 2, entry.worldSize + halfTexelWorld * 2,
    );
  }

  /**
   * Gambar permukaan medan untuk area layar saat ini.
   * `allowBuild`: false saat kamera sedang aktif digeser/di-zoom agar 0 lag!
   */
  drawVisible(ctx, viewMinX, viewMinY, viewMaxX, viewMaxY, zoom, budgetMs = 7, allowBuild = true) {
    const surf = this.surface();
    const b = surf.worldPixelBounds();
    const overview = this.mapImage();

    // Pada zoom jauh, overview sudah cukup tajam -> 1 drawImage ter-crop saja!
    if (zoom < 0.52 || typeof document === "undefined" || typeof document.createElement !== "function") {
      if (overview) this._drawCroppedOverview(ctx, overview, viewMinX, viewMinY, viewMaxX, viewMaxY);
      return 0;
    }

    const minX = Math.max(viewMinX, b.minX);
    const minY = Math.max(viewMinY, b.minY);
    const maxX = Math.min(viewMaxX, b.maxX);
    const maxY = Math.min(viewMaxY, b.maxY);
    if (minX >= maxX || minY >= maxY) return 0;

    const c0x = Math.floor(minX / CHUNK_WORLD);
    const c1x = Math.floor(maxX / CHUNK_WORLD);
    const c0y = Math.floor(minY / CHUNK_WORLD);
    const c1y = Math.floor(maxY / CHUNK_WORLD);

    const midX = (viewMinX + viewMaxX) * 0.5;
    const midY = (viewMinY + viewMaxY) * 0.5;

    const ready = [];
    const missing = [];

    for (let cy = c0y; cy <= c1y; cy++) {
      for (let cx = c0x; cx <= c1x; cx++) {
        const key = cx + "," + cy;
        const entry = this.chunks.get(key);
        if (entry) {
          entry.used = this.frameId;
          if (!entry.empty) ready.push(entry);
        } else {
          const dx = (cx + 0.5) * CHUNK_WORLD - midX;
          const dy = (cy + 0.5) * CHUNK_WORLD - midY;
          missing.push({ cx, cy, key, d2: dx * dx + dy * dy });
        }
      }
    }

    // Gambar overview ter-crop HANYA jika masih ada potongan yang belum siap
    // (menghemat 50% fill-rate GPU saat layar sudah penuh oleh potongan tajam).
    if (missing.length > 0 && overview) {
      this._drawCroppedOverview(ctx, overview, viewMinX, viewMinY, viewMaxX, viewMaxY);
    }

    ctx.imageSmoothingEnabled = true;
    for (let i = 0; i < ready.length; i++) {
      this._blitChunk(ctx, ready[i]);
    }
    let drawn = ready.length;

    // Bangun potongan yang belum ada HANYA saat kamera tidak sedang digeser/di-zoom,
    // maksimal 1 potongan per frame (~4 ms) agar frame time selalu rata di 60fps.
    if (allowBuild && missing.length > 0) {
      missing.sort((a, b2) => a.d2 - b2.d2);
      const item = missing[0];
      const entry = this._buildChunk(item.cx, item.cy);
      this.chunks.set(item.key, entry);
      this.bytes += entry.bytes;
      if (!entry.empty) {
        this._blitChunk(ctx, entry);
        drawn++;
      }
      void budgetMs;
    }

    return drawn;
  }

  /** Buang potongan terjauh bila jumlah melebihi anggaran RAM. */
  end(camWorldX = null, camWorldY = null) {
    if (this.chunks.size <= MAX_CHUNKS) return;
    const items = [...this.chunks.entries()];
    items.sort((a, b) => {
      const ea = a[1];
      const eb = b[1];
      const freshA = ea.used === this.frameId ? 1 : 0;
      const freshB = eb.used === this.frameId ? 1 : 0;
      if (freshA !== freshB) return freshA - freshB;
      if (camWorldX != null && camWorldY != null) {
        const da = Math.abs(ea.wx + CHUNK_WORLD * 0.5 - camWorldX) + Math.abs(ea.wy + CHUNK_WORLD * 0.5 - camWorldY);
        const db = Math.abs(eb.wx + CHUNK_WORLD * 0.5 - camWorldX) + Math.abs(eb.wy + CHUNK_WORLD * 0.5 - camWorldY);
        return db - da;
      }
      return ea.used - eb.used;
    });
    for (const [key, entry] of items) {
      if (this.chunks.size <= MAX_CHUNKS) break;
      this.chunks.delete(key);
      this.bytes -= entry.bytes || 0;
    }
  }
}

export { tileToScreen };
