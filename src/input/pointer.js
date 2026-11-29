// src/input/pointer.js
// Input pointer terpadu (mouse + sentuh): seret untuk geser peta,
// roda mouse / cubit dua jari untuk zoom, ketuk untuk memilih ubin.
//
// Modul ini TIDAK menyentuh canvas langsung selain lewat callback;
// renderer & kamera disuntikkan supaya mudah diuji tanpa browser.

import { Gesture } from "./gesture.js";

export class PointerInput {
  /**
   * @param {object} opts
   * @param {import("../render/renderer.js").Renderer} opts.renderer
   * @param {import("../render/camera.js").Camera} opts.camera
   * @param {HTMLElement} opts.target
   * @param {object} opts.handlers { onHover, onTap, onPanStart, onPanEnd, onPinchStart, onPinchEnd }
   */
  constructor(opts = {}) {
    this.renderer = opts.renderer;
    this.camera = opts.camera;
    this.target = opts.target;
    this.handlers = opts.handlers || {};
    this.enabled = true;
    this._lastHoverMs = 0;

    this.gesture = new Gesture({
      tapThreshold: 8,
      onPan: (dx, dy) => {
        if (dx !== 0 || dy !== 0) this.camera.pan(dx, dy);
      },
      onPinch: (scale, midX, midY, dx, dy) => {
        if (dx !== 0 || dy !== 0) this.camera.pan(dx, dy);
        if (scale !== 1) this.camera.zoomAt(midX, midY, scale);
      },
    });

    this._onDown = this.onDown.bind(this);
    this._onMove = this.onMove.bind(this);
    this._onUp = this.onUp.bind(this);
    this._onWheel = this.onWheel.bind(this);
    this._onLeave = this.onLeave.bind(this);
    this._onTouchBlock = (e) => {
      if (this.enabled) e.preventDefault();
    };
    this._onContextMenu = (e) => e.preventDefault();
    this._onWindowBlur = () => {
      this.gesture.reset();
      this.handlers.onHover?.(null);
    };
  }

  get pointers() {
    return this.gesture.pointers;
  }

  get mode() {
    return this.gesture.mode;
  }

  attach() {
    if (!this.target) return this;
    const t = this.target;
    t.addEventListener("pointerdown", this._onDown);
    t.addEventListener("pointermove", this._onMove);
    t.addEventListener("pointerup", this._onUp);
    t.addEventListener("pointercancel", this._onUp);
    t.addEventListener("lostpointercapture", this._onUp);
    t.addEventListener("pointerleave", this._onLeave);
    t.addEventListener("wheel", this._onWheel, { passive: false });
    t.addEventListener("touchstart", this._onTouchBlock, { passive: false });
    t.addEventListener("touchmove", this._onTouchBlock, { passive: false });
    t.addEventListener("gesturestart", this._onTouchBlock, { passive: false });
    t.addEventListener("gesturechange", this._onTouchBlock, { passive: false });
    t.addEventListener("gestureend", this._onTouchBlock, { passive: false });
    t.addEventListener("contextmenu", this._onContextMenu);
    if (typeof window !== "undefined") {
      window.addEventListener("blur", this._onWindowBlur);
    }
    return this;
  }

  detach() {
    const t = this.target;
    if (t) {
      t.removeEventListener("pointerdown", this._onDown);
      t.removeEventListener("pointermove", this._onMove);
      t.removeEventListener("pointerup", this._onUp);
      t.removeEventListener("pointercancel", this._onUp);
      t.removeEventListener("lostpointercapture", this._onUp);
      t.removeEventListener("pointerleave", this._onLeave);
      t.removeEventListener("wheel", this._onWheel);
      t.removeEventListener("touchstart", this._onTouchBlock);
      t.removeEventListener("touchmove", this._onTouchBlock);
      t.removeEventListener("gesturestart", this._onTouchBlock);
      t.removeEventListener("gesturechange", this._onTouchBlock);
      t.removeEventListener("gestureend", this._onTouchBlock);
      t.removeEventListener("contextmenu", this._onContextMenu);
    }
    if (typeof window !== "undefined") {
      window.removeEventListener("blur", this._onWindowBlur);
    }
    this.gesture.reset();
  }

