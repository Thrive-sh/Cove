// src/render/terrain-cache.js
// Render tiap ubin tanah ke canvas kecil, lalu dipakai ulang lewat cache.
//
// Kenapa cache:
//   - Satu ubin bisa dipecah jadi puluhan segitiga kecil agar permukaan
//     terlihat melengkung & mulus. Kalau digambar tiap frame, itu terlalu
//     mahal; dengan cache, biaya itu dibayar SEKALI per ubin.
//   - Saat menggambar frame, cukup drawImage() per ubin (sangat murah),
//     cocok untuk HP RAM 4GB.
//
// Warna titik dihitung dari heightmap + rata-rata tipe tanah di sekitarnya,
// sehingga rumput -> pasir -> air menyatu tanpa batas kotak.

import { tileToScreen } from "./iso.js";
import { buildColorField, cornerColorHex, waterCornerHex } from "./terrain-paint.js";

const MAX_TILES = 2400; // batas RAM cache
const RES = 2; // supersampling untuk layar retina
const SUBDIV = 6; // 6x6 sub-segitiga per ubin: gradasi halus di lereng curam
const OVERLAP = 1.06; // sedikit lebih besar agar tidak ada celah antar ubin

export class TerrainCache {
  constructor(world, tileW = 64, tileH = 32) {
    this.world = world;
    this.tileW = tileW;
    this.tileH = tileH;
    this.cache = new Map();
    this.frameId = 0;
    this.version = -1;
    this.field = null;
    this.padTop = this.computePad();
  }

  computePad() {
    const maxH = this.world && typeof this.world.maxHeight === "function" ? this.world.maxHeight() : 120;
    return Math.ceil(maxH - (this.world ? this.world.waterLevel : 0)) + 8;
  }

  setWorld(world) {
    this.world = world;
    this.cache.clear();
    this.version = -1;
    this.field = null;
    this.padTop = this.computePad();
  }

  begin() {
    if (this.version !== this.world.version) {
      this.cache.clear();
      this.field = buildColorField(this.world);
      this.version = this.world.version;
      this.padTop = this.computePad();
    }
    this.frameId++;
  }

  end() {
    if (this.cache.size <= MAX_TILES) return;
    const items = [...this.cache.entries()];
    items.sort((a, b) => a[1].used - b[1].used);
    const drop = this.cache.size - MAX_TILES;
    for (let i = 0; i < drop; i++) this.cache.delete(items[i][0]);
  }

  get(x, y) {
    const key = x + "," + y;
    let entry = this.cache.get(key);
    if (!entry) {
      entry = this.build(x, y);
      this.cache.set(key, entry);
    }
    entry.used = this.frameId;
    return entry;
  }

  // -------------------------------------------------------------------------

