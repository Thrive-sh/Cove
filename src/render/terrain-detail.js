// src/render/terrain-detail.js
// Detail permukaan tanah yang digambar DI ATAS gradasi warna dasar tiap ubin.
//
// Semua fungsi deterministik terhadap koordinat ubin, jadi hasilnya sama setiap
// kali ubin di-render ulang (tidak "berkedip" saat cache dibangun kembali).
//
// Isi: rumpun rumput, butir pasir, bercak tanah/lumut, lapisan batuan &
// retakan pada dinding tebing, serta riak halus di permukaan air.
//
// Performa: semua ini hanya jalan SEKALI per ubin di dalam terrain-cache,
// bukan tiap frame.

/** Hash 2D -> [0,1). Stabil dan cepat. */
export function hash2(x, y, salt = 0) {
  let h = (x * 374761393 + y * 668265263 + salt * 1442695040) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h >>> 0) / 4294967296;
}

function frac(v) {
  return v - Math.floor(v);
}

/** Titik di dalam belah ketupat ubin untuk (u,v) di [0,1]. */
function pointOnTile(u, v, o) {
  return [o.cx + (u - v) * o.hw, o.cy + (u + v) * o.hh - o.heights(u, v)];
}

/**
 * Tekstur tanah: rumput berumbai, bercak tanah, kerikil, butir pasir.
 * @param {CanvasRenderingContext2D} g
 * @param {object} o { x, y, cx, cy, hw, hh, heights, kind, scale }
 */
