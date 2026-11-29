// src/render/renderer.js
// Renderer isometrik: tanah (belah ketupat), tebing/tepi, pesisir, properti
// (pohon/batu), kisi tipis, dan sorotan ubin.
//
// Urutan gambar per ubin (painter's algorithm):
//   untuk setiap depth d = x + y:
//     - ubin no. d digambar SEBELUM ubin d+1.
//     - dalam satu ubin: dinding tebing dulu, baru permukaan, baru properti.
//   Ubin (x, y) bertetangga depan dengan (x+1, y) dan (x, y+1), keduanya
//   punya depth lebih besar, jadi wajar ditutupi. Tetangga belakang
//   punya depth lebih kecil, jadi tidak pernah menutupi.
//
// Optimasi:
//   - Permukaan & tebing dikelompokkan per warna (Path2D) & di-fill sekali.
//   - Tidak ada offscreen canvas seukuran dunia (hemat RAM).
//   - Properti hanya untuk ubin yang terlihat.

import { tileToScreen, screenToTile, diamondToPath, shadeColor, tileNoise } from "./iso.js";
import { getVisual, isWaterTile } from "./tileset.js";
import { collectPropsByDepth, drawPropsForDepth } from "./props.js";

const SHADE_STEPS = 4;

export class Renderer {
  constructor(world, opts = {}) {
    this.world = world;
    this.tileW = opts.tileWidth ?? 64;
    this.tileH = opts.tileHeight ?? 32;
    this.elevStep = opts.elevationStep ?? 8;
    this.edgeThickness = opts.edgeThickness ?? 14;
    this.waterDrop = opts.waterDrop ?? 9;

    this.canvas = null;
    this.ctx = null;
    this.dpr = 1;
    this.cssWidth = 1;
    this.cssHeight = 1;
    this.time = 0;
    this.frame = 0;

    this._visible = { x0: 0, y0: 0, x1: 0, y1: 0 };
    this._baseGradient = null;
  }

  attach(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d", { alpha: false });
    return this;
  }

  resize(cssWidth, cssHeight, dpr = 1) {
    this.cssWidth = cssWidth;
    this.cssHeight = cssHeight;
    this.dpr = Math.max(1, Math.min(dpr, 2));
    if (!this.canvas) return;
    canvasSize(this.canvas, cssWidth, cssHeight, this.dpr);
    this._baseGradient = null;
  }

  // -------------------------------------------------------------------------

  render(camera, state = {}) {
    const ctx = this.ctx;
    if (!ctx) return;
    this.time = state.time ?? this.time;
    this.frame++;

    const w = this.cssWidth;
    const h = this.cssHeight;
    const z = camera.zoom;
    const originX = w / 2 - camera.x * z;
    const originY = h / 2 - camera.y * z;

    // Latar langit lembut.
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    if (!this._baseGradient) {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, "#d5e7f0");
      g.addColorStop(0.5, "#e9f0e2");
      g.addColorStop(1, "#dfe7d2");
      this._baseGradient = g;
    }
    ctx.fillStyle = this._baseGradient;
    ctx.fillRect(0, 0, w, h);

    this.computeVisible(camera);
    const vis = this._visible;
    if (vis.x1 < vis.x0 || vis.y1 < vis.y0) return;

    // Transform ke koordinat dunia (piksel solid slab, tanpa elevasi).
    ctx.setTransform(this.dpr * z, 0, 0, this.dpr * z, this.dpr * originX, this.dpr * originY);

    this.drawWorldSlab(ctx);
    this.drawTerrain(ctx, vis, z);

