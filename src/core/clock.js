// src/core/clock.js
// Jam simulasi: jam dalam hari, hitungan hari, dan kecepatan waktu.
//
// Waktu HANYA maju lewat tick (bukan per frame), sesuai aturan repo agar
// hemat baterai di HP RAM 4GB. Renderer cuma membaca nilainya.

export class GameClock {
  /**
   * @param {object} opts
   * @param {number} opts.startHour  jam awal (6.5 = 06:30)
   * @param {number} opts.minutesPerTick menit simulasi per tick
   */
  constructor(opts = {}) {
    this.startHour = opts.startHour ?? 6.5;
    this.minutesPerTick = opts.minutesPerTick ?? 1;
    this.reset();
  }

  reset() {
    this.hours = this.startHour;
    this.day = 1;
    this.speed = 1; // 1x, 2x, 4x
    this.paused = false;
  }

  setSpeed(multiplier) {
    this.speed = Math.max(1, Math.min(4, multiplier));
  }

  togglePause() {
    this.paused = !this.paused;
    return this.paused;
  }

  tick() {
    if (this.paused) return;
    this.hours += (this.minutesPerTick * this.speed) / 60;
    if (this.hours >= 24) {
      this.hours -= 24;
      this.day++;
    }
  }

  get isNight() {
    return this.hours < 6 || this.hours >= 19.5;
  }

  /** 6.5 -> "06:30" */
  formatTime() {
    const h = Math.floor(this.hours);
    const m = Math.floor((this.hours - h) * 60);
    return String(h).padStart(2, "0") + ":" + String(m).padStart(2, "0");
  }

  /** Label fase hari dalam bahasa Indonesia. */
  phaseLabel() {
    if (this.hours < 5) return "Malam";
    if (this.hours < 10) return "Pagi";
    if (this.hours < 15) return "Siang";
    if (this.hours < 18.5) return "Sore";
    return "Malam";
  }

  /** Overlay malam untuk renderer, makin gelap makin malam. */
  nightOverlay() {
    const h = this.hours;
    let strength = 0;
    if (h < 5) strength = 0.34;
    else if (h < 7) strength = 0.34 * (1 - (h - 5) / 2);
    else if (h >= 18 && h < 20.5) strength = 0.34 * ((h - 18) / 2.5);
    else if (h >= 20.5) strength = 0.34;
    if (strength <= 0.01) return null;
    return `rgba(18, 30, 66, ${strength.toFixed(3)})`;
  }
}
