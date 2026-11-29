// src/core/utils.js
// Helper umum: clamp, jarak, konversi, format angka.

export function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

export function distance(x1, y1, x2, y2) {
  return Math.hypot(x2 - x1, y2 - y1);
}

export function randomRange(min, max) {
  return Math.random() * (max - min) + min;
}

export function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

/** Interpolasi linear. */
export function lerp(a, b, t) {
  return a + (b - a) * t;
}

/**
 * Proyeksi cepat tile -> piksel kotak (BUKAN isometrik).
 * Untuk isometrik pakai src/render/iso.js: tileToScreen().
 */
export function tileToPixel(tx, ty, tileSize) {
  return { x: tx * tileSize, y: ty * tileSize };
}

export function pixelToTile(px, py, tileSize) {
  return { tx: Math.floor(px / tileSize), ty: Math.floor(py / tileSize) };
}

export function formatNumber(n) {
  return n >= 1000 ? (n / 1000).toFixed(1) + "k" : n;
}

/** 6.5 -> "06:30" */
export function formatClock(hours) {
  const h = Math.floor(((hours % 24) + 24) % 24);
  const m = Math.floor((hours - Math.floor(hours)) * 60);
  return String(h).padStart(2, "0") + ":" + String(m).padStart(2, "0");
}

/** Angka -> "1.234" gaya Indonesia. */
export function formatInt(n) {
  return Math.round(n)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}