    // Kembali ke koordinat layar untuk overlay.
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    if (state.showGrid) this.drawGrid(ctx, camera);
    if (state.hover && state.hover.tx != null) this.drawHover(ctx, camera, state.hover);
    if (state.nightOverlay) {
      ctx.fillStyle = state.nightOverlay;
      ctx.fillRect(0, 0, w, h);
    }
    this.drawVignette(ctx, w, h);
  }

  /** Vignette halus agar fokus ke tengah peta (disimpan sebagai pola gradien). */
  drawVignette(ctx, w, h) {
    if (!this._vignette || this._vignetteW !== w || this._vignetteH !== h) {
      const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.42, w / 2, h / 2, Math.max(w, h) * 0.78);
      g.addColorStop(0, "rgba(20, 30, 12, 0)");
      g.addColorStop(1, "rgba(20, 30, 12, 0.20)");
      this._vignette = g;
      this._vignetteW = w;
      this._vignetteH = h;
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
      if (c.tx < x0) x0 = c.tx;
      if (c.ty < y0) y0 = c.ty;
      if (c.tx > x1) x1 = c.tx;
      if (c.ty > y1) y1 = c.ty;
    }
    const pad = 2;
    this._visible.x0 = Math.max(0, Math.floor(x0) - pad);
    this._visible.y0 = Math.max(0, Math.floor(y0) - pad);
    this._visible.x1 = Math.min(this.world.width - 1, Math.ceil(x1) + pad);
    this._visible.y1 = Math.min(this.world.height - 1, Math.ceil(y1) + pad);
    return this._visible;
  }

  /** Offset vertikal permukaan ubin dari posisi diamonds-nya. */
  surfaceOffset(tx, ty) {
    const elev = this.world.getElevation(tx, ty);
    const tile = this.world.getTile(tx, ty);
    const drop = isWaterTile(tile) ? this.waterDrop : 0;
    return -(elev * this.elevStep) + drop;
  }

  // -------------------------------------------------------------------------
  // Slab dasar (tepi tebal di bawah dunia, seperti diorama)
  // -------------------------------------------------------------------------

  drawWorldSlab(ctx) {
    const w = this.world.width;
    const h = this.world.height;
    const t = this.tileW;
    const th = this.tileH;
    const depth = 30;

    const a = tileToScreen(0, 0, t, th);
    const b = tileToScreen(w, 0, t, th);
    const c = tileToScreen(w, h, t, th);
    const d = tileToScreen(0, h, t, th);

    // Sisi samping kiri & kanan dulu (mereka berada "di belakang" permukaan).
    ctx.beginPath();
    ctx.moveTo(d.x, d.y);
    ctx.lineTo(c.x, c.y);
    ctx.lineTo(c.x, c.y + depth);
    ctx.lineTo(d.x, d.y + depth);
    ctx.closePath();
    ctx.fillStyle = "#4b4230";
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(c.x, c.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(b.x, b.y + depth);
    ctx.lineTo(c.x, c.y + depth);
    ctx.closePath();
    ctx.fillStyle = "#564b36";
    ctx.fill();

    // Tanah dasar tipis di bawah semua ubin (menutup celah antaru bin).
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(c.x, c.y);
    ctx.lineTo(d.x, d.y);
    ctx.closePath();
    ctx.fillStyle = "#6f6142";
    ctx.fill();
  }

  // -------------------------------------------------------------------------
  // Tanah + properti, dikelompokkan per kedalaman (x + y).
  // -------------------------------------------------------------------------

  drawTerrain(ctx, vis, zoom) {
    const world = this.world;
    const t = this.tileW;
    const th = this.tileH;
    const propsByDepth = collectPropsByDepth(world, vis);
    const surfaceOffset = (x, y) => this.surfaceOffset(x, y);

    for (let d = vis.x0 + vis.y0; d <= vis.x1 + vis.y1; d++) {
      const sx = Math.max(vis.x0, d - vis.y1);
      const ex = Math.min(vis.x1, d - vis.y0);
      if (sx > ex) continue;

      const faces = new Map();
      const surfaces = new Map();

      for (let x = sx; x <= ex; x++) {
        const y = d - x;
        const tile = world.getTile(x, y);
        if (!tile) continue;
        const visual = getVisual(tile);
        const off = this.surfaceOffset(x, y);
        const p = tileToScreen(x, y, t, th);

        // Dinding tepi: hanya ke arah tetangga "depan" yang lebih rendah.
        if (x + 1 >= world.width) {
          this.addWall(faces, p, off, th, "right", this.edgeThickness, shadeColor(visual.cliff, 0.06));
        } else {
          const h = off - this.surfaceOffset(x + 1, y);
          if (h > 0.5) this.addWall(faces, p, off, th, "right", h, shadeColor(visual.cliff, 0.06));
        }
        if (y + 1 >= world.height) {
          this.addWall(faces, p, off, th, "left", this.edgeThickness, shadeColor(visual.cliff, -0.12));
        } else {
          const h = off - this.surfaceOffset(x, y + 1);
          if (h > 0.5) this.addWall(faces, p, off, th, "left", h, shadeColor(visual.cliff, -0.12));
        }

        const shade = (Math.round(tileNoise(x, y, 1) * (SHADE_STEPS - 1)) / (SHADE_STEPS - 1) - 0.5) * 0.07;
        const color = shadeColor(visual.surface, shade);
        let sPath = surfaces.get(color);
        if (!sPath) {
          sPath = new Path2D();
          surfaces.set(color, sPath);
        }
        diamondToPath(sPath, x, y, t, th, off);
      }

      for (const [color, path] of faces) {
        ctx.fillStyle = color;
        ctx.fill(path);
      }
      for (const [color, path] of surfaces) {
        ctx.fillStyle = color;
        ctx.fill(path);
      }

      this.drawCoastFoam(ctx, sx, ex, d);

      // Properti & riak air untuk kedalaman ini, SETELAH tanahnya.
      drawPropsForDepth(ctx, propsByDepth.get(d) || [], surfaceOffset, t, th, zoom);
      this.drawDepthDetails(ctx, sx, ex, d);
    }

    this.drawGroundSpeckles(ctx, vis);
  }

  /**
   * Busa tipis di tepi darat yang berbatasan langsung dengan air — membuat
   * garis pantai terbaca jelas walau warnanya mirip, seperti di referensi.
   */
  drawCoastFoam(ctx, sx, ex, d) {
    const world = this.world;
    if (ctx.getTransform().a < 0.6) return;
    const path = new Path2D();
    let any = false;
    const t = this.tileW;
    const th = this.tileH;
    for (let x = sx; x <= ex; x++) {
      const y = d - x;
      const tile = world.getTile(x, y);
      if (!tile || isWaterTile(tile)) continue;
      const off = this.surfaceOffset(x, y);
      const p = tileToScreen(x, y, t, th);
      const hw = t / 2;
      const hh = th / 2;

      // Sisi kanan-bawah (tetangga x+1) menghadap air.
      if (isWaterTile(world.getTile(x + 1, y))) {
        path.moveTo(p.x + hw * 0.82, p.y + off + hh + hh * 0.18);
        path.lineTo(p.x, p.y + off + th - 1.2);
        any = true;
      }
      // Sisi kiri-bawah (tetangga y+1) menghadap air.
      if (isWaterTile(world.getTile(x, y + 1))) {
        path.moveTo(p.x, p.y + off + th - 1.2);
        path.lineTo(p.x - hw * 0.82, p.y + off + hh + hh * 0.18);
        any = true;
      }
    }
    if (any) {
      ctx.strokeStyle = "rgba(240, 250, 247, 0.55)";
      ctx.lineWidth = 2.1;
      ctx.stroke(path);
    }
  }

  /** Riak air + detail kecil per kedalaman supaya tidak tertutup tanah depan. */
  drawDepthDetails(ctx, sx, ex, d) {
    if (ctx.getTransform().a < 0.5) return;
    const phase = this.time * 0.9;
    let hasWater = false;
    ctx.beginPath();
    for (let x = sx; x <= ex; x++) {
      const y = d - x;
      const tile = this.world.getTile(x, y);
      if (!isWaterTile(tile)) continue;
      hasWater = true;
      const n = tileNoise(x, y, 3);
      if (n < 0.68) continue;
      const p = tileToScreen(x, y, this.tileW, this.tileH);
      const cy = p.y + this.surfaceOffset(x, y) + this.tileH * 0.55;
      const cx = p.x + Math.sin(phase + n * 8) * 2;
      ctx.moveTo(cx - 6, cy);
      ctx.quadraticCurveTo(cx, cy + 2.6, cx + 6, cy);
    }
    if (hasWater) {
      ctx.strokeStyle = "rgba(255,255,255,0.30)";
      ctx.lineWidth = 1.3;
      ctx.stroke();
    }
  }

  drawGroundSpeckles(ctx, vis) {
    if (ctx.getTransform().a < 0.6) return;
    const t = this.tileW;
    const th = this.tileH;
    ctx.beginPath();
    for (let x = vis.x0; x <= vis.x1; x++) {
      for (let y = vis.y0; y <= vis.y1; y++) {
        const tile = this.world.getTile(x, y);
        if (tile !== "grass" && tile !== "forest") continue;
        if (tileNoise(x, y, 5) < 0.6) continue;
        const p = tileToScreen(x, y, t, th);
        const off = this.surfaceOffset(x, y);
        const cx = p.x + (tileNoise(x, y, 9) - 0.5) * t * 0.4;
        const cy = p.y + off + th * 0.5 + (tileNoise(x, y, 13) - 0.5) * th * 0.3;
        const r = 2.5 + tileNoise(x, y, 17) * 3.5;
        ctx.moveTo(cx + r, cy);
        ctx.ellipse(cx, cy, r, r * 0.5, 0, 0, Math.PI * 2);
      }
    }
    ctx.fillStyle = "rgba(45,66,26,0.08)";
    ctx.fill();
  }

  neighborOffset(tx, ty) {
    if (!this.world.inBounds(tx, ty)) return this.surfaceOffset(tx, ty) - this.edgeThickness;
    return this.surfaceOffset(tx, ty);
  }

  /** Tambah satu dinding tebing vertikal ke kelompok warna. */
  addWall(bucket, p, off, th, side, height, color) {
    const hw = this.tileW / 2;
    const hh = th / 2;
    const y0 = p.y + off;
    let path = bucket.get(color);
    if (!path) {
      path = new Path2D();
      bucket.set(color, path);
    }
    if (side === "right") {
      path.moveTo(p.x, y0 + th);
      path.lineTo(p.x + hw, y0 + hh);
      path.lineTo(p.x + hw, y0 + hh + height);
      path.lineTo(p.x, y0 + th + height);
    } else {
      path.moveTo(p.x - hw, y0 + hh);
      path.lineTo(p.x, y0 + th);
      path.lineTo(p.x, y0 + th + height);
      path.lineTo(p.x - hw, y0 + hh + height);
    }
    path.closePath();
  }

  // -------------------------------------------------------------------------
  // Overlay layar
  // -------------------------------------------------------------------------

  drawGrid(ctx, camera) {
    const vis = this._visible;
    const z = camera.zoom;
    if (z < 0.55) return;

    const originX = this.cssWidth / 2 - camera.x * z;
    const originY = this.cssHeight / 2 - camera.y * z;
    const t = this.tileW;
    const th = this.tileH;
    const alpha = Math.min(1, (z - 0.55) / 0.5);

    // Satu Path2D berisi garis tepi semua ubin yang terlihat, lalu di-stroke
    // sekali. Garis mengikuti ketinggian permukaan ubin masing-masing.
    const path = new Path2D();
    for (let x = vis.x0; x <= vis.x1; x++) {
      for (let y = vis.y0; y <= vis.y1; y++) {
        const p = tileToScreen(x, y, t, th);
        const off = this.surfaceOffset(x, y);
        const sx = p.x * z + originX;
        const sy = (p.y + off) * z + originY;
        const hw = (t / 2) * z;
        const hh = (th / 2) * z;
        path.moveTo(sx, sy);
        path.lineTo(sx + hw, sy + hh);
        path.lineTo(sx, sy + th * z);
        path.lineTo(sx - hw, sy + hh);
        path.closePath();
      }
    }
    ctx.save();
    ctx.globalAlpha = alpha * 0.55;
    ctx.strokeStyle = "rgba(46, 66, 30, 0.55)";
    ctx.lineWidth = 1;
    ctx.stroke(path);
    ctx.restore();
  }

  drawHover(ctx, camera, hover) {
    const z = camera.zoom;
    const originX = this.cssWidth / 2 - camera.x * z;
    const originY = this.cssHeight / 2 - camera.y * z;
    const p = tileToScreen(hover.tx, hover.ty, this.tileW, this.tileH);
    const off = this.surfaceOffset(hover.tx, hover.ty);
    const hw = (this.tileW / 2) * z;
    const hh = (this.tileH / 2) * z;
    const sx = p.x * z + originX;
    const sy = (p.y + off) * z + originY;

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + hw, sy + hh);
    ctx.lineTo(sx, sy + this.tileH * z);
    ctx.lineTo(sx - hw, sy + hh);
    ctx.closePath();
    ctx.fillStyle = "rgba(255,255,255,0.18)";
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.95)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.strokeStyle = "rgba(30,45,25,0.5)";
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
    return {
      x: p.x * z + originX,
      y: (p.y + this.tileH / 2 + this.surfaceOffset(tx, ty)) * z + originY,
    };
  }

  /** Piksel layar -> ubin terdekat (untuk input). */
  pickTile(camera, screenX, screenY) {
    const z = camera.zoom;
    const originX = this.cssWidth / 2 - camera.x * z;
    const originY = this.cssHeight / 2 - camera.y * z;
    const wx = (screenX - originX) / z;
    const wy = (screenY - originY) / z;

    // Pendekatan pertama abaikan elevasi, lalu koreksi 2x.
    let hit = null;
    let probe = { x: wx, y: wy };
    for (let i = 0; i < 3; i++) {
      const t = screenToTile(probe.x, probe.y, this.tileW, this.tileH);
      const tx = Math.floor(t.tx);
      const ty = Math.floor(t.ty);
      if (!this.world.inBounds(tx, ty)) break;
      hit = { tx, ty };
      const off = this.surfaceOffset(tx, ty);
      probe = { x: wx, y: wy - off };
    }
    return hit;
  }
}

export function canvasSize(canvas, cssWidth, cssHeight, dpr) {
  canvas.width = Math.max(1, Math.round(cssWidth * dpr));
  canvas.height = Math.max(1, Math.round(cssHeight * dpr));
  canvas.style.width = cssWidth + "px";
  canvas.style.height = cssHeight + "px";
}
