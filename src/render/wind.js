// src/render/wind.js
// Medan angin global yang koheren: hembusan angin menjalar melintasi bukit,
// hutan, rumput, awan, dan permukaan air sehingga seluruh dunia bergerak
// selaras (bukan bergetar acak sendiri-sendiri).

/** Arah angin dominan dalam ruang layar isometrik (unit vector). */
export const WIND_DIR = Object.freeze({ x: 0.86, y: 0.51 });

/**
 * Kekuatan angin sesaat di titik grid (tx, ty) pada waktu `time` (detik).
 * Mengembalikan nilai sekitar [-0.35 .. +1.35]:
 *   - komponen dasar lembut (angin sepoi-sepoi konstan)
 *   - gelombang hembusan besar yang melintas pelan di atas padang
 *   - riak angin cepat agar daun terasa ringan dan alami
 */
export function windAt(tx, ty, time) {
  const phase1 = tx * 0.11 + ty * 0.065 - time * 1.15;
  const phase2 = tx * 0.27 - ty * 0.19 - time * 2.05;
  const gust = Math.sin(phase1) * 0.55 + Math.sin(phase1 * 0.43 + 1.3) * 0.25;
  const flutter = Math.sin(phase2) * 0.22;
  return 0.28 + gust + flutter;
}

/**
 * Faktor miring (shear) halus untuk puncak pohon pada titik (tx, ty).
 * Pohon yang lebih besar/tinggi sedikit lebih lentur mengikuti angin.
 */
export function treeSwayAt(tx, ty, time, flexibility = 1) {
  const w = windAt(tx, ty, time);
  const micro = Math.sin(time * 2.9 + tx * 1.7 + ty * 2.3) * 0.08;
  return (w * 0.055 + micro * 0.03) * flexibility;
}

/**
 * Gelombang hembusan cepat untuk helai rumput & alang-alang tepi danau.
 */
export function grassSwayAt(tx, ty, time) {
  const w = windAt(tx, ty, time);
  const whip = Math.sin(time * 3.6 + tx * 0.85 + ty * 0.55) * 0.35;
  return (w * 0.7 + whip) * 1.0;
}
