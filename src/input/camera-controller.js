// src/input/camera-controller.js
// Pengontrol kamera lengkap: menyatukan pan/pinch sentuh, drag/wheel mouse,
// tombol pintas keyboard, dan inersia kamera untuk peta isometrik.

import { PointerInput } from "./pointer.js";

export class CameraController {
  /**
   * @param {object} opts
   * @param {import("../render/camera.js").Camera} opts.camera
   * @param {import("../render/renderer.js").Renderer} opts.renderer
   * @param {HTMLElement} opts.target
   * @param {import("./keyboard.js").Keyboard} [opts.keyboard]
   * @param {number} [opts.keyboardPanSpeed=520]
   * @param {object} [opts.handlers]
   */
  constructor(opts = {}) {
    this.camera = opts.camera;
    this.renderer = opts.renderer;
    this.target = opts.target;
    this.keyboard = opts.keyboard || null;
    this.keyboardPanSpeed = opts.keyboardPanSpeed ?? 520;
    this.handlers = opts.handlers || {};

    this.pointer = new PointerInput({
      renderer: this.renderer,
      camera: this.camera,
      target: this.target,
      handlers: this.handlers,
    });
    this.attached = false;
  }

  attach() {
    if (this.attached) return this;
    this.pointer.attach();
    this.attached = true;
    return this;
  }

  detach() {
    if (!this.attached) return;
    this.pointer.detach();
    this.attached = false;
  }

  setEnabled(enabled) {
    this.pointer.enabled = Boolean(enabled);
  }

  /** Dipanggil tiap frame untuk inersia sentuh & pan keyboard opsional. */
  update(dt = 1 / 60) {
    if (this.keyboard && this.pointer.enabled && !this._isTextInputFocused()) {
      let kx = 0;
      let ky = 0;
      if (this.keyboard.isPressed("ArrowLeft") || this.keyboard.isPressed("a") || this.keyboard.isPressed("A")) kx += 1;
      if (this.keyboard.isPressed("ArrowRight") || this.keyboard.isPressed("d") || this.keyboard.isPressed("D")) kx -= 1;
      if (this.keyboard.isPressed("ArrowUp") || this.keyboard.isPressed("w") || this.keyboard.isPressed("W")) ky += 1;
      if (this.keyboard.isPressed("ArrowDown") || this.keyboard.isPressed("s") || this.keyboard.isPressed("S")) ky -= 1;
      if (kx !== 0 || ky !== 0) {
        const len = Math.hypot(kx, ky);
        const step = this.keyboardPanSpeed * dt;
        this.camera.stopInertia?.();
        this.camera.pan((kx / len) * step, (ky / len) * step);
      }
    }
    this.camera.update(dt);
  }

  zoomBy(factor) {
    this.pointer.zoomBy(factor);
  }

  zoomAt(screenX, screenY, factor) {
    this.camera.zoomAt(screenX, screenY, factor);
  }

  pan(dx, dy) {
    this.camera.pan(dx, dy);
  }

  centerOnWorld(width, height) {
    this.camera.stopInertia?.();
    this.camera.centerOnWorld(width, height);
  }

  _isTextInputFocused() {
    if (typeof document === "undefined") return false;
    const el = document.activeElement;
    if (!el) return false;
    const tag = el.tagName;
    return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
  }
}
