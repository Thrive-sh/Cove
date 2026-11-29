// src/ui/toolbar.js
// Bar bawah: tombol alat utama (geser, info, kisi, dan kontrol waktu).
// Versi kosong: belum ada alat pembangunan; semua tombol hanya mengatur
// tampilan kamera dan waktu.

import { icon } from "./icons.js";

/**
 * Daftar tombol. `action` dicocokkan oleh pemanggil (UiController).
 * `group` menentukan pemisah visual.
 */
export const TOOLBAR_ITEMS = [
  { id: "pan", label: "Geser", icon: "hand", group: "nav", tooltip: "Geser peta (atau seret dengan kursor)" },
  { id: "info", label: "Info", icon: "info", group: "nav", tooltip: "Lihat keterangan ubin" },
  { id: "grid", label: "Kisi", icon: "grid", group: "view", tooltip: "Tampilkan/sembunyikan kisi isometrik" },
  { id: "zoom-out", label: "Perkecil", icon: "zoomOut", group: "view", tooltip: "Perkecil tampilan" },
  { id: "zoom-in", label: "Perbesar", icon: "zoomIn", group: "view", tooltip: "Perbesar tampilan" },
  { id: "home", label: "Tengah", icon: "home", group: "cam", tooltip: "Kembali ke tengah peta" },
  { id: "new-world", label: "Dunia Baru", icon: "dice", group: "world", tooltip: "Buat bentang alam baru" },
  { id: "minimap", label: "Peta", icon: "map", group: "view", tooltip: "Tampilkan/sembunyikan peta kecil" },
  { id: "fullscreen", label: "Layar Penuh", icon: "maximize", group: "view", tooltip: "Masuk layar penuh & kunci landscape" },
  { id: "help", label: "Bantuan", icon: "help", group: "misc", tooltip: "Cara bermain" },
];

export class Toolbar {
  constructor(onAction = () => {}) {
    this.onAction = onAction;
    this.el = null;
    this.buttons = new Map();
    this.activeTool = "pan";
  }

  mount(root = document.body) {
    if (this.el) return this.el;
    const bar = document.createElement("nav");
    bar.className = "toolbar";
    bar.setAttribute("aria-label", "Bilah alat");

    // Kontrol waktu di sisi kiri bar (jam sengaja ada di HUD atas).
    const time = document.createElement("div");
    time.className = "toolbar-time";
    time.innerHTML = `
      <button class="tb-round" data-action="pause" title="Jeda / lanjut">${icon("pause")}</button>
      <button class="tb-speed" data-action="speed" title="Kecepatan simulasi">
        <span data-ref="speedLabel">1x</span>
      </button>
      <button class="tb-round" data-action="sun" title="Waktu siang/malam">${icon("sun")}</button>
    `;
    bar.appendChild(time);

    const divider = document.createElement("div");
    divider.className = "toolbar-divider";
    bar.appendChild(divider);

    const list = document.createElement("div");
    list.className = "toolbar-list";
    bar.appendChild(list);

    let lastGroup = null;
    for (const item of TOOLBAR_ITEMS) {
      if (lastGroup && lastGroup !== item.group) {
        const sep = document.createElement("span");
        sep.className = "toolbar-sep";
        list.appendChild(sep);
      }
      lastGroup = item.group;
      const btn = document.createElement("button");
      btn.className = "tb-item";
      btn.dataset.action = item.id;
      btn.title = item.tooltip;
      btn.setAttribute("aria-label", item.label);
      btn.innerHTML = `<span class="tb-icon">${icon(item.icon)}</span><span class="tb-label">${item.label}</span>`;
      if (item.id === "grid" || item.id === "minimap") btn.dataset.toggle = "0";
      list.appendChild(btn);
      this.buttons.set(item.id, btn);
    }

    bar.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-action]");
      if (!btn) return;
      this.onAction(btn.dataset.action, btn);
    });

    root.appendChild(bar);
    this.el = bar;
    this.speedLabel = bar.querySelector('[data-ref="speedLabel"]');
    return bar;
  }

  setActiveTool(id) {
    this.activeTool = id;
    for (const [key, btn] of this.buttons) {
      btn.classList.toggle("is-active", key === id);
    }
  }

  setToggle(id, on) {
    const btn = this.buttons.get(id);
    if (btn) btn.dataset.toggle = on ? "1" : "0";
  }

  setSpeed(speed, paused) {
    if (this.speedLabel) this.speedLabel.textContent = speed + "x";
    if (this.el) this.el.classList.toggle("is-paused", Boolean(paused));
    const pauseBtn = this.el && this.el.querySelector('[data-action="pause"]');
    if (pauseBtn) pauseBtn.innerHTML = icon(paused ? "play" : "pause");
  }
}