export function paintGroundDetail(g, o) {
  const seed = hash2(o.x, o.y, 7);
  const kind = o.kind;

  if (kind === "grass" || kind === "forest") {
    // 1) Bercak besar terang/gelap: rumput tidak pernah satu warna rata.
    for (let k = 0; k < 3; k++) {
      const u = frac(seed + k * 0.37);
      const v = frac(seed * 1.31 + k * 0.61);
      if (u + v > 1.02) continue;
      const p = pointOnTile(u, v, o);
      const r = 3.5 + frac(seed * 2.7 + k * 3.1) * 5.5;
      const dark = frac(seed * 5.1 + k * 7.7) > 0.5;
      g.globalAlpha = dark ? 0.055 : 0.045;
      g.fillStyle = dark ? "#2f4a1d" : "#bcd472";
      g.beginPath();
      g.ellipse(p[0], p[1], r, r * 0.52, 0, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;

    // 2) Butir rumput: bintik-bintik kecil rapat sebagai dasar tekstur.
    //    Ini yang membuat permukaan terbaca "berumput" saat kamera dekat.
    // Satu path untuk semua bintik gelap, satu path untuk yang terang:
    // 2 fill per ubin, bukan belasan.
    const specks = 12;
    g.beginPath();
    for (let k = 0; k < specks; k++) {
      const u = frac(seed * 2.11 + k * 0.137);
      const v = frac(seed * 3.37 + k * 0.191);
      if (u + v > 1.02) continue;
      const p = pointOnTile(u, v, o);
      const r = 0.55 + frac(seed * 5.3 + k * 1.7) * 0.8;
      g.moveTo(p[0] + r, p[1]);
      g.ellipse(p[0], p[1], r, r * 0.8, 0, 0, Math.PI * 2);
    }
    g.fillStyle = "rgba(72, 106, 40, 0.30)";
    g.fill();

    g.beginPath();
    for (let k = 0; k < 7; k++) {
      const u = frac(seed * 4.71 + k * 0.211);
      const v = frac(seed * 5.13 + k * 0.163);
      if (u + v > 1.02) continue;
      const p = pointOnTile(u, v, o);
      const r = 0.5 + frac(seed * 7.9 + k * 2.3) * 0.7;
      g.moveTo(p[0] + r, p[1]);
      g.ellipse(p[0], p[1], r, r * 0.75, 0, 0, Math.PI * 2);
    }
    g.fillStyle = "rgba(196, 216, 128, 0.26)";
    g.fill();

    // 3) Rumpun rumput: jumlahnya bervariasi per ubin supaya tidak berpola.
    const tuftCount = 1 + Math.floor(frac(seed * 13.7) * 4); // 1..4
    for (let k = 0; k < tuftCount; k++) {
      const u = frac(seed * 1.7 + k * 0.29);
      const v = frac(seed * 2.3 + k * 0.53);
      if (u + v > 1.04) continue;
      const p = pointOnTile(u, v, o);
      const sc = 0.55 + frac(seed * 3.7 + k * 1.9) * 0.95;
      const tone = frac(seed * 7.3 + k * 2.1);
      // Variasi warna & arah: sebagian rumpun condong ke kiri/kanan.
      const lean = (frac(seed * 17.3 + k * 4.1) - 0.5) * 2.4 * sc;
      g.strokeStyle = tone > 0.6 ? "rgba(182, 208, 110, 0.42)" : "rgba(62, 94, 36, 0.34)";
      g.lineWidth = 0.7 * sc;
      g.lineCap = "round";
      g.beginPath();
      const blades = 2 + (frac(seed * 19.1 + k) > 0.5 ? 1 : 0);
      for (let b = 0; b < blades; b++) {
        const dx = (b - (blades - 1) / 2) * 1.7 * sc;
        const bend = lean + (frac(seed * 11.1 + b * 3.3) - 0.5) * 1.6 * sc;
        const hgt = 1.9 + frac(seed * 23.3 + b) * 2.1;
        g.moveTo(p[0] + dx, p[1]);
        g.quadraticCurveTo(p[0] + dx + bend * 0.4, p[1] - hgt * sc * 0.6, p[0] + dx + bend, p[1] - hgt * sc);
      }
      g.stroke();
    }
    g.lineCap = "butt";

    // 4) Tanah terbuka / kerikil sesekali.
    if (frac(seed * 4.9) > 0.72) {
      const p = pointOnTile(0.25 + frac(seed * 6.1) * 0.5, 0.2 + frac(seed * 8.3) * 0.45, o);
      g.globalAlpha = 0.26;
      g.fillStyle = "#7d6a49";
      g.beginPath();
      g.ellipse(p[0], p[1], 2.4, 1.3, 0, 0, Math.PI * 2);
      g.fill();
      g.globalAlpha = 1;
    }
    return;
  }

  if (kind === "sand") {
    // Butir pasir terang & gelap.
    for (let k = 0; k < 9; k++) {
      const u = frac(seed + k * 0.173);
      const v = frac(seed * 1.9 + k * 0.311);
      if (u + v > 1.02) continue;
      const p = pointOnTile(u, v, o);
      const tone = frac(seed * 5.7 + k * 2.9);
      g.globalAlpha = 0.18 + tone * 0.16;
      g.fillStyle = tone > 0.5 ? "#f4e7c2" : "#a68f5e";
      const r = 0.7 + tone * 1.1;
      g.beginPath();
      g.ellipse(p[0], p[1], r, r * 0.6, 0, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
    return;
  }

  // Tanah lain (batu/terbakar): bintik kasar.
  for (let k = 0; k < 5; k++) {
    const u = frac(seed + k * 0.41);
    const v = frac(seed * 2.1 + k * 0.67);
    if (u + v > 1.02) continue;
    const p = pointOnTile(u, v, o);
    g.globalAlpha = 0.12;
    g.fillStyle = frac(seed * 4.1 + k) > 0.5 ? "#d8d6c8" : "#5c5a4e";
    g.beginPath();
    g.ellipse(p[0], p[1], 1.8, 1.1, 0, 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 1;
}

/**
 * Detail dinding tebing: lapisan sedimen, retakan vertikal, dan bayangan
 * di bawah tepi tanah. `poly` = [kiri-atas, kanan-atas, kanan-bawah, kiri-bawah].
 */
export function paintCliffDetail(g, poly, seedX, seedY, salt = 0) {
  const seed = hash2(seedX, seedY, 11 + salt);
  const [a, b, c, d] = poly;
  // Tebing yang terlalu pendek/tipis tidak diberi detail: kalau dipaksa,
  // lapisan sedimennya menonjol keluar dan terbaca sebagai sisik cokelat.
  const edgeLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const height = Math.min(
    Math.hypot(d[0] - a[0], d[1] - a[1]),
    Math.hypot(c[0] - b[0], c[1] - b[1]),
  );
  if (edgeLen < 10 || height < 6) return;

  g.save();
  g.beginPath();
  g.moveTo(a[0], a[1]);
  g.lineTo(b[0], b[1]);
  g.lineTo(c[0], c[1]);
  g.lineTo(d[0], d[1]);
  g.closePath();
  g.clip();

  // Lapisan sedimen horizontal.
  for (let k = 1; k <= 3; k++) {
    const t = k / 4 + (frac(seed * 3.1 + k) - 0.5) * 0.08;
    g.strokeStyle = frac(seed * 5.7 + k) > 0.5 ? "rgba(52,40,26,0.22)" : "rgba(168,150,110,0.16)";
    g.lineWidth = 0.9;
    g.beginPath();
    g.moveTo(a[0] + (d[0] - a[0]) * t, a[1] + (d[1] - a[1]) * t);
    g.lineTo(b[0] + (c[0] - b[0]) * t, b[1] + (c[1] - b[1]) * t);
    g.stroke();
  }

  // Retakan vertikal.
  const cracks = frac(seed * 7.3) > 0.45 ? 2 : 1;
  for (let k = 0; k < cracks; k++) {
    const t = 0.22 + frac(seed * 9.1 + k * 3.7) * 0.56;
    const topX = a[0] + (b[0] - a[0]) * t;
    const topY = a[1] + (b[1] - a[1]) * t;
    const botX = d[0] + (c[0] - d[0]) * t;
    const botY = d[1] + (c[1] - d[1]) * t;
    const wob = (frac(seed * 11.7 + k) - 0.5) * 3;
    g.strokeStyle = "rgba(44, 34, 22, 0.18)";
    g.lineWidth = 0.85;
    g.beginPath();
    g.moveTo(topX, topY);
    g.quadraticCurveTo((topX + botX) / 2 + wob, (topY + botY) / 2, botX, botY);
    g.stroke();
  }

  // Bayangan lembut di bawah tepi tanah.
  const minX = Math.min(a[0], b[0], c[0], d[0]) - 1;
  const minY = Math.min(a[1], b[1], c[1], d[1]) - 1;
  const maxY = Math.max(a[1], b[1], c[1], d[1]);
  const grad = g.createLinearGradient(0, minY, 0, minY + Math.min(maxY - minY, 12));
  grad.addColorStop(0, "rgba(28, 22, 14, 0.24)");
  grad.addColorStop(1, "rgba(28, 22, 14, 0)");
  g.fillStyle = grad;
  g.fillRect(minX, minY, Math.max(a[0], b[0], c[0], d[0]) - minX + 2, maxY - minY + 2);
  g.restore();
}

/** Riak halus + kilau matahari pada permukaan air. */
export function paintWaterDetail(g, o) {
  const seed = hash2(o.x, o.y, 19);
  for (let k = 0; k < 3; k++) {
    const u = frac(seed * 1.3 + k * 0.33);
    const v = frac(seed * 2.1 + k * 0.47);
    if (u + v > 1.0) continue;
    const px = o.cx + (u - v) * o.hw;
    const py = o.cy + (u + v) * o.hh;
    const len = 4 + frac(seed * 4.7 + k) * 7;
    g.strokeStyle = frac(seed * 6.3 + k) > 0.5 ? "rgba(226, 246, 250, 0.28)" : "rgba(120, 176, 196, 0.24)";
    g.lineWidth = 0.9;
    g.lineCap = "round";
    g.beginPath();
    g.moveTo(px - len / 2, py);
    g.quadraticCurveTo(px, py - 1.5, px + len / 2, py);
    g.stroke();
  }
  g.lineCap = "butt";

  if (frac(seed * 3.9) > 0.6) {
    const u = 0.3 + frac(seed * 5.1) * 0.4;
    const v = 0.3 + frac(seed * 7.7) * 0.4;
    g.globalAlpha = 0.09;
    g.fillStyle = "#eaf8ff";
    g.beginPath();
    g.ellipse(o.cx + (u - v) * o.hw, o.cy + (u + v) * o.hh, 5.5, 2.2, 0, 0, Math.PI * 2);
    g.fill();
    g.globalAlpha = 1;
  }
}
