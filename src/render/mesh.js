// src/render/mesh.js
// Pembentuk permukaan 3D dari heightmap.
//
// Konsep:
//   - Setiap TITIK SUDUT grid (i, j) punya tinggi sendiri (grid.heights).
//   - Sebuah ubin digambar sebagai dua segitiga dari 4 tinggi sudutnya,
//     jadi permukaan bisa miring ke segala arah -> terlihat 3D, bukan tangga.
//   - Warna tiap titik diblender halus antar-tipe tanah (rumput -> pasir),
//     lalu digelapkan/diterangkan menurut normal permukaan (pencahayaan
//     matahari dari kiri-atas).
//
// Semua fungsi murni (tanpa DOM) supaya bisa diuji di Node.

import { mixColor, shadeColor, tileNoise } from "./iso.js";

/** Ambang laut: di bawah ini permukaan dianggap dasar air. */
export const SEA_EPSILON = 0.01;

// ---------------------------------------------------------------------------
// Tinggi & normal
// ---------------------------------------------------------------------------

/** Tinggi titik sudut, relatif terhadap permukaan air. */
export function cornerHeightAt(world, i, j) {
  return world.cornerHeight(i, j) - world.waterLevel;
}

/**
 * Normal (vektor 3D) sebuah segitiga dari tiga titik ruang layar-isometrik.
 * Koordinat 3D "dunia": u = arah +x (layar kanan-bawah), v = arah +y (layar
 * kiri-bawah), h = tinggi.
 */
export function faceNormal(ax, ay, ah, bx, by, bh, cx, cy, ch) {
  const ux = bx - ax;
  const uy = by - ay;
  const uh = bh - ah;
  const vx = cx - ax;
  const vy = cy - ay;
  const vh = ch - ah;
  // n = u x v
  const nx = uy * vh - uh * vy;
  const ny = uh * vx - ux * vh;
  const nz = ux * vy - uy * vx;
  const len = Math.hypot(nx, ny, nz) || 1;
  return { x: nx / len, y: ny / len, z: nz / len };
}

/**
 * Faktor cahaya dari normal & arah matahari.
 * Matahari dari kiri-atas: sumber cahaya (-0.55, -0.55, 0.63) ternormalisasi.
 */
const SUN = (() => {
  const l = Math.hypot(0.55, 0.55, 0.63);
  return { x: -0.55 / l, y: -0.55 / l, z: 0.63 / l };
})();

export function lightFactor(normal) {
  // nz positif ke atas. dot dengan matahari, dipetakan ke 0.55..1.22.
  const dot = normal.x * SUN.x + normal.y * SUN.y + normal.z * SUN.z;
  return 0.62 + Math.max(0, dot) * 0.72;
}

// ---------------------------------------------------------------------------
// Warna titik (blend antar tipe)
// ---------------------------------------------------------------------------

/** Warna dasar untuk setiap tipe, dipakai untuk pewarnaan titik. */
const BASE_COLORS = {
  deepWater: "#2f6276",
  water: "#3f8398",
  sand: "#cdb87f",
  grass: "#8aa853",
  forest: "#719544",
  mountain: "#9d9c8d",
  fire: "#b8552f",
};

export function baseColor(tile) {
  return BASE_COLORS[tile] || BASE_COLORS.grass;
}

/**
 * Warna sebuah titik sudut: campuran warna 4 ubin di sekitarnya, sehingga
 * batas rumput/pasir/air tidak lagi berbentuk garis patah per ubin.
 */
export function cornerColor(world, i, j) {
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  const tiles = [
    world.getTile(i - 1, j - 1),
    world.getTile(i, j - 1),
    world.getTile(i - 1, j),
    world.getTile(i, j),
  ];
  for (const t of tiles) {
    if (!t) continue;
    const c = baseColor(t);
    const rgb = hexToRgb(c);
    r += rgb.r;
    g += rgb.g;
    b += rgb.b;
    n++;
  }
  if (n === 0) return BASE_COLORS.grass;
  void r;
  void g;
  void b;
  return mixRgb(r / n, g / n, b / n);
}

function hexToRgb(hex) {
  const h = hex.replace("#", "");
  const v = parseInt(h, 16);
  return { r: (v >> 16) & 255, g: (v >> 8) & 255, b: v & 255 };
}

function mixRgb(r, g, b) {
  const to = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0");
  return "#" + to(r) + to(g) + to(b);
}

// ---------------------------------------------------------------------------
// Tekstur
// ---------------------------------------------------------------------------

/**
 * Warna akhir permukaan sebuah segitiga:
 *   warna titik rata-rata -> variasi halus -> pencahayaan.
 * `tile` menentukan "bahan" (air sedikit lebih berkilau).
 */
export function surfaceColor(world, i, j, tile, light, seedSalt = 0) {
  const c = cornerColor(world, i, j);
  // Variasi kecil per titik agar tanah tidak terlihat seperti plastik.
  const n = (tileNoise(i, j, 91 + seedSalt) - 0.5) * 0.06;
  return shadeColor(c, n * 0.4 + (light - 1) * 0.55);
}

/** Warna permukaan air: biru lebih dalam saat dasar makin rendah. */
export function waterColor(depth, light) {
  // depth: 0 (tepi) .. 1 (dalam)
  const shallow = "#5fa3b4";
  const deep = "#23536b";
  const c = mixColor(shallow, deep, Math.min(1, Math.max(0, depth)));
  return shadeColor(c, (light - 1) * 0.4);
}

// ---------------------------------------------------------------------------
// Info ubin untuk renderer
// ---------------------------------------------------------------------------

/**
 * Ambil semua data yang dibutuhkan renderer untuk satu ubin:
 * tinggi 4 sudut (relatif air), warna, dan apakah ubin ini air.
 */
export function tileMesh(world, x, y) {
  const h00 = cornerHeightAt(world, x, y);
  const h10 = cornerHeightAt(world, x + 1, y);
  const h01 = cornerHeightAt(world, x, y + 1);
  const h11 = cornerHeightAt(world, x + 1, y + 1);
  const avg = (h00 + h10 + h01 + h11) * 0.25;
  const tile = world.getTile(x, y);
  const isWater = avg < SEA_EPSILON;
  return { h00, h10, h01, h11, avg, tile, isWater };
}

/** Kedalaman air pada ubin (0 di tepi..1 di tengah danau). */
export function waterDepth(world, x, y) {
  const m = tileMesh(world, x, y);
  return Math.min(1, Math.max(0, -m.avg / 12));
}