  build(x, y) {
    const world = this.world;
    const field = this.field || (this.field = buildColorField(world));
    const t = this.tileW;
    const th = this.tileH;
    const padTop = this.padTop;
    const w = t;
    const h = padTop + th + padTop; // ruang atas (bukit) + bawah (tebing)

    const canvas = document.createElement("canvas");
    canvas.width = Math.round(w * RES);
    canvas.height = Math.round(h * RES);
    const g = canvas.getContext("2d");
    g.scale(RES, RES);

    const cx = t / 2;
    const cy = padTop;
    const hw = t / 2;
    const hh = th / 2;

    const h00 = world.cornerHeight(x, y) - world.waterLevel;
    const h10 = world.cornerHeight(x + 1, y) - world.waterLevel;
    const h01 = world.cornerHeight(x, y + 1) - world.waterLevel;
    const h11 = world.cornerHeight(x + 1, y + 1) - world.waterLevel;
    const avg = (h00 + h10 + h01 + h11) * 0.25;

    // Titik tengah (untuk skala overlap) di sekitar pusat belah ketupat.
    const midU = cx;
    const midV = cy + hh;

    // --- Tebing: dinding vertikal di sisi yang lebih tinggi dari tetangganya.
    // Tanpa ini, tanah tinggi & air rendah akan menyisakan celah kosong
    // (terlihat seperti "pagar putih" dari latar langit).
    const nbEast = world.cornerHeight(x + 1, y) - world.waterLevel;
    const nbSouth = world.cornerHeight(x, y + 1) - world.waterLevel;
    const nbEastSouth = world.cornerHeight(x + 1, y + 1) - world.waterLevel;
    drawCliff(g, {
      from: { x: cx, y: cy + th - h11 },
      edge: { x: cx + hw, y: cy + hh - h10 },
      dropFrom: h10,
      dropTo: -Math.min(nbEast, nbEastSouth),
      cliffColor: "#6f5d3e",
      topRef: { x: cx, y: cy + th - h11 },
    });
    drawCliff(g, {
      from: { x: cx - hw, y: cy + hh - h01 },
      edge: { x: cx, y: cy + th - h11 },
      dropFrom: h01,
      dropTo: -Math.min(nbSouth, nbEastSouth),
      cliffColor: "#5d4d33",
      topRef: { x: cx - hw, y: cy + hh - h01 },
    });

    if (avg < 0.01) {
      // Permukaan air: datar. Warna diambil per titik sudut dari field air
      // sehingga danau bergradasi mulus antar ubin (tanpa kotak).
      const wc00 = hexRgb(waterCornerHex(field, x, y));
      const wc10 = hexRgb(waterCornerHex(field, x + 1, y));
      const wc01 = hexRgb(waterCornerHex(field, x, y + 1));
      const wc11 = hexRgb(waterCornerHex(field, x + 1, y + 1));
      const n = SUBDIV;
      for (let j = 0; j < n; j++) {
        for (let i = 0; i < n; i++) {
          const u0 = i / n;
          const u1 = (i + 1) / n;
          const v0 = j / n;
          const v1 = (j + 1) / n;
          const P = (u, v) => {
            const px = cx + (u - v) * hw;
            const py = cy + (u + v) * hh;
            return expand(px, py, midU, midV);
          };
          const mix = (u, v) => {
            const r = wc00[0] * (1 - u) * (1 - v) + wc10[0] * u * (1 - v) + wc01[0] * (1 - u) * v + wc11[0] * u * v;
            const g = wc00[1] * (1 - u) * (1 - v) + wc10[1] * u * (1 - v) + wc01[1] * (1 - u) * v + wc11[1] * u * v;
            const b = wc00[2] * (1 - u) * (1 - v) + wc10[2] * u * (1 - v) + wc01[2] * (1 - u) * v + wc11[2] * u * v;
            return [r, g, b];
          };
          const c0 = mix(u0, v0), c1 = mix(u1, v0), c2 = mix(u1, v1), c3 = mix(u0, v1);
          fillFlat(g, P(u0, v0), P(u1, v0), P(u0, v1), c0, c1, c3);
          fillFlat(g, P(u1, v0), P(u1, v1), P(u0, v1), c1, c2, c3);
        }
      }
      return { canvas, ox: cx, oy: cy, w, h, used: this.frameId };
    }

    // Warna 4 sudut (sudah memperhitungkan pencahayaan lereng).
    const c00 = cornerColorHex(field, x, y, 1);
    const c10 = cornerColorHex(field, x + 1, y, 1);
    const c01 = cornerColorHex(field, x, y + 1, 1);
    const c11 = cornerColorHex(field, x + 1, y + 1, 1);
    const rgb00 = hexRgb(c00);
    const rgb10 = hexRgb(c10);
    const rgb01 = hexRgb(c01);
    const rgb11 = hexRgb(c11);

    // Tessellation: SUBDIV x SUBDIV sel, tiap sel 2 segitiga berwarna rata
    // (warna dirata-rata dari 3 titik sudutnya) -> gradasi halus.
    const n = SUBDIV;
    const pos = [];
    const col = [];
    for (let j = 0; j <= n; j++) {
      for (let i = 0; i <= n; i++) {
        const u = i / n;
        const v = j / n;
        // Tinggi bilinear.
        const hgt =
          h00 * (1 - u) * (1 - v) + h10 * u * (1 - v) + h01 * (1 - u) * v + h11 * u * v;
        let px = cx + (u - v) * hw;
        let py = cy + (u + v) * hh - hgt;
        const e = expand(px, py, midU, midV);
        px = e[0];
        py = e[1];
        pos.push([px, py]);

        // Warna bilinear antar 4 sudut.
        const r =
          rgb00[0] * (1 - u) * (1 - v) + rgb10[0] * u * (1 - v) + rgb01[0] * (1 - u) * v + rgb11[0] * u * v;
        const gg =
          rgb00[1] * (1 - u) * (1 - v) + rgb10[1] * u * (1 - v) + rgb01[1] * (1 - u) * v + rgb11[1] * u * v;
        const b =
          rgb00[2] * (1 - u) * (1 - v) + rgb10[2] * u * (1 - v) + rgb01[2] * (1 - u) * v + rgb11[2] * u * v;
        // Pencahayaan dari kemiringan lokal (turunan bilinear).
        const dhdu = (h10 - h00) * (1 - v) + (h11 - h01) * v;
        const dhdv = (h01 - h00) * (1 - u) + (h11 - h10) * u;
        const light = slopeLight(dhdu, dhdv);
        col.push([r * light, gg * light, b * light]);
      }
    }

    const idx = (i, j) => j * (n + 1) + i;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const a = idx(i, j);
        const b = idx(i + 1, j);
        const c = idx(i, j + 1);
        const d = idx(i + 1, j + 1);
        fillFlat(g, pos[a], pos[b], pos[c], col[a], col[b], col[c]);
        fillFlat(g, pos[b], pos[d], pos[c], col[b], col[d], col[c]);
      }
    }

    paintSpeckles(g, x, y, t, th, cx, cy, h00, h10, h01, h11);

    return { canvas, ox: cx, oy: cy, w, h, used: this.frameId };
  }
}

