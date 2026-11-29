// src/input/gesture.js
// Pengenal gestur sentuh & pointer multi-jari untuk pan dan pinch-to-zoom.

export class Gesture {
  constructor(opts = {}) {
    this.tapThreshold = opts.tapThreshold ?? 8;
    this.flingMaxAgeMs = opts.flingMaxAgeMs ?? 90;
    this.pointers = new Map();
    this.active = false;
    this.mode = null; // null | "pan" | "pinch"

    this.downX = 0;
    this.downY = 0;
    this.lastX = 0;
    this.lastY = 0;
    this.moved = 0;

    this.pinchPair = null; // [idA, idB]
    this.pinchLastDist = 0;
    this.pinchLastMidX = 0;
    this.pinchLastMidY = 0;

    this.velX = 0;
    this.velY = 0;
    this.lastMoveTime = 0;

    this.onPanCallback = opts.onPan || null;
    this.onPinchCallback = opts.onPinch || null;
  }

  init() {
    this.reset();
    return this;
  }

  reset() {
    this.pointers.clear();
    this.active = false;
    this.mode = null;
    this.moved = 0;
    this.pinchPair = null;
    this.pinchLastDist = 0;
    this.velX = 0;
    this.velY = 0;
    this.lastMoveTime = 0;
  }

  /** Mulai pelacakan pointer baru. Mengembalikan mode gestur saat ini. */
  beginPointer(id, x, y, now = 0) {
    this.pointers.set(id, { id, x, y });
    this.active = true;

    if (this.pointers.size === 1) {
      this.mode = "pan";
      this.downX = x;
      this.downY = y;
      this.lastX = x;
      this.lastY = y;
      this.moved = 0;
      this.velX = 0;
      this.velY = 0;
      this.lastMoveTime = now;
      this.pinchPair = null;
    } else if (this.pointers.size >= 2) {
      this.mode = "pinch";
      this.moved = Math.max(this.moved, this.tapThreshold + 1);
      this.velX = 0;
      this.velY = 0;
      this._anchorPinch();
    }
    return this.mode;
  }

  /** Perbarui posisi pointer aktif. Mengembalikan aksi pan/pinch atau null. */
  updatePointer(id, x, y, now = 0) {
    if (!this.pointers.has(id)) return null;
    this.pointers.set(id, { id, x, y });

    if (this.mode === "pinch" && this.pointers.size >= 2) {
      const pair = this._activePair();
      if (!pair) return null;
      const [a, b] = pair;
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const midX = (a.x + b.x) * 0.5;
      const midY = (a.y + b.y) * 0.5;

      const dx = midX - this.pinchLastMidX;
      const dy = midY - this.pinchLastMidY;
      const safePrev = Math.max(1, this.pinchLastDist);
      const safeDist = Math.max(1, dist);
      const scale = dist > 0 && this.pinchLastDist > 0 ? safeDist / safePrev : 1;

      this.pinchLastDist = safeDist;
      this.pinchLastMidX = midX;
      this.pinchLastMidY = midY;
      this.moved += Math.hypot(dx, dy);

      this.onPinch(scale, midX, midY, dx, dy);
      return { type: "pinch", scale, midX, midY, dx, dy };
    }

    if (this.mode === "pan") {
      const dx = x - this.lastX;
      const dy = y - this.lastY;
      this.lastX = x;
      this.lastY = y;
      this.moved += Math.hypot(dx, dy);

      const dt = Math.max(8, now - (this.lastMoveTime || now - 16));
      const instVx = (dx / dt) * 1000;
      const instVy = (dy / dt) * 1000;
      this.velX = this.velX * 0.55 + instVx * 0.45;
      this.velY = this.velY * 0.55 + instVy * 0.45;
      this.lastMoveTime = now;

      this.onPan(dx, dy);
      return { type: "pan", dx, dy, moved: this.moved };
    }

    return null;
  }

  /** Akhiri pelacakan pointer. Mengembalikan hasil tap/fling/transition. */
  endPointer(id, x, y, now = 0) {
    if (!this.pointers.has(id)) return null;
    this.pointers.delete(id);

    if (this.pointers.size >= 2) {
      // Masih ada >=2 jari: jangkar ulang pasangan cubit agar tidak melompat.
      this.mode = "pinch";
      this._anchorPinch();
      return { type: "pinch-continue" };
    }

    if (this.pointers.size === 1) {
      // Dari cubit ke geser 1 jari: mulai ulang dari posisi jari tersisa.
      const [only] = this.pointers.values();
      this.mode = "pan";
      this.lastX = only.x;
      this.lastY = only.y;
      this.velX = 0;
      this.velY = 0;
      this.lastMoveTime = now;
      this.pinchPair = null;
      this.moved = Math.max(this.moved, this.tapThreshold + 1);
      return { type: "pinch-to-pan" };
    }

    const wasTap = this.moved < this.tapThreshold && this.mode === "pan";
    const freshFling = now - this.lastMoveTime <= this.flingMaxAgeMs;
    const vx = freshFling ? this.velX : 0;
    const vy = freshFling ? this.velY : 0;
    const prevMode = this.mode;

    this.active = false;
    this.mode = null;
    this.pinchPair = null;
    this.velX = 0;
    this.velY = 0;

    return {
      type: wasTap ? "tap" : "end",
      x,
      y,
      downX: this.downX,
      downY: this.downY,
      prevMode,
      vx,
      vy,
    };
  }

  _activePair() {
    if (this.pinchPair) {
      const a = this.pointers.get(this.pinchPair[0]);
      const b = this.pointers.get(this.pinchPair[1]);
      if (a && b) return [a, b];
    }
    const vals = [...this.pointers.values()];
    if (vals.length < 2) return null;
    this.pinchPair = [vals[0].id, vals[1].id];
    return [vals[0], vals[1]];
  }

  _anchorPinch() {
    const pair = this._activePair();
    if (!pair) return;
    const [a, b] = pair;
    this.pinchLastDist = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
    this.pinchLastMidX = (a.x + b.x) * 0.5;
    this.pinchLastMidY = (a.y + b.y) * 0.5;
  }

  onPinch(scale, midX, midY, dx = 0, dy = 0) {
    this.onPinchCallback?.(scale, midX, midY, dx, dy);
  }

  onPan(dx, dy) {
    this.onPanCallback?.(dx, dy);
  }
}
