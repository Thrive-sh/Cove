// src/render/camera.js
// Kamera isometrik: posisi (piksel dunia), zoom, pan, dan batas dunia.
//
// Konvensi: x/y camera = titik piksel DUNIA yang berada tepat di tengah layar.
// originX/originY di renderer = offset layar sesuai camera+zoom.

import { clamp } from "../core/utils.js";
import { tileToScreen } from "./iso.js";

export class Camera {
  constructor(viewport = { width: 1, height: 1 }, opts = {}) {
    this.x = 0;
    this.y = 0;
    this.zoom = opts.zoom ?? 1;
    this.minZoom = opts.minZoom ?? 0.45;
    this.maxZoom = opts.maxZoom ?? 3.2;
    this.viewport = { width: viewport.width, height: viewport.height };
    this.bounds = null; // { minX, minY, maxX, maxY } dalam piksel dunia
    this.margin = opts.panMargin ?? 4;
    this.inertia = opts.inertia ?? 0.9;
    this.vx = 0;
    this.vy = 0;
    this._lastMoveMs = -1000;
  }

  _nowMs() {
    return typeof performance !== "undefined" ? performance.now() : Date.now();
  }

  /** Tandai bahwa kamera baru saja bergerak / di-zoom. */
  touchMove() {
    this._lastMoveMs = this._nowMs();
  }

  /** True bila kamera sedang aktif digeser, meluncur, atau di-zoom. */
  isMoving(settleMs = 95) {
    if (Math.abs(this.vx) >= 0.1 || Math.abs(this.vy) >= 0.1) return true;
    return this._nowMs() - this._lastMoveMs < settleMs;
  }

  setViewport(width, height) {
    this.viewport.width = width;
    this.viewport.height = height;
  }

  /** Batas dunia dihitung dari ukuran grid + ukuran ubin (isometrik). */
  setWorldBounds(width, height, tileW, tileH) {
    const top = tileToScreen(0, 0, tileW, tileH);
    const right = tileToScreen(width, 0, tileW, tileH);
    const bottom = tileToScreen(width, height, tileW, tileH);
    const left = tileToScreen(0, height, tileW, tileH);
    this.bounds = {
      minX: left.x - tileW,
      maxX: right.x + tileW,
      minY: top.y - tileH,
      maxY: bottom.y + tileH * 2,
    };
    this.tileW = tileW;
    this.tileH = tileH;
  }

  /**
   * Tengahkan kamera pada sebuah ubin.
   * Catatan: bila viewport belum di-set (lebar 0), clampToWorld akan memaksa
   * kamera ke tengah dengan x=0. Karena itu clamp hanya dijalankan bila
   * viewport sudah punya ukuran; kalau belum, posisi dibiarkan apa adanya
   * dan akan di-clamp saat viewport di-set (resize/start).
   */
  centerOnTile(tx, ty) {
    if (!this.tileW) return;
    const p = tileToScreen(tx, ty, this.tileW, this.tileH);
    this.x = p.x;
    this.y = p.y + this.tileH / 2;
    if (this.viewport.width > 0 && this.viewport.height > 0) this.clampToWorld(true);
  }

  centerOnWorld(width, height) {
    this.centerOnTile(width / 2, height / 2);
  }

  pan(dx, dy) {
    this.x -= dx / this.zoom;
    this.y -= dy / this.zoom;
    this.clampToWorld(false);
    this.touchMove();
  }

  /** Pan dengan kelembaman (dipakai saat jari dilepas). */
  fling(dx, dy) {
    this.vx = -dx / this.zoom;
    this.vy = -dy / this.zoom;
    this.touchMove();
  }

  update(dt = 1 / 60) {
    if (Math.abs(this.vx) < 0.05 && Math.abs(this.vy) < 0.05) {
      this.vx = 0;
      this.vy = 0;
      return;
    }
    const decay = Math.pow(this.inertia, dt * 60);
    const stepX = this.vx * (1 - decay) * 3;
    const stepY = this.vy * (1 - decay) * 3;
    this.x += stepX;
    this.y += stepY;
    this.vx *= decay;
    this.vy *= decay;
    this.clampToWorld(false);
    this.touchMove();
  }

  /** Hentikan kecepatan inersia kamera seketika. */
  stopInertia() {
    this.vx = 0;
    this.vy = 0;
  }

  /** Zoom di sekitar titik layar tertentu (mis. tengah dua jari). */
  zoomAt(screenX, screenY, factor) {
    if (!Number.isFinite(factor) || factor <= 0) return;
    const before = this.screenToWorld(screenX, screenY);
    this.zoomBy(factor);
    this.x = before.x - (screenX - this.viewport.width / 2) / this.zoom;
    this.y = before.y - (screenY - this.viewport.height / 2) / this.zoom;
    this.clampToWorld(false);
    this.touchMove();
  }

  /** Set level zoom absolut sambil menjaga titik layar tetap tertambat. */
  setZoomAt(screenX, screenY, level) {
    if (!Number.isFinite(level) || level <= 0) return;
    const factor = level / Math.max(0.0001, this.zoom);
    this.zoomAt(screenX, screenY, factor);
  }

  zoomBy(factor) {
    if (!Number.isFinite(factor) || factor <= 0) return;
    this.zoom = clamp(this.zoom * factor, this.minZoom, this.maxZoom);
    this.touchMove();
  }

  setZoom(level) {
    if (!Number.isFinite(level) || level <= 0) return;
    this.zoom = clamp(level, this.minZoom, this.maxZoom);
    this.touchMove();
  }

  /** Titik tengah layar (koordinat piksel layar CSS). */
  screenCenter() {
    return { x: this.viewport.width / 2, y: this.viewport.height / 2 };
  }

  /** Layar -> piksel dunia (tanpa pembatasan). */
  screenToWorld(sx, sy) {
    return {
      x: (sx - this.viewport.width / 2) / this.zoom + this.x,
      y: (sy - this.viewport.height / 2) / this.zoom + this.y,
    };
  }

  worldToScreen(wx, wy) {
    return {
      x: (wx - this.x) * this.zoom + this.viewport.width / 2,
      y: (wy - this.y) * this.zoom + this.viewport.height / 2,
    };
  }

  /** Apakah kamera sedang memuat seluruh dunia (boleh digeser bebas sedikit). */
  clampToWorld(allowSlack) {
    if (!this.bounds) return;
    const b = this.bounds;
    const halfW = this.viewport.width / 2 / this.zoom;
    const halfH = this.viewport.height / 2 / this.zoom;
    const worldW = b.maxX - b.minX;
    const worldH = b.maxY - b.minY;
    const slack = allowSlack ? 0 : this.margin;

    // Kalau dunia lebih sempit dari layar, kunci di tengah.
    if (worldW <= halfW * 2) {
      this.x = (b.minX + b.maxX) / 2;
    } else {
      this.x = clamp(this.x, b.minX + halfW - slack, b.maxX - halfW + slack);
    }
    if (worldH <= halfH * 2) {
      this.y = (b.minY + b.maxY) / 2;
    } else {
      this.y = clamp(this.y, b.minY + halfH - slack, b.maxY - halfH + slack);
    }
  }

  /** Zoom minimum yang membuat seluruh dunia muat di layar. */
  fitZoom(tileW) {
    if (!this.bounds) return this.minZoom;
    const worldW = this.bounds.maxX - this.bounds.minX;
    const worldH = this.bounds.maxY - this.bounds.minY;
    return clamp(
      Math.min(this.viewport.width / worldW, this.viewport.height / worldH) * 0.92,
      this.minZoom,
      this.maxZoom,
    );
  }
}
