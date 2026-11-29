// src/input/pointer.js
// Input pointer terpadu (mouse + sentuh): seret untuk geser peta,
// roda mouse / cubit dua jari untuk zoom, ketuk untuk memilih ubin.
//
// Modul ini TIDAK menyentuh canvas langsung selain lewat callback;
// renderer & kamera disuntikkan supaya mudah diuji tanpa browser.

export class PointerInput {
  /**
   * @param {object} opts
   * @param {import("../render/renderer.js").Renderer} opts.renderer
   * @param {import("../render/camera.js").Camera} opts.camera
   * @param {HTMLElement} opts.target
   * @param {object} opts.handlers { onHover, onTap, onPanStart, onPanEnd }
   */
  constructor(opts = {}) {
    this.renderer = opts.renderer;
    this.camera = opts.camera;
    this.target = opts.target;
    this.handlers = opts.handlers || {};

    this.pointers = new Map();
    this.mode = null; // "pan" | "pinch"
    this.lastX = 0;
    this.lastY = 0;
    this.downX = 0;
    this.downY = 0;
    this.moved = 0;
    this.pinchStartDist = 0;
    this.pinchStartZoom = 1;
    this.enabled = true;
    // Kecepatan geser terakhir untuk efek lempar (inertia).
    this.velX = 0;
    this.velY = 0;
    this.lastTime = 0;

    this._onDown = this.onDown.bind(this);
    this._onMove = this.onMove.bind(this);
    this._onUp = this.onUp.bind(this);
    this._onWheel = this.onWheel.bind(this);
    this._onLeave = this.onLeave.bind(this);
  }

  attach() {
    if (!this.target) return this;
    const t = this.target;
    t.addEventListener("pointerdown", this._onDown);
    t.addEventListener("pointermove", this._onMove);
    t.addEventListener("pointerup", this._onUp);
    t.addEventListener("pointercancel", this._onUp);
    t.addEventListener("pointerleave", this._onLeave);
    t.addEventListener("wheel", this._onWheel, { passive: false });
    t.addEventListener("contextmenu", (e) => e.preventDefault());
    return this;
  }

  detach() {
    const t = this.target;
    if (!t) return;
    t.removeEventListener("pointerdown", this._onDown);
    t.removeEventListener("pointermove", this._onMove);
    t.removeEventListener("pointerup", this._onUp);
    t.removeEventListener("pointercancel", this._onUp);
    t.removeEventListener("pointerleave", this._onLeave);
    t.removeEventListener("wheel", this._onWheel);
  }

  localPoint(e) {
    const rect = this.target.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  onDown(e) {
    if (!this.enabled) return;
    this.target.setPointerCapture?.(e.pointerId);
    const p = this.localPoint(e);
    this.pointers.set(e.pointerId, p);
    this.moved = 0;
    this.downX = p.x;
    this.downY = p.y;

    if (this.pointers.size === 1) {
      this.mode = "pan";
      this.lastX = p.x;
      this.lastY = p.y;
      this.camera.vx = 0;
      this.camera.vy = 0;
      this.handlers.onPanStart?.();
    } else if (this.pointers.size === 2) {
      this.mode = "pinch";
      const [a, b] = [...this.pointers.values()];
      this.pinchStartDist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      this.pinchStartZoom = this.camera.zoom;
    }
  }

  onMove(e) {
    if (!this.enabled) return;
    const p = this.localPoint(e);

    if (!this.pointers.has(e.pointerId)) {
      // Gerak tanpa menekan: perbarui sorotan ubin (mouse).
      this.handlers.onHover?.(this.renderer.pickTile(this.camera, p.x, p.y));
      return;
    }

    this.pointers.set(e.pointerId, p);

    if (this.mode === "pinch" && this.pointers.size >= 2) {
      const [a, b] = [...this.pointers.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      const targetZoom = (this.pinchStartZoom * dist) / this.pinchStartDist;
      this.camera.setZoom(targetZoom);
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      this.camera.zoomAt(mid.x, mid.y, 1);
      this.handlers.onHover?.(this.renderer.pickTile(this.camera, mid.x, mid.y));
      return;
    }

    if (this.mode === "pan") {
      const dx = p.x - this.lastX;
      const dy = p.y - this.lastY;
      this.moved += Math.hypot(dx, dy);
      this.camera.pan(dx, dy);
      this.lastX = p.x;
      this.lastY = p.y;

      // Simpan kecepatan (px/detik) untuk lemparan saat jari dilepas.
      const now = e.timeStamp || performance.now();
      const dt = Math.max(8, now - (this.lastTime || now - 16));
      this.velX = (dx / dt) * 1000;
      this.velY = (dy / dt) * 1000;
      this.lastTime = now;

      this.handlers.onHover?.(this.renderer.pickTile(this.camera, p.x, p.y));
    }
  }

  onUp(e) {
    if (!this.pointers.has(e.pointerId)) return;
    const p = this.localPoint(e);
    this.pointers.delete(e.pointerId);

    const wasTap = this.moved < 8 && this.pointers.size === 0;
    if (wasTap) {
      const tile = this.renderer.pickTile(this.camera, p.x, p.y);
      if (tile) this.handlers.onTap?.(tile);
    } else if (this.pointers.size === 0 && this.mode === "pan") {
      // Geser cepat lalu lepas -> kamera meluncur sedikit (lembut di HP).
      if (Math.abs(this.velX) > 120 || Math.abs(this.velY) > 120) {
        this.camera.fling(this.velX * 0.06, this.velY * 0.06);
      }
      this.velX = 0;
      this.velY = 0;
    }

    if (this.pointers.size === 1) {
      // Dari cubit ke geser: mulai lagi dari posisi jari yang tersisa.
      const [only] = [...this.pointers.values()];
      this.mode = "pan";
      this.lastX = only.x;
      this.lastY = only.y;
      this.moved = 999; // jangan dianggap ketukan
    } else if (this.pointers.size === 0) {
      this.mode = null;
      this.handlers.onPanEnd?.(this.downX, this.downY);
    }
  }

  onLeave() {
    this.handlers.onHover?.(null);
  }

  onWheel(e) {
    if (!this.enabled) return;
    e.preventDefault();
    const p = this.localPoint(e);
    const factor = Math.pow(1.0018, -e.deltaY);
    this.camera.zoomAt(p.x, p.y, factor);
    this.handlers.onHover?.(this.renderer.pickTile(this.camera, p.x, p.y));
  }

  /** Zoom tombol +/- dengan pusat layar. */
  zoomBy(factor) {
    const c = this.camera.screenCenter();
    this.camera.zoomAt(c.x, c.y, factor);
  }
}
