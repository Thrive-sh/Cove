// src/render/water-fx.js
// Efek air hidup ultra-ringan: memakai titik pantai & sampel air yang sudah
// dihitung lebih dulu di TerrainSurface (tanpa alokasi Path2D dan tanpa
// kalkulasi ulang tileToScreen/surfaceHeightAt di tiap frame).

import { windAt } from "./wind.js";

/**
 * Gambar seluruh animasi air (riak pantai, busa lembut, garis arus, kilau
 * cahaya matahari/bulan) dalam ruang dunia (ctx sudah ditransformasi).
 */
export function drawWaterFx(ctx, surface, viewMinX, viewMinY, viewMaxX, viewMaxY, zoom, time, hours = 12) {
  if (!surface) return;

  const isNight = hours < 5.5 || hours > 19.5;
  const isGolden = (hours >= 5.5 && hours <= 7.8) || (hours >= 16.5 && hours <= 19.2);
  const glintColor = isNight
    ? "rgba(210, 228, 255, 0.45)"
    : isGolden
      ? "rgba(255, 236, 184, 0.72)"
      : "rgba(255, 252, 238, 0.66)";

  // 1. Garis ombak & busa pantai kontinu sepanjang kontur shore=0.5
  const shores = surface.shorePoints;
  if (shores && shores.length > 0 && zoom >= 0.48) {
    const stride = zoom < 0.72 ? 2 : 1;

    // Lapisan buih tipis
    ctx.beginPath();
    let anyFoam = false;
    for (let i = 0; i < shores.length; i += stride) {
      const p = shores[i];
      if (p.sx < viewMinX - 24 || p.sx > viewMaxX + 24 || p.sy < viewMinY - 24 || p.sy > viewMaxY + 24) continue;
      const wave = Math.sin(time * 2.1 + p.phase);
      const lap = (wave * 0.5 + 0.5) * 3.8 + 0.8;
      const cx = p.sx - p.nSx * lap;
      const cy = p.sy - p.nSy * lap;
      const half = 4.6 + wave * 1.4;
      ctx.moveTo(cx - p.tanUx * half, cy - p.tanUy * half);
      ctx.lineTo(cx + p.tanUx * half, cy + p.tanUy * half);
      anyFoam = true;
    }
    if (anyFoam) {
      ctx.strokeStyle = isNight ? "rgba(182, 214, 232, 0.28)" : "rgba(242, 249, 250, 0.52)";
      ctx.lineWidth = Math.max(1.1, 1.8 / Math.sqrt(zoom));
      ctx.lineCap = "round";
      ctx.stroke();
    }

    // Riak kedua sejajar lebih masuk ke air (tampil saat zoom dekat)
    if (zoom >= 0.85) {
      ctx.beginPath();
      let anyRipple = false;
      for (let i = 0; i < shores.length; i += 2) {
        const p = shores[i];
        if (p.sx < viewMinX - 24 || p.sx > viewMaxX + 24 || p.sy < viewMinY - 24 || p.sy > viewMaxY + 24) continue;
        const w2 = Math.sin(time * 1.9 + p.phase - 1.35);
        const lap2 = 5.4 + (w2 * 0.5 + 0.5) * 3.0;
        const rx = p.sx - p.nSx * lap2;
        const ry = p.sy - p.nSy * lap2;
        const half2 = 3.5 + w2 * 0.9;
        ctx.moveTo(rx - p.tanUx * half2, ry - p.tanUy * half2);
        ctx.lineTo(rx + p.tanUx * half2, ry + p.tanUy * half2);
        anyRipple = true;
      }
      if (anyRipple) {
        ctx.strokeStyle = isNight ? "rgba(170, 206, 228, 0.16)" : "rgba(218, 240, 242, 0.30)";
        ctx.lineWidth = Math.max(0.85, 1.15 / Math.sqrt(zoom));
        ctx.lineCap = "round";
        ctx.stroke();
      }
    }
  }

  // 2. Riak arus danau/sungai & kilau cahaya
  const samples = surface.waterSamples;
  if (!samples || samples.length === 0) return;

  const gustStrength = zoom >= 0.7 ? 1 : 0;
  const sStride = zoom < 0.65 ? 2 : 1;

  // Garis arus terang
  ctx.beginPath();
  let anyLight = false;
  for (let i = 0; i < samples.length; i += sStride) {
    const s = samples[i];
    if (s.sx < viewMinX - 30 || s.sx > viewMaxX + 30 || s.sy < viewMinY - 30 || s.sy > viewMaxY + 30) continue;

    const gust = gustStrength ? windAt(s.fx, s.fy, time) : 0;
    const speed = s.isRiver ? 1.55 : 0.75 + gust * 0.28;
    const cyc = ((time * speed + s.seed * 6.28) % 2.4) / 2.4;
    const drift = (cyc - 0.5) * (s.isRiver ? 22 : 14);
    const bob = Math.sin(time * 1.9 + s.seed * 12) * 1.4;
    const bx = s.sx + s.flowUx * drift;
    const by = s.sy + s.flowUy * drift + bob;

    const half = (s.isRiver ? 6.5 : 5.2 + s.depth * 3.8) * (0.65 + 0.35 * Math.sin(cyc * Math.PI));
    const px = s.flowUx * half;
    const py = s.flowUy * half;
    ctx.moveTo(bx - px, by - py);
    ctx.lineTo(bx + px, by + py);
    anyLight = true;
  }
  if (anyLight) {
    ctx.strokeStyle = isNight
      ? "rgba(148, 186, 214, 0.22)"
      : isGolden
        ? "rgba(255, 224, 174, 0.38)"
        : "rgba(220, 244, 246, 0.34)";
    ctx.lineWidth = Math.max(0.85, 1.2 / Math.sqrt(zoom));
    ctx.lineCap = "round";
    ctx.stroke();
  }

  // Kilau matahari/bulan berkedip alami
  ctx.fillStyle = glintColor;
  for (let i = 0; i < samples.length; i += sStride) {
    const s = samples[i];
    if (s.sx < viewMinX - 24 || s.sx > viewMaxX + 24 || s.sy < viewMinY - 24 || s.sy > viewMaxY + 24) continue;
    const sp = Math.sin(time * 2.5 + s.seed * 31.4) * Math.sin(time * 1.25 + s.seed * 17.3);
    if (sp <= 0.64) continue;
    const gl = (sp - 0.64) / 0.36;
    const r = (1.1 + gl * 1.6) / Math.sqrt(Math.max(0.7, zoom));
    const gx = s.sx + Math.sin(time * 0.9 + s.seed * 9) * 3;
    const gy = s.sy + Math.cos(time * 0.8 + s.seed * 7) * 1.5;
    ctx.beginPath();
    ctx.ellipse(gx, gy, r * 2.1, r * 0.72, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}
