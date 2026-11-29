// src/ui/panels/info.js
// Panel info ubin: jenis tanah, ketinggian, dan posisi grid.
// Muncul saat pemain mengetuk ubin; menutup sendiri jika ubin yang sama
// diketuk lagi.

import { getVisual } from "../../render/tileset.js";
import { icon } from "../icons.js";
import { isFeatureEnabled } from "../../core/config.js";

const ELEVATION_LABEL = ["Datar", "Landai", "Berbukit", "Tinggi"];

export class InfoPanel {
  constructor(root = document.body) {
    this.root = root;
    this.el = null;
    this.tile = null;
    this.visible = false;
  }

  mount() {
    if (this.el) return this.el;
    const el = document.createElement("aside");
    el.className = "info-card is-hidden";
    el.innerHTML = `
      <div class="info-swatch" data-ref="swatch"></div>
      <div class="info-body">
        <div class="info-title" data-ref="title">Rumput</div>
        <div class="info-meta" data-ref="meta">Petak (0, 0)</div>
        <div class="info-elev" data-ref="elev">Ketinggian: Datar</div>
      </div>
      <button class="info-close" data-action="close" aria-label="Tutup">${icon("close")}</button>
    `;
    el.querySelector('[data-action="close"]').addEventListener("click", () => this.hide());
    this.root.appendChild(el);
    this.el = el;
    this.refs = {
      swatch: el.querySelector('[data-ref="swatch"]'),
      title: el.querySelector('[data-ref="title"]'),
      meta: el.querySelector('[data-ref="meta"]'),
      elev: el.querySelector('[data-ref="elev"]'),
    };
    return el;
  }

  /**
   * @param {object} info { tx, ty, tile, elevation }
   */
  show(info) {
    this.mount();
    if (this.tile && this.tile.tx === info.tx && this.tile.ty === info.ty && this.visible) {
      this.hide();
      return;
    }
    this.tile = info;
    const visual = getVisual(info.tile);
    this.refs.swatch.style.background = visual.surface;
    this.refs.title.textContent = visual.label;
    this.refs.meta.textContent = "Petak (" + info.tx + ", " + info.ty + ")";
    const elevLabel = ELEVATION_LABEL[Math.min(info.elevation, ELEVATION_LABEL.length - 1)];
    this.refs.elev.textContent = "Ketinggian: " + elevLabel;
    this.el.classList.remove("is-hidden");
    this.visible = true;
  }

  hide() {
    if (this.el) this.el.classList.add("is-hidden");
    this.visible = false;
  }

  /** Info pembangunan hanya relevan kalau fitur struktur aktif (Fase 2). */
  static buildHint() {
    return isFeatureEnabled("structures") ? "Bangun di sini" : null;
  }
}
