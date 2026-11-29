// src/render/water-fx.js
// Efek air hidup ultra-ringan: kaustik dasar dangkal, lengkung ombak & buih
// pantai organik di tepi air, riak angin horisontal halus, dan kilau cahaya.

import { windAt, gustFrontAt } from "./wind.js";

/**
 * Gambar seluruh animasi air (kaustik dangkal, riak pantai lengkung, busa
 * lembut, riak permukaan tertiup angin, dan kilau cahaya matahari/bulan).
 */
export function drawWaterFx(ctx, surface, viewMinX, viewMinY, viewMaxX, viewMaxY, zoom, time, hours = 12) {
  if (!surface) return;

  const isNight = hours < 5.5 || hours > 19.5;
  const isGolden = (hours >= 5.5 && hours <= 7.8) || (hours >= 16.5 && hours <= 19.2);
  const glintColor = isNight
    ? "rgba(210, 228, 255, 0.45)"
    : isGolden
      ? "rgba(255, 236, 184, 0.75)"
      : "rgba(255, 253, 240, 0.68)";

  // 1. Garis ombak lengkung & buih pantai kontinu sepanjang kontur tepi air
  //    (p.nSx, p.nSy mengarah ke dalam air — dinormalisasi dulu ke satuan piksel)
  const shores = surface.shorePoints;
  if (shores && shores.length > 0 && zoom >= 0.46) {
    const stride = zoom < 0.72 ? 2 : 1;

    // Sapuan air basah tipis tepat di tepi pasir
    if (zoom >= 0.78) {
      ctx.beginPath();
      let anyWash = false;
      for (let i = 0; i < shores.length; i += stride * 2) {
        const p = shores[i];
        if (p.sx < viewMinX - 24 || p.sx > viewMaxX + 24 || p.sy < viewMinY - 24 || p.sy > viewMaxY + 24) continue;
        const nLen = Math.hypot(p.nSx, p.nSy) || 1;
        const uNx = p.nSx / nLen;
        const uNy = p.nSy / nLen;
        const wave = Math.sin(time * 2.0 + p.phase);
        const lap = (wave * 0.5 + 0.5) * 2.2 - 0.8;
        const cx = p.sx + uNx * lap;
        const cy = p.sy + uNy * lap;
        const half = 4.6 + wave * 1.1;
        ctx.moveTo(cx - p.tanUx * half, cy - p.tanUy * half);
        ctx.quadraticCurveTo(cx + uNx * 0.65, cy + uNy * 0.65, cx + p.tanUx * half, cy + p.tanUy * half);
        anyWash = true;
      }
      if (anyWash) {
        ctx.strokeStyle = isNight ? "rgba(128, 174, 200, 0.14)" : "rgba(204, 236, 236, 0.22)";
        ctx.lineWidth = Math.max(1.6, 2.4 / Math.sqrt(zoom));
        ctx.lineCap = "round";
        ctx.stroke();
      }
    }

    // Lapisan buih ombak tipis di tepi air dangkal
    ctx.beginPath();
    let anyFoam = false;
    for (let i = 0; i < shores.length; i += stride) {
      const p = shores[i];
      if (p.sx < viewMinX - 24 || p.sx > viewMaxX + 24 || p.sy < viewMinY - 24 || p.sy > viewMaxY + 24) continue;
      const nLen = Math.hypot(p.nSx, p.nSy) || 1;
      const uNx = p.nSx / nLen;
      const uNy = p.nSy / nLen;
      const wave = Math.sin(time * 2.1 + p.phase);
      const lap = (wave * 0.5 + 0.5) * 2.8 + 0.5;
      const cx = p.sx + uNx * lap;
      const cy = p.sy + uNy * lap;
      const half = 4.2 + wave * 1.1;
      const bow = 0.75 + wave * 0.35;
      ctx.moveTo(cx - p.tanUx * half, cy - p.tanUy * half);
      ctx.quadraticCurveTo(cx + uNx * bow, cy + uNy * bow, cx + p.tanUx * half, cy + p.tanUy * half);
      anyFoam = true;
    }
    if (anyFoam) {
      ctx.strokeStyle = isNight ? "rgba(182, 214, 232, 0.26)" : "rgba(246, 252, 252, 0.48)";
      ctx.lineWidth = Math.max(0.95, 1.45 / Math.sqrt(zoom));
      ctx.lineCap = "round";
      ctx.stroke();
    }

    // Riak kedua sejajar lebih masuk ke air (tampil saat zoom dekat)
    if (zoom >= 0.82) {
      ctx.beginPath();
      let anyRipple = false;
      for (let i = 0; i < shores.length; i += 2) {
        const p = shores[i];
        if (p.sx < viewMinX - 24 || p.sx > viewMaxX + 24 || p.sy < viewMinY - 24 || p.sy > viewMaxY + 24) continue;
        const nLen = Math.hypot(p.nSx, p.nSy) || 1;
        const uNx = p.nSx / nLen;
        const uNy = p.nSy / nLen;
        const w2 = Math.sin(time * 1.9 + p.phase - 1.35);
        const lap2 = 4.6 + (w2 * 0.5 + 0.5) * 2.4;
        const rx = p.sx + uNx * lap2;
        const ry = p.sy + uNy * lap2;
        const half2 = 3.4 + w2 * 0.85;
        ctx.moveTo(rx - p.tanUx * half2, ry - p.tanUy * half2);
        ctx.quadraticCurveTo(rx + uNx * 0.55, ry + uNy * 0.55, rx + p.tanUx * half2, ry + p.tanUy * half2);
        anyRipple = true;
      }
      if (anyRipple) {
        ctx.strokeStyle = isNight ? "rgba(170, 206, 228, 0.16)" : "rgba(222, 244, 246, 0.26)";
        ctx.lineWidth = Math.max(0.8, 1.0 / Math.sqrt(zoom));
        ctx.lineCap = "round";
        ctx.stroke();
      }
    }
  }

  // 2. Kaustik dasar dangkal, riak angin horisontal halus, & kilau cahaya
  const samples = surface.waterSamples;
  if (!samples || samples.length === 0) return;

  const gustStrength = zoom >= 0.65 ? 1 : 0;
  const sStride = zoom < 0.65 ? 2 : 1;

  // 2a. Kaustik dasar berpasir di air dangkal siang hari
  if (!isNight && zoom >= 0.72) {
    ctx.beginPath();
    let anyCaustic = false;
    for (let i = 0; i < samples.length; i += sStride) {
      const s = samples[i];
      if (s.depth > 2.6) continue;
      if (s.sx < viewMinX - 24 || s.sx > viewMaxX + 24 || s.sy < viewMinY - 24 || s.sy > viewMaxY + 24) continue;
      const cWave = Math.sin(time * 1.8 + s.seed * 7.3);
      const rX = 3.4 + cWave * 1.2;
      const rY = 1.6 + cWave * 0.5;
      const cx = s.sx + Math.cos(time * 1.1 + s.seed) * 2.0;
      const cy = s.sy + Math.sin(time * 1.3 + s.seed * 1.5) * 1.0;
      ctx.moveTo(cx - rX, cy);
      ctx.quadraticCurveTo(cx, cy - rY, cx + rX, cy);
      ctx.moveTo(cx - rX * 0.65, cy + 2.0);
      ctx.quadraticCurveTo(cx + 0.8, cy + 2.0 + rY * 0.65, cx + rX * 0.65, cy + 2.0);
      anyCaustic = true;
    }
    if (anyCaustic) {
      ctx.strokeStyle = isGolden ? "rgba(255, 232, 178, 0.13)" : "rgba(255, 252, 224, 0.13)";
      ctx.lineWidth = Math.max(0.75, 1.0 / Math.sqrt(zoom));
      ctx.lineCap = "round";
      ctx.stroke();
    }
  }

  // 2b. Riak permukaan halus yang bergerak terbawa angin (pendek & natural)
  ctx.beginPath();
  let anyLight = false;
  for (let i = 0; i < samples.length; i += sStride) {
    const s = samples[i];
    if (s.sx < viewMinX - 24 || s.sx > viewMaxX + 24 || s.sy < viewMinY - 24 || s.sy > viewMaxY + 24) continue;

    const gust = gustStrength ? windAt(s.fx, s.fy, time) : 0;
    const front = gustStrength ? gustFrontAt(s.fx, s.fy, time) : 0;
    const speed = s.isRiver ? 1.45 : 0.65 + gust * 0.28;
    const cyc = ((time * speed + s.seed * 6.28) % 2.6) / 2.6;
    const drift = (cyc - 0.5) * (s.isRiver ? 16 : 9 + front * 4);
    const bob = Math.sin(time * 1.9 + s.seed * 12) * (1.1 + front * 0.6);

    const dirX = s.isRiver ? s.flowUx : 0.96;
    const dirY = s.isRiver ? s.flowUy : 0.26;
    const bx = s.sx + dirX * drift;
    const by = s.sy + dirY * drift + bob;

    const depthScale = Math.min(1.0, s.depth * 0.28);
    const half = (s.isRiver ? 5.5 : 3.2 + depthScale * 2.8 + front * 1.8) * (0.65 + 0.35 * Math.sin(cyc * Math.PI));
    const px = dirX * half;
    const py = dirY * half;
    const arch = (0.7 + front * 0.6) * Math.sin(time * 2.1 + s.seed * 5.1);
    ctx.moveTo(bx - px, by - py);
    ctx.quadraticCurveTo(bx - dirY * arch, by + dirX * arch, bx + px, by + py);
    anyLight = true;
  }
  if (anyLight) {
    ctx.strokeStyle = isNight
      ? "rgba(154, 192, 222, 0.18)"
      : isGolden
        ? "rgba(255, 228, 180, 0.28)"
        : "rgba(226, 248, 250, 0.24)";
    ctx.lineWidth = Math.max(0.75, 1.05 / Math.sqrt(zoom));
    ctx.lineCap = "round";
    ctx.stroke();
  }

  // 2c. Kilau bintang 4-titik matahari/bulan berkedip alami di permukaan air
  ctx.fillStyle = glintColor;
  for (let i = 0; i < samples.length; i += sStride) {
    const s = samples[i];
    if (s.sx < viewMinX - 24 || s.sx > viewMaxX + 24 || s.sy < viewMinY - 24 || s.sy > viewMaxY + 24) continue;
    const sp = Math.sin(time * 2.5 + s.seed * 31.4) * Math.sin(time * 1.25 + s.seed * 17.3);
    if (sp <= 0.65) continue;
    const gl = (sp - 0.65) / 0.35;
    const r = (0.95 + gl * 1.45) / Math.sqrt(Math.max(0.7, zoom));
    const gx = s.sx + Math.sin(time * 0.9 + s.seed * 9) * 3;
    const gy = s.sy + Math.cos(time * 0.8 + s.seed * 7) * 1.5;
    ctx.beginPath();
    ctx.ellipse(gx, gy, r * 2.1, r * 0.62, 0, 0, Math.PI * 2);
    if (gl > 0.5 && zoom >= 0.95) {
      ctx.ellipse(gx, gy, r * 0.52, r * 1.45, 0, 0, Math.PI * 2);
    }
    ctx.fill();
  }
}
