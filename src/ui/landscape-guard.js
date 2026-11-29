// src/ui/landscape-guard.js
// Pengarah & pengunci mode layar menyamping (landscape).
// Menampilkan layar anjuran putar HP saat dibuka vertikal (portrait), serta
// menyediakan tombol untuk masuk layar penuh + mengunci orientasi landscape.

import { icon } from "./icons.js";

/** Coba masuk mode layar penuh dan kunci orientasi ke landscape. */
export async function enterLandscapeFullscreen() {
  const doc = typeof document !== "undefined" ? document : null;
  const scr = typeof screen !== "undefined" ? screen : null;
  const root = doc && doc.documentElement;
  let fullscreenOk = Boolean(doc && doc.fullscreenElement);

  if (root && !fullscreenOk) {
    const req =
      root.requestFullscreen ||
      root.webkitRequestFullscreen ||
      root.msRequestFullscreen;
    if (typeof req === "function") {
      try {
        await req.call(root);
        fullscreenOk = true;
      } catch {
        fullscreenOk = false;
      }
    }
  }

  let orientationLocked = false;
  if (scr && scr.orientation && typeof scr.orientation.lock === "function") {
    try {
      await scr.orientation.lock("landscape");
      orientationLocked = true;
    } catch {
      orientationLocked = false;
    }
  }

  return { fullscreenOk, orientationLocked };
}

/** Keluar dari layar penuh jika sedang aktif. */
export async function exitFullscreen() {
  const doc = typeof document !== "undefined" ? document : null;
  if (!doc) return false;
  const exit = doc.exitFullscreen || doc.webkitExitFullscreen;
  if (doc.fullscreenElement && typeof exit === "function") {
    try {
      await exit.call(doc);
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

export class LandscapeGuard {
  constructor(root = document.body, opts = {}) {
    this.root = root;
    this.onToast = opts.onToast || (() => {});
    this.el = null;
    this.bypassed = false;
    this._onResize = () => this.sync();
  }

  mount() {
    if (this.el) return this.el;
    const el = document.createElement("div");
    el.className = "rotate-overlay is-hidden";
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-modal", "true");
    el.setAttribute("aria-label", "Anjuran layar menyamping");
    el.innerHTML = `
      <div class="rotate-card">
        <div class="rotate-icon" aria-hidden="true">${icon("rotatePhone")}</div>
        <h2 class="rotate-title">Putar Layar Menyamping</h2>
        <p class="rotate-desc">
          EcoBox dirancang untuk tampilan landscape agar peta isometrik, peta kecil, dan bilah alat nyaman dimainkan.
        </p>
        <div class="rotate-actions">
          <button type="button" class="btn btn-primary" data-ref="lock">
            Aktifkan Layar Penuh &amp; Landscape
          </button>
          <button type="button" class="rotate-skip" data-ref="skip">
            Tetap lanjutkan dalam posisi berdiri
          </button>
        </div>
      </div>
    `;
    this.root.appendChild(el);
    this.el = el;

    const lockBtn = el.querySelector('[data-ref="lock"]');
    if (lockBtn) {
      lockBtn.addEventListener("click", async () => {
        const res = await enterLandscapeFullscreen();
        this.sync();
        if (!res.orientationLocked) {
          this.onToast("Silakan putar HP secara manual atau aktifkan rotasi otomatis", 2400);
        } else {
          this.onToast("Mode layar penuh landscape aktif", 1600);
        }
      });
    }

    const skipBtn = el.querySelector('[data-ref="skip"]');
    if (skipBtn) {
      skipBtn.addEventListener("click", () => {
        this.bypassed = true;
        this.sync();
      });
    }

    if (typeof window !== "undefined") {
      window.addEventListener("resize", this._onResize);
      window.addEventListener("orientationchange", this._onResize);
    }
    this.sync();
    return el;
  }

  isPortrait() {
    if (typeof window === "undefined") return false;
    return window.innerHeight > window.innerWidth;
  }

  sync() {
    if (!this.el) return;
    const portrait = this.isPortrait();
    if (!portrait) {
      // Saat sudah diputar ke landscape, reset bypass agar konsisten bila kembali berdiri.
      this.bypassed = false;
    }
    const show = portrait && !this.bypassed;
    this.el.classList.toggle("is-hidden", !show);
  }
}
