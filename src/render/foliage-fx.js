// src/render/foliage-fx.js
// Rumpun rumput padang melengkung asimetris, kilau lembut gelombang hembusan
// angin, bunga liar, dan ilalang tepi air yang bergoyang serempak mengikuti angin.

import { grassSwayAt, gustFrontAt } from "./wind.js";

const FLOWER_COLORS = ["#f6ead6", "#f2dc7e", "#d4b8e8", "#f4b9c2"];

/**
 * Gambar rumput padang melengkung bergoyang, kilau angin, & ilalang tepi air.
 * Aktif saat zoom >= 0.82 agar tampilan jauh tetap bersih alami.
 */
export function drawFoliageFx(ctx, surface, viewMinX, viewMinY, viewMaxX, viewMaxY, zoom, time) {
  if (!surface || zoom < 0.82) return;

  const tufts = surface.meadowTufts;
  const reeds = surface.shoreReeds;

  const stride = zoom >= 1.25 ? 1 : zoom >= 1.0 ? 2 : 3;
  const invSqrtZ = 1 / Math.sqrt(zoom);
  const alphaFade = Math.min(1, (zoom - 0.82) / 0.35);

  if (tufts && tufts.length > 0) {
    // 1a. Helai rumput gelap melengkung (bayangan bawah)
    ctx.beginPath();
    let countDark = 0;
    for (let i = 0; i < tufts.length && countDark < 260; i += stride) {
      const t = tufts[i];
      if (t.isLit) continue;
      if (t.sx < viewMinX - 18 || t.sx > viewMaxX + 18 || t.sy < viewMinY - 18 || t.sy > viewMaxY + 18) continue;
      const sway = grassSwayAt(t.fx, t.fy, time);
      const sx = t.sx;
      const sy = t.sy;
      const h = t.h * 0.86;
      ctx.moveTo(sx - 1.1, sy + 0.2);
      ctx.quadraticCurveTo(sx - 1.0 + sway * 0.28, sy - h * 0.45, sx - 0.6 + sway * 0.95, sy - h * 0.84);
      ctx.moveTo(sx + 0.2, sy + 0.4);
      ctx.quadraticCurveTo(sx + 0.4 + sway * 0.34, sy - h * 0.54, sx + 0.9 + sway * 1.12, sy - h);
      ctx.moveTo(sx + 1.4, sy + 0.2);
      ctx.quadraticCurveTo(sx + 1.6 + sway * 0.25, sy - h * 0.40, sx + 2.1 + sway * 0.88, sy - h * 0.72);
      countDark++;
    }
    if (countDark > 0) {
      ctx.strokeStyle = `rgba(54, 86, 36, ${(0.48 * alphaFade).toFixed(2)})`;
      ctx.lineWidth = Math.max(0.8, 1.05 * invSqrtZ);
      ctx.lineCap = "round";
      ctx.stroke();
    }

    // 1b. Helai rumput padang hijau alami (terkena matahari)
    ctx.beginPath();
    let countLit = 0;
    for (let i = 0; i < tufts.length && countLit < 260; i += stride) {
      const t = tufts[i];
      if (!t.isLit) continue;
      if (t.sx < viewMinX - 18 || t.sx > viewMaxX + 18 || t.sy < viewMinY - 18 || t.sy > viewMaxY + 18) continue;
      const sway = grassSwayAt(t.fx, t.fy, time);
      const sx = t.sx;
      const sy = t.sy;
      const h = t.h * 0.88;
      ctx.moveTo(sx - 1.0, sy + 0.1);
      ctx.quadraticCurveTo(sx - 0.9 + sway * 0.28, sy - h * 0.45, sx - 0.5 + sway * 0.96, sy - h * 0.86);
      ctx.moveTo(sx + 0.2, sy + 0.4);
      ctx.quadraticCurveTo(sx + 0.4 + sway * 0.34, sy - h * 0.55, sx + 1.0 + sway * 1.15, sy - h * 1.02);
      ctx.moveTo(sx + 1.5, sy + 0.2);
      ctx.quadraticCurveTo(sx + 1.7 + sway * 0.26, sy - h * 0.40, sx + 2.2 + sway * 0.90, sy - h * 0.74);
      countLit++;
    }
    if (countLit > 0) {
      ctx.strokeStyle = `rgba(98, 130, 52, ${(0.46 * alphaFade).toFixed(2)})`;
      ctx.lineWidth = Math.max(0.8, 1.0 * invSqrtZ);
      ctx.lineCap = "round";
      ctx.stroke();
    }

    // 1c. Kilau lembut pucuk rumput saat gelombang hembusan angin menyapu padang
    ctx.beginPath();
    let countGust = 0;
    for (let i = 0; i < tufts.length && countGust < 110; i += stride) {
      const t = tufts[i];
      if (t.sx < viewMinX - 18 || t.sx > viewMaxX + 18 || t.sy < viewMinY - 18 || t.sy > viewMaxY + 18) continue;
      const gf = gustFrontAt(t.fx, t.fy, time);
      if (gf < 0.54) continue;
      const sway = grassSwayAt(t.fx, t.fy, time);
      const sx = t.sx + 0.3;
      const sy = t.sy;
      const h = t.h * 0.88;
      ctx.moveTo(sx + sway * 0.45, sy - h * 0.62);
      ctx.lineTo(sx + 0.8 + sway * 1.16, sy - h * 1.02);
      countGust++;
    }
    if (countGust > 0) {
      ctx.strokeStyle = `rgba(154, 184, 78, ${(0.36 * alphaFade).toFixed(2)})`;
      ctx.lineWidth = Math.max(0.7, 0.9 * invSqrtZ);
      ctx.lineCap = "round";
      ctx.stroke();
    }

    // 1d. Bunga liar mungil (tampil saat zoom >= 1.02)
    if (zoom >= 1.02) {
      const r = Math.max(0.95, 1.25 * invSqrtZ);
      for (let c = 0; c < 4; c++) {
        ctx.fillStyle = FLOWER_COLORS[c];
        let drawnF = 0;
        ctx.beginPath();
        for (let i = 0; i < tufts.length && drawnF < 70; i += stride) {
          const t = tufts[i];
          if (t.flower !== c) continue;
          if (t.sx < viewMinX - 14 || t.sx > viewMaxX + 14 || t.sy < viewMinY - 14 || t.sy > viewMaxY + 14) continue;
          const sway = grassSwayAt(t.fx, t.fy, time);
          const fx = t.sx + 0.9 + sway * 1.1;
          const fy = t.sy - t.h * 0.88 - 0.5;
          ctx.moveTo(fx + r, fy);
          ctx.arc(fx, fy, r, 0, Math.PI * 2);
          drawnF++;
        }
        if (drawnF > 0) ctx.fill();
      }
    }
  }

  // 2. Ilalang / alang-alang tepi air melengkung tertiup angin
  if (reeds && reeds.length > 0) {
    ctx.beginPath();
    let countReeds = 0;
    for (let i = 0; i < reeds.length; i++) {
      const r = reeds[i];
      if (r.sx < viewMinX - 24 || r.sx > viewMaxX + 24 || r.sy < viewMinY - 24 || r.sy > viewMaxY + 24) continue;
      const sway = grassSwayAt(r.fx, r.fy, time) * 1.5;
      const sx = r.sx;
      const sy = r.sy;
      for (let b = -1; b <= 1; b++) {
        const bx = sx + b * 2.1;
        const bh = 9.5 + (b === 0 ? 3.5 : 0);
        ctx.moveTo(bx, sy + 1);
        ctx.quadraticCurveTo(bx + sway * 0.35 + b * 0.3, sy - bh * 0.52, bx + sway + b * 0.9, sy - bh);
      }
      countReeds++;
    }
    if (countReeds > 0) {
      ctx.strokeStyle = `rgba(74, 102, 48, ${(0.80 * alphaFade).toFixed(2)})`;
      ctx.lineWidth = Math.max(0.95, 1.25 * invSqrtZ);
      ctx.lineCap = "round";
      ctx.stroke();

      // Kepala ilalang (cattail)
      ctx.fillStyle = "#5c422c";
      ctx.beginPath();
      let anyCat = false;
      for (let i = 0; i < reeds.length; i++) {
        const r = reeds[i];
        if (!r.hasCattail) continue;
        if (r.sx < viewMinX - 24 || r.sx > viewMaxX + 24 || r.sy < viewMinY - 24 || r.sy > viewMaxY + 24) continue;
        const sway = grassSwayAt(r.fx, r.fy, time) * 1.5;
        const cx = r.sx + sway;
        const cy = r.sy - 11.4;
        ctx.moveTo(cx + 1.35, cy);
        ctx.ellipse(cx, cy, 1.35, 3.0, sway * 0.05, 0, Math.PI * 2);
        anyCat = true;
      }
      if (anyCat) ctx.fill();
    }
  }
}
