// src/ui/panels/help.js
// Panel bantuan: cara menggerakkan kamera & membaca peta.
// Konten dibuat dengan DOM (bukan innerHTML dari data pengguna).

import { icon } from "../icons.js";

const ROWS = [
  { icon: "hand", title: "Seret / geser", text: "Seret peta dengan mouse atau satu jari untuk berpindah area." },
  { icon: "zoomIn", title: "Cubit / roda mouse", text: "Cubit dua jari atau putar roda mouse untuk memperbesar dan memperkecil." },
  { icon: "info", title: "Ketuk ubin", text: "Ketuk atau klik satu ubin untuk melihat jenis tanah dan posisinya." },
  { icon: "grid", title: "Kisi", text: "Tombol Kisi menampilkan garis isometrik supaya bentuk petak jelas." },
  { icon: "dice", title: "Dunia Baru", text: "Buat bentang alam baru dengan danau, sungai, dan hutan yang berbeda." },
];

export class HelpPanel {
  constructor(root = document.body) {
    this.root = root;
    this.el = null;
    this.visible = false;
  }

  mount() {
    if (this.el) return this.el;
    const box = document.createElement("div");
    box.className = "panel-backdrop is-hidden";
    box.innerHTML = `
      <section class="panel panel-help" role="dialog" aria-modal="true" aria-labelledby="help-title">
        <header class="panel-head">
          <h2 id="help-title">Cara Bermain</h2>
          <button class="panel-close" data-action="close" aria-label="Tutup">${icon("close")}</button>
        </header>
        <p class="panel-lead">
          Ini adalah <strong>versi kosong</strong> dari EcoBox: bentang alam isometrik
          tanpa bangunan. Jelajahi tanah, lihat jenis ubinnya, dan buat dunia baru
          sebanyak yang kamu mau.
        </p>
        <ul class="help-list"></ul>
        <footer class="panel-foot">
          <button class="btn btn-primary" data-action="close">Mengerti</button>
        </footer>
      </section>
    `;
    const list = box.querySelector(".help-list");
    for (const row of ROWS) {
      const li = document.createElement("li");
      // Teks dari konstanta internal (bukan input pengguna), jadi aman ditulis.
      li.innerHTML =
        '<span class="help-icon">' + icon(row.icon) + "</span>" +
        '<span class="help-text"><strong>' + row.title + "</strong><br />" + row.text + "</span>";
      list.appendChild(li);
    }
    box.addEventListener("click", (e) => {
      if (e.target === box || e.target.closest('[data-action="close"]')) this.hide();
    });
    this.root.appendChild(box);
    this.el = box;
    return box;
  }

  toggle() {
    this.visible ? this.hide() : this.show();
  }

  show() {
    this.mount().classList.remove("is-hidden");
    this.visible = true;
  }

  hide() {
    if (this.el) this.el.classList.add("is-hidden");
    this.visible = false;
  }
}
