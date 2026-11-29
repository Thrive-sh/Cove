// src/ui/hud.js
// Bar atas gaya SimCity: jam + tanggal (kiri), uang & populasi (kanan).
//
// Nilai uang/populasi di versi "kosong" ini hanya pratinjau statistik kota
// yang belum dibangun (0 penduduk, saldo awal). Semuanya dari state, bukan
// angka yang ditulis langsung ke DOM tiap frame.

import { icon } from "./icons.js";
import { formatInt } from "../core/utils.js";

export class HUD {
  constructor(root = document.body) {
    this.root = root;
    this.el = null;
    this.refs = {};
    this.last = {};
    this.visible = true;
  }

  mount() {
    if (this.el) return this.el;
    const el = document.createElement("header");
    el.className = "hud-top";
    el.innerHTML = `
      <div class="hud-left">
        <div class="hud-clock" id="hud-clock" title="Jam simulasi">
          <span class="hud-clock-icon">${icon("clock")}</span>
          <span class="hud-clock-time" data-ref="time">06:30</span>
          <span class="hud-clock-phase" data-ref="phase">Pagi</span>
        </div>
        <div class="hud-day" data-ref="day">Hari 1</div>
      </div>
      <div class="hud-center">
        <div class="hud-city">
          <span class="hud-city-dot"></span>
          <span data-ref="cityName">Lembah Hijau</span>
        </div>
      </div>
      <div class="hud-right">
        <div class="hud-stack">
        <div class="hud-pill hud-money">
          <span class="hud-pill-icon">${icon("coin")}</span>
          <span class="hud-pill-body">
            <span class="hud-pill-label">Dana</span>
            <span class="hud-pill-value" data-ref="money">Rp 0</span>
          </span>
        </div>
        <div class="hud-pill hud-pop">
          <span class="hud-pill-icon">${icon("people")}</span>
          <span class="hud-pill-body">
            <span class="hud-pill-label">Penduduk</span>
            <span class="hud-pill-value" data-ref="population">0</span>
          </span>
        </div>
        </div>
        <div class="hud-badge" title="Versi kosong: belum ada pembangunan">
          <span class="hud-badge-dot"></span>Belum dibangun
        </div>
      </div>
    `;
    this.root.appendChild(el);
    this.el = el;
    this.refs = {};
    el.querySelectorAll("[data-ref]").forEach((node) => {
      this.refs[node.dataset.ref] = node;
    });
    return el;
  }

  /** Dipanggil dari render loop; hanya menulis DOM kalau nilai berubah. */
  update(state) {
    if (!this.el) this.mount();
    const { time, phase, day, money, population } = state;

    if (time !== this.last.time && this.refs.time) {
      this.refs.time.textContent = time;
      this.last.time = time;
    }
    if (phase !== this.last.phase && this.refs.phase) {
      this.refs.phase.textContent = phase;
      this.refs.phase.dataset.night = phase === "Malam" ? "1" : "0";
      this.last.phase = phase;
    }
    if (day !== this.last.day && this.refs.day) {
      this.refs.day.textContent = "Hari " + day;
      this.last.day = day;
    }
    if (money !== this.last.money && this.refs.money) {
      this.refs.money.textContent = "Rp " + formatInt(money);
      this.last.money = money;
    }
    if (population !== this.last.population && this.refs.population) {
      this.refs.population.textContent = formatInt(population);
      this.refs.population.dataset.empty = population === 0 ? "1" : "0";
      this.last.population = population;
    }
  }

  setCityName(name) {
    if (this.refs.cityName) this.refs.cityName.textContent = name;
  }

  setVisible(visible) {
    this.visible = visible;
    if (this.el) this.el.classList.toggle("is-hidden", !visible);
  }
}
