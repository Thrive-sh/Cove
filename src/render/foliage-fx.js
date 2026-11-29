// src/render/foliage-fx.js
// Rumpun rumput padang, bunga liar, dan ilalang tepi air yang bergoyang
// serempak mengikuti gelombang angin — memakai daftar precomputed di
// TerrainSurface tanpa alokasi Path2D dan tanpa pencarian tile tiap frame.

import { grassSwayAt } from "./wind.js";

const FLOWER_COLORS = ["#f6ead6", "#f2dc7e", "#d4b8e8", "#f4b9c2"];

/**
 * Gambar rumput padang bergoyang & ilalang tepi air untuk area yang terlihat.
 * Hanya aktif saat zoom >= 0.78; selalu dibatasi agar mulus di 60fps.
 */
export function drawFoliageFx(ctx, surface, viewMinX, viewMinY, viewMaxX, viewMaxY, zoom, time) {
  if (!surface || zoom < 0.78) return;

  const tufts = surface.meadowTufts;
  const reeds = surface.shoreReeds;

  // Sesuaikan kerapatan dengan zoom (semakin dekat -> semakin penuh)
  const stride = zoom >= 1.25 ? 1 : zoom >= 0.95 ? 2 : 3;
  const invSqrtZ = 1 / Math.sqrt(zoom);
  const alphaFade = Math.min(1, (zoom - 0.78) / 0.35);

  if (tufts && tufts.length > 0) {
    // 1a. Helai rumput gelap (bayangan)
    ctx.beginPath();
    let countDark = 0;
    for (let i = 0; i < tufts.length && countDark < 260; i += stride) {
      const t = tufts[i];
      if (t.isLit) continue;
      if (t.sx < viewMinX - 18 || t.sx > viewMaxX + 18 || t.sy < viewMinY - 18 || t.sy > viewMaxY + 18) continue;
      const sway = grassSwayAt(t.fx, t.fy, time);
      const sx = t.sx;
      const sy = t.sy;
      const h = t.h;
      ctx.moveTo(sx - 1.5, sy);
      ctx.lineTo(sx - 2.4 + sway * 0.9, sy - h * 0.92);
      ctx.moveTo(sx + 0.3, sy + 0.5);
      ctx.lineTo(sx + 0.5 + sway * 1.05, sy - h);
      ctx.moveTo(sx + 1.8, sy + 0.2);
      ctx.lineTo(sx + 2.8 + sway * 0.85, sy - h * 0.84);
      countDark++;
    }
    if (countDark > 0) {
      ctx.strokeStyle = `rgba(68, 98, 46, ${(0.56 * alphaFade).toFixed(2)})`;
      ctx.lineWidth = Math.max(0.85, 1.1 * invSqrtZ);
      ctx.lineCap = "round";
      ctx.stroke();
    }

    // 1b. Helai rumput terang (terkena matahari)
    ctx.beginPath();
    let countLit = 0;
    for (let i = 0; i < tufts.length && countLit < 260; i += stride) {
      const t = tufts[i];
      if (!t.isLit) continue;
      if (t.sx < viewMinX - 18 || t.sx > viewMaxX + 18 || t.sy < viewMinY - 18 || t.sy > viewMaxY + 18) continue;
      const sway = grassSwayAt(t.fx, t.fy, time);
      const sx = t.sx;
      const sy = t.sy;
      const h = t.h;
      ctx.moveTo(sx - 1.4, sy);
      ctx.lineTo(sx - 2.3 + sway * 0.92, sy - h * 0.9);
      ctx.moveTo(sx + 0.3, sy + 0.4);
      ctx.lineTo(sx + 0.6 + sway * 1.1, sy - h * 1.04);
      ctx.moveTo(sx + 1.9, sy + 0.2);
      ctx.lineTo(sx + 2.9 + sway * 0.85, sy - h * 0.82);
      countLit++;
    }
    if (countLit > 0) {
      ctx.strokeStyle = `rgba(128, 156, 78, ${(0.58 * alphaFade).toFixed(2)})`;
      ctx.lineWidth = Math.max(0.85, 1.05 * invSqrtZ);
      ctx.lineCap = "round";
      ctx.stroke();
    }

    // 1c. Bunga liar mungil (tampil saat zoom >= 1.05)
    if (zoom >= 1.05) {
      const r = Math.max(0.95, 1.3 * invSqrtZ);
      for (let c = 0; c < 4; c++) {
        ctx.fillStyle = FLOWER_COLORS[c];
        let drawnF = 0;
        ctx.beginPath();
        for (let i = 0; i < tufts.length && drawnF < 70; i += stride) {
          const t = tufts[i];
          if (t.flower !== c) continue;
          if (t.sx < viewMinX - 14 || t.sx > viewMaxX + 14 || t.sy < viewMinY - 14 || t.sy > viewMaxY + 14) continue;
          const sway = grassSwayAt(t.fx, t.fy, time);
          const fx = t.sx + 0.5 + sway * 1.1;
          const fy = t.sy - t.h - 0.5;
          ctx.moveTo(fx + r, fy);
          ctx.arc(fx, fy, r, 0, Math.PI * 2);
          drawnF++;
        }
        if (drawnF > 0) ctx.fill();
      }
    }
  }

  // 2. Ilalang / alang-alang tepi air
  if (reeds && reeds.length > 0) {
    ctx.beginPath();
    let countReeds = 0;
    for (let i = 0; i < reeds.length; i++) {
      const r = reeds[i];
      if (r.sx < viewMinX - 24 || r.sx > viewMaxX + 24 || r.sy < viewMinY - 24 || r.sy > viewMaxY + 24) continue;
      const sway = grassSwayAt(r.fx, r.fy, time) * 1.45;
      const sx = r.sx;
      const sy = r.sy;
      for (let b = -1; b <= 1; b++) {
        const bx = sx + b * 2.3;
        const bh = 9.5 + (b === 0 ? 3.5 : 0);
        ctx.moveTo(bx, sy + 1);
        ctx.lineTo(bx + sway + b * 1.2, sy - bh);
      }
      countReeds++;
    }
    if (countReeds > 0) {
      ctx.strokeStyle = `rgba(88, 114, 58, ${(0.78 * alphaFade).toFixed(2)})`;
      ctx.lineWidth = Math.max(1.0, 1.3 * invSqrtZ);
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
        const sway = grassSwayAt(r.fx, r.fy, time) * 1.45;
        const cx = r.sx + sway;
        const cy = r.sy - 11.5;
        ctx.moveTo(cx + 1.4, cy);
        ctx.ellipse(cx, cy, 1.4, 3.0, sway * 0.05, 0, Math.PI * 2);
        anyCat = true;
      }
      if (anyCat) ctx.fill();
    }
  }
}
