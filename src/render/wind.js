// src/render/wind.js
// Medan angin global yang koheren: hembusan angin menjalar melintasi bukit,
// hutan, rumput, awan, air, dan pita angin sehingga seluruh dunia bernapas selaras.

/** Arah angin dominan dalam ruang layar isometrik (unit vector). */
const _WIND_LEN = Math.hypot(0.86, 0.51);
export const WIND_DIR = Object.freeze({ x: 0.86 / _WIND_LEN, y: 0.51 / _WIND_LEN });

/**
 * Kekuatan angin sesaat di titik grid (tx, ty) pada waktu `time` (detik).
 * Mengembalikan nilai sekitar [-0.35 .. +1.45]:
 *   - komponen dasar lembut (angin sepoi-sepoi konstan)
 *   - gelombang hembusan besar yang melintas pelan di atas perbukitan & padang
 *   - riak angin cepat agar dedaunan & alang-alang terasa ringan
 */
export function windAt(tx, ty, time) {
  const proj = tx * 0.105 + ty * 0.062;
  const cross = tx * 0.045 - ty * 0.085;
  const wave1 = Math.sin(proj - time * 1.12 + Math.sin(cross * 1.4 - time * 0.35) * 0.65);
  const wave2 = Math.sin(proj * 0.52 + cross * 0.7 - time * 0.68 + 1.3);
  const flutter = Math.sin(tx * 0.28 - ty * 0.21 - time * 2.25) * 0.22;
  return 0.34 + wave1 * 0.54 + wave2 * 0.28 + flutter;
}

/**
 * Intensitas puncak gelombang hembusan (0..1) untuk efek kilau rumput,
 * pita angin tampak, dan riak air serempak.
 */
export function gustFrontAt(tx, ty, time) {
  const w = windAt(tx, ty, time);
  const t = (w - 0.35) / 0.95;
  return t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t);
}

/**
 * Arah angin lokal yang sedikit berbelok mengikuti pusaran lembah.
 */
export function windDirAt(tx, ty, time) {
  const veer = Math.sin(tx * 0.08 + ty * 0.09 - time * 0.55) * 0.22;
  const c = Math.cos(veer);
  const s = Math.sin(veer);
  return {
    x: WIND_DIR.x * c - WIND_DIR.y * s,
    y: WIND_DIR.x * s + WIND_DIR.y * c,
  };
}

/**
 * Faktor miring (shear) halus untuk puncak pohon pada titik (tx, ty).
 */
export function treeSwayAt(tx, ty, time, flexibility = 1) {
  const w = windAt(tx, ty, time);
  const micro = Math.sin(time * 3.1 + tx * 1.7 + ty * 2.3) * 0.1;
  return (w * 0.062 + micro * 0.032) * flexibility;
}

/**
 * Gelombang hembusan cepat untuk helai rumput & alang-alang tepi danau.
 */
export function grassSwayAt(tx, ty, time) {
  const w = windAt(tx, ty, time);
  const whip = Math.sin(time * 3.9 + tx * 0.85 + ty * 0.55) * 0.38;
  return w * 0.85 + whip;
}
