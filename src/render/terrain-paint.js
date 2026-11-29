// src/render/terrain-paint.js
// Tabel warna & pencahayaan permukaan tanah.
//
// Warna dihitung di TITIK SUDUT (bukan per ubin) dengan merata-ratakan warna
// 4 ubin di sekitarnya. Hasilnya: transisi rumput -> pasir -> batu menjadi
// gradasi halus, tidak lagi gepeng per petak.
//
// Ditambah "mottling": variasi terang-gelap skala besar memakai noise halus,
// meniru padang rumput alami yang tidak pernah satu warna rata.

import { smoothNoise, tileNoise, shadeColor } from "./iso.js";
import { getVisual } from "./tileset.js";

/** Cache per-versi dunia supaya tidak dihitung ulang tiap frame. */
const cache = new WeakMap();

function hexToRgb(hex) {
  const h = hex.replace("#", "");
  const v = parseInt(h, 16);
  return { r: (v >> 16) & 255, g: (v >> 8) & 255, b: v & 255 };
}

function rgbToHex(r, g, b) {
  const c = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0");
  return "#" + c(r) + c(g) + c(b);
}

/**
 * Bangun tabel warna titik sudut.
 * @returns {{w:number,h:number,colors:Uint8ClampedArray,version:number}}
 */
export function buildColorField(world) {
  const cached = cache.get(world);
  if (cached && cached.version === world.version) return cached;

  const w = world.width;
  const h = world.height;
  const colors = new Uint8ClampedArray((w + 1) * (h + 1) * 3);

  for (let j = 0; j <= h; j++) {
    for (let i = 0; i <= w; i++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let n = 0;
      // Rata-rata warna ubin di sekitar titik sudut.
      for (let oy = -1; oy <= 0; oy++) {
        for (let ox = -1; ox <= 0; ox++) {
          const tile = world.getTile(i + ox, j + oy);
          if (!tile) continue;
          const rgb = hexToRgb(getVisual(tile).surface);
          r += rgb.r;
          g += rgb.g;
          b += rgb.b;
          n++;
        }
      }
      if (n === 0) {
        r = 138;
        g = 168;
        b = 83;
        n = 1;
      }
      r /= n;
      g /= n;
      b /= n;

      // Mottling: variasi halus skala besar (padang tidak pernah rata).
      const mottle = (smoothNoise(i * 0.07, j * 0.07, 5) - 0.5) * 0.11;
      // Butir halus skala kecil.
      const grain = (tileNoise(i, j, 17) - 0.5) * 0.035;
      const shift = mottle + grain;

      const idx = (j * (w + 1) + i) * 3;
      colors[idx] = r * (1 + shift);
      colors[idx + 1] = g * (1 + shift * 1.15);
      colors[idx + 2] = b * (1 + shift * 0.85);
    }
  }

  // Warna air per titik sudut: kedalaman rata-rata dari 4 sudut sel yang
  // bersebelahan, jadi gradasi danau menyambung antar ubin (bukan kotak).
  const water = new Uint8ClampedArray((w + 1) * (h + 1) * 3);
  const wl = world.waterLevel;
  for (let j = 0; j <= h; j++) {
    for (let i = 0; i <= w; i++) {
      // Kedalaman ideal di titik ini = tinggi dasar - tinggi air.
      const depth = Math.max(0, wl - world.cornerHeight(i, j)) / 11;
      const idx = (j * (w + 1) + i) * 3;
      const rgb = hexToRgb(waterColorHex(Math.min(1, depth)));
      water[idx] = rgb.r;
      water[idx + 1] = rgb.g;
      water[idx + 2] = rgb.b;
    }
  }

  const field = { w, h, colors, water, version: world.version };
  cache.set(world, field);
  return field;
}

/** Warna titik sudut dari tabel sebagai hex (dengan pencahayaan). */
export function cornerColorHex(field, i, j, light = 1) {
  const w = field.w;
  const ci = Math.max(0, Math.min(w, i));
  const cj = Math.max(0, Math.min(field.h, j));
  const idx = (cj * (w + 1) + ci) * 3;
  const r = field.colors[idx];
  const g = field.colors[idx + 1];
  const b = field.colors[idx + 2];
  return rgbToHex(r, g, b).length ? shadeColor(rgbToHex(r, g, b), (light - 1) * 0.45) : "#8aa853";
}

/** Warna air di titik sudut (gradasi mulus antar ubin). */
export function waterCornerHex(field, i, j) {
  const w = field.w;
  const ci = Math.max(0, Math.min(w, i));
  const cj = Math.max(0, Math.min(field.h, j));
  const idx = (cj * (w + 1) + ci) * 3;
  return rgbToHex(field.water[idx], field.water[idx + 1], field.water[idx + 2]);
}

/** Warna air menurut kedalaman (0 dangkal..1 dalam). */
export function waterColorHex(depth) {
  // Warna air dibuat lebih pekat & kebiruan (bukan biru langit) supaya
  // permukaan air terbaca sebagai air, bukan sebagai langit.
  const shallow = { r: 96, g: 164, b: 170 };
  const deep = { r: 26, g: 74, b: 104 };
  const t = Math.min(1, Math.max(0, depth));
  return rgbToHex(
    shallow.r + (deep.r - shallow.r) * t,
    shallow.g + (deep.g - shallow.g) * t,
    shallow.b + (deep.b - shallow.b) * t,
  );
}

/** Kosongkan cache (dipakai tes). */
export function clearColorCache(world) {
  cache.delete(world);
}