/**
 * Gambar satu dinding tebing di tepi ubin.
 * `edge` adalah titik sudut, `dropFrom` tinggi permukaan di situ, dan
 * `dropTo` tinggi tetangga (bisa negatif untuk dasar air).
 */
function drawCliff(g, opts) {
  const drop = opts.dropFrom - opts.dropTo;
  if (drop <= 0.45) return;
  const { from, edge } = opts;
  g.beginPath();
  g.moveTo(from.x, from.y);
  g.lineTo(edge.x, edge.y);
  g.lineTo(edge.x, edge.y + drop);
  g.lineTo(from.x, from.y + drop);
  g.closePath();
  g.fillStyle = opts.cliffColor;
  g.fill();
}

function expand(px, py, cx, cy) {
  return [cx + (px - cx) * OVERLAP, cy + (py - cy) * OVERLAP];
}

/** Cahaya dari kemiringan lokal (dh/du, dh/dv). */
function slopeLight(dhdu, dhdv) {
  // Normal permukaan: (-dh/du, -dh/dv, 1) -> dot dengan matahari kiri-atas.
  const nx = -dhdu;
  const ny = -dhdv;
  const nz = 1;
  const len = Math.hypot(nx, ny, nz) || 1;
  const dot = (nx * -0.55 + ny * -0.55 + nz * 0.63) / (len * Math.hypot(0.55, 0.55, 0.63));
  return 0.80 + Math.max(0, dot) * 0.30;
}

function fillFlat(g, a, b, c, ca, cb, cc) {
  const r = (ca[0] + cb[0] + cc[0]) / 3;
  const gg = (ca[1] + cb[1] + cc[1]) / 3;
  const bb = (ca[2] + cb[2] + cc[2]) / 3;
  g.beginPath();
  g.moveTo(a[0], a[1]);
  g.lineTo(b[0], b[1]);
  g.lineTo(c[0], c[1]);
  g.closePath();
  g.fillStyle = `rgb(${Math.round(r)},${Math.round(gg)},${Math.round(bb)})`;
  g.fill();
}

function hexRgb(hex) {
  const v = parseInt(hex.replace("#", ""), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

/** Bintik rumput halus (seeded, hanya di dalam belah ketupat). */
function paintSpeckles(g, x, y, t, th, cx, cy, h00, h10, h01, h11) {
  const seed = hash2(x, y);
  g.fillStyle = "rgba(46, 74, 28, 0.085)";
  for (let k = 0; k < 7; k++) {
    const u = frac(seed + k * 37.13);
    const v = frac(seed * 1.7 + k * 11.71);
    const r3 = frac(seed * 2.3 + k * 5.31);
    if (u + v > 1) continue;
    const hx = h00 * (1 - u) * (1 - v) + h10 * u * (1 - v) + h01 * (1 - u) * v + h11 * u * v;
    const px = cx + (u - v) * (t / 2);
    const py = cy + (u + v) * (th / 2) - hx;
    g.beginPath();
    g.ellipse(px, py, 1.3 + r3 * 1.5, (1.3 + r3 * 1.5) * 0.55, 0, 0, Math.PI * 2);
    g.fill();
  }
}

function hash2(x, y) {
  let h = (x * 374761393 + y * 668265263) >>> 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  return (h >>> 0) / 4294967296;
}

function frac(v) {
  return v - Math.floor(v);
}

// (dipakai untuk uji/kompatibilitas)
export { tileToScreen };