  _now(e) {
    if (e && typeof e.timeStamp === "number" && e.timeStamp > 0) return e.timeStamp;
    return typeof performance !== "undefined" ? performance.now() : Date.now();
  }

  localPoint(e) {
    if (e.target === this.target && typeof e.offsetX === "number" && typeof e.offsetY === "number") {
      return { x: e.offsetX, y: e.offsetY };
    }
    const rect = this.target.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  onDown(e) {
    if (!this.enabled) return;
    if (e.pointerType === "mouse" && e.button !== undefined && e.button !== 0 && e.button !== 1) return;
    try {
      this.target.setPointerCapture?.(e.pointerId);
    } catch {
      // Abaikan jika pointerId sintetis tidak mendukung capture
    }

    const p = this.localPoint(e);
    const prevMode = this.gesture.mode;
    const mode = this.gesture.beginPointer(e.pointerId, p.x, p.y, this._now(e));

    this.camera.stopInertia?.();
    if (mode === "pan" && prevMode !== "pan") {
      this.handlers.onPanStart?.();
    } else if (mode === "pinch" && prevMode !== "pinch") {
      this.handlers.onHover?.(null);
      this.handlers.onPinchStart?.();
    }
  }

  onMove(e) {
    if (!this.enabled) return;
    const p = this.localPoint(e);
    const now = this._now(e);

    if (!this.gesture.pointers.has(e.pointerId)) {
      if (e.pointerType === "touch") return;
      if (now - this._lastHoverMs < 28) return;
      this._lastHoverMs = now;
      this.handlers.onHover?.(this.renderer.pickTile(this.camera, p.x, p.y));
      return;
    }

    const res = this.gesture.updatePointer(e.pointerId, p.x, p.y, now);
    if (res && res.type === "pan" && res.moved >= this.gesture.tapThreshold) {
      this.handlers.onHover?.(null);
    }
  }

  onUp(e) {
    if (!this.gesture.pointers.has(e.pointerId)) return;
    try {
      this.target.releasePointerCapture?.(e.pointerId);
    } catch {
      // Abaikan jika sudah dilepas browser
    }

    const p = this.localPoint(e);
    const res = this.gesture.endPointer(e.pointerId, p.x, p.y, this._now(e));
    if (!res) return;

    if (res.type === "pinch-to-pan") {
      this.handlers.onPinchEnd?.();
      return;
    }

    if (res.type === "tap") {
      const tile = this.renderer.pickTile(this.camera, p.x, p.y);
      if (tile) this.handlers.onTap?.(tile);
      this.handlers.onPanEnd?.(res.downX, res.downY);
      return;
    }

    if (res.type === "end") {
      if (res.prevMode === "pinch") {
        this.handlers.onPinchEnd?.();
      } else if (res.prevMode === "pan") {
        if (Math.abs(res.vx) > 120 || Math.abs(res.vy) > 120) {
          this.camera.fling(res.vx * 0.06, res.vy * 0.06);
        }
      }
      this.handlers.onPanEnd?.(res.downX, res.downY);
    }
  }

  onLeave() {
    if (!this.gesture.active) {
      this.handlers.onHover?.(null);
    }
  }

  onWheel(e) {
    if (!this.enabled) return;
    e.preventDefault();
    const p = this.localPoint(e);
    const dy = Math.max(-180, Math.min(180, e.deltaY));
    const factor = Math.pow(1.0018, -dy);
    this.camera.zoomAt(p.x, p.y, factor);
    this.handlers.onHover?.(null);
  }

  /** Zoom tombol +/- dengan pusat layar. */
  zoomBy(factor) {
    const c = this.camera.screenCenter();
    this.camera.zoomAt(c.x, c.y, factor);
  }
}
