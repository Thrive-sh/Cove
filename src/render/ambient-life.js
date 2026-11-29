// src/render/ambient-life.js
// Kehidupan alam ambien yang halus agar pemandangan terasa bernapas & hidup:
//   - Kawanan kecil burung melayang tinggi melintasi perbukitan & danau
//     (dengan sayap mengepak pelan + bayangan tipis di atas tanah)
//   - Serbuk sari & dedaunan lembut terbawa angin pada zoom dekat
//   - Kupu-kupu kecil menari santai di atas padang bunga siang hari
//   - Kunang-kunang berpendar hangat di tepi hutan & danau saat senja/malam
//
// Murni efek pemandangan visual berbasis fungsi waktu (tanpa beban tick
// simulasi dan tanpa emoji).

import { tileToScreen } from "./iso.js";
import { daylightAt } from "./atmosphere.js";
import { WIND_DIR, windDirAt, gustFrontAt } from "./wind.js";

// 3 kawanan burung dengan lintasan orbit elips lembut di atas pulau
const FLOCKS = [
  { cx: 0.34, cy: 0.36, rx: 0.24, ry: 0.20, speed: 0.09, phase: 0.4, count: 4, alt: 96 },
  { cx: 0.62, cy: 0.56, rx: 0.26, ry: 0.22, speed: -0.075, phase: 2.3, count: 3, alt: 112 },
  { cx: 0.48, cy: 0.70, rx: 0.30, ry: 0.16, speed: 0.065, phase: 4.5, count: 3, alt: 84 },
];

// Partikel serbuk sari / daun terbawa angin
const MOTES = Array.from({ length: 32 }, (_, i) => {
  const a = (((i + 5) * 1597334677) >>> 0) / 4294967296;
  const b = (((i + 19) * 3812015801) >>> 0) / 4294967296;
  const c = (((i + 41) * 2971215073) >>> 0) / 4294967296;
  return {
    u: a,
    v: b,
    speed: 14 + c * 20,
    wobble: 0.8 + a * 1.4,
    phase: b * Math.PI * 2,
    isLeaf: i % 4 === 0,
    size: i % 4 === 0 ? 2.4 : 1.1 + c * 1.0,
  };
});

// Pita aliran angin lembut yang melintas saat hembusan angin bertiup
const WIND_RIBBONS = Array.from({ length: 11 }, (_, i) => {
  const a = (((i + 7) * 2654435761) >>> 0) / 4294967296;
  const b = (((i + 23) * 2246822519) >>> 0) / 4294967296;
  const c = (((i + 47) * 3266489917) >>> 0) / 4294967296;
  return {
    u: a,
    v: b,
    speed: 36 + c * 26,
    len: 48 + c * 42,
    curl: (b - 0.5) * 14,
    phase: a * Math.PI * 2,
  };
});

/**
 * Gambar seluruh kehidupan alam ambien dalam koordinat piksel dunia.
 */
export function drawAmbientLife(ctx, world, surface, viewBounds, opts) {
  if (!world || !surface) return;
  const { zoom, time, hours = 12 } = opts;
  const tw = surface.tileW;
  const th = surface.tileH;
  const day = daylightAt(hours);
  const pad = 120;
  const minX = viewBounds.minX - pad;
  const maxX = viewBounds.maxX + pad;
  const minY = viewBounds.minY - pad;
  const maxY = viewBounds.maxY + pad;

  ctx.save();

  // -------------------------------------------------------------------------
  // 1) Kawanan burung melayang tinggi + bayangan lembut di tanah
  // -------------------------------------------------------------------------
  if (day > 0.18) {
    const birdAlpha = Math.min(1, (day - 0.18) / 0.45);
    const w = world.width;
    const h = world.height;

    for (let f = 0; f < FLOCKS.length; f++) {
      const fl = FLOCKS[f];
      const ang = time * fl.speed + fl.phase;
      const leaderTx = (fl.cx + Math.cos(ang) * fl.rx) * w;
      const leaderTy = (fl.cy + Math.sin(ang) * fl.ry) * h;

      // Arah terbang singgung orbit (untuk orientasi formasi V)
      const dirTx = -Math.sin(ang) * fl.rx * fl.speed;
      const dirTy = Math.cos(ang) * fl.ry * fl.speed;
      const dLen = Math.sqrt(dirTx * dirTx + dirTy * dirTy) || 1;
      const fx = dirTx / dLen;
      const fy = dirTy / dLen;
      const px = -fy;
      const py = fx;

      for (let b = 0; b < fl.count; b++) {
        const rank = Math.ceil(b / 2);
        const side = b % 2 === 0 ? 1 : -1;
        const bTx = leaderTx - fx * rank * 1.15 + px * side * rank * 0.95;
        const bTy = leaderTy - fy * rank * 1.15 + py * side * rank * 0.95;
        const sp = tileToScreen(bTx, bTy, tw, th);
        const groundH = surface.surfaceHeightAt(bTx, bTy);
        const gx = sp.x;
        const gy = sp.y - groundH;
        const bx = gx - 18; // bergeser sedikit ke kiri-atas terhadap bayangannya
        const by = gy - fl.alt + Math.sin(time * 2.1 + b * 1.3 + f) * 3.5;

        if (bx < minX || bx > maxX || by < minY || by > maxY) continue;

        // Bayangan burung tipis di tanah (memberi kedalaman ketinggian nyata)
        ctx.fillStyle = `rgba(22, 34, 24, ${(0.11 * birdAlpha).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(gx, gy, 4.2, 1.8, 0, 0, Math.PI * 2);
        ctx.fill();

        // Kepakan sayap: bergantian mengepak & meluncur tenang
        const flapCycle = Math.sin(time * 5.8 + b * 1.15 + f * 2.1);
        const glide = Math.sin(time * 0.7 + f * 1.7 + b * 0.4) > 0.35 ? 0.25 : 1.0;
        const wingY = flapCycle * 3.4 * glide;
        const wingSpan = 5.2 + (b === 0 ? 0.8 : 0);

        ctx.strokeStyle = `rgba(38, 44, 48, ${(0.76 * birdAlpha).toFixed(3)})`;
        ctx.lineWidth = 1.45;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(bx - wingSpan, by - wingY);
        ctx.quadraticCurveTo(bx - wingSpan * 0.45, by - 2.0 - wingY * 0.4, bx, by);
        ctx.quadraticCurveTo(bx + wingSpan * 0.45, by - 2.0 - wingY * 0.4, bx + wingSpan, by - wingY);
        ctx.stroke();
      }
    }
  }

  // -------------------------------------------------------------------------
  // 2) Aliran pita angin sepoi + serbuk sari & daun terbawa angin
  // -------------------------------------------------------------------------
  if (zoom >= 0.55) {
    const vw = viewBounds.maxX - viewBounds.minX + 160;
    const vh = viewBounds.maxY - viewBounds.minY + 160;
    const ox = viewBounds.minX - 80;
    const oy = viewBounds.minY - 80;
    const windFade = Math.min(1, (zoom - 0.55) / 0.35);

    ctx.lineCap = "round";
    ctx.lineWidth = Math.max(0.85, 1.35 / Math.sqrt(Math.max(0.6, zoom)));
    for (let i = 0; i < WIND_RIBBONS.length; i++) {
      const r = WIND_RIBBONS[i];
      const rx = ox + (((r.u * vw + time * r.speed * WIND_DIR.x) % vw) + vw) % vw;
      const ry = oy + (((r.v * vh + time * r.speed * WIND_DIR.y + Math.sin(time * 0.9 + r.phase) * 14) % vh) + vh) % vh;
      const txApprox = (rx / tw + ry / th) * 0.5;
      const tyApprox = (ry / th - rx / tw) * 0.5;
      const gust = gustFrontAt(txApprox, tyApprox, time);
      const pulse = Math.max(0, Math.sin(time * 0.95 + r.phase));
      const alpha = (0.06 + gust * 0.14) * pulse * windFade;
      if (alpha < 0.025) continue;

      const dir = windDirAt(txApprox, tyApprox, time);
      const nx = -dir.y;
      const ny = dir.x;
      const x0 = rx - dir.x * r.len * 0.5;
      const y0 = ry - dir.y * r.len * 0.5;
      const x1 = rx + dir.x * r.len * 0.5;
      const y1 = ry + dir.y * r.len * 0.5;
      const amp = Math.max(5.5, Math.abs(r.curl) + 4.5) * Math.sin(time * 1.7 + r.phase);
      const q1x = rx - dir.x * r.len * 0.25 + nx * amp;
      const q1y = ry - dir.y * r.len * 0.25 + ny * amp;
      const q2x = rx + dir.x * r.len * 0.25 - nx * amp * 0.8;
      const q2y = ry + dir.y * r.len * 0.25 - ny * amp * 0.8;

      ctx.strokeStyle = day > 0.35
        ? `rgba(248, 252, 255, ${(alpha * 0.82).toFixed(3)})`
        : `rgba(186, 212, 238, ${(alpha * 0.65).toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo(q1x, q1y, rx, ry);
      ctx.quadraticCurveTo(q2x, q2y, x1, y1);
      ctx.stroke();
    }
  }

  if (zoom >= 0.72 && day > 0.25) {
    const fade = Math.min(1, (zoom - 0.72) / 0.35) * Math.min(1, (day - 0.25) / 0.4);
    const vw = viewBounds.maxX - viewBounds.minX + 120;
    const vh = viewBounds.maxY - viewBounds.minY + 120;
    const ox = viewBounds.minX - 60;
    const oy = viewBounds.minY - 60;

    for (let i = 0; i < MOTES.length; i++) {
      const m = MOTES[i];
      const mx = ox + (((m.u * vw + time * m.speed * WIND_DIR.x) % vw) + vw) % vw;
      const my = oy + (((m.v * vh + time * m.speed * WIND_DIR.y + Math.sin(time * m.wobble + m.phase) * 18) % vh) + vh) % vh;
      const pulse = 0.45 + 0.55 * Math.sin(time * 2.1 + m.phase);

      if (m.isLeaf) {
        ctx.fillStyle = `rgba(118, 152, 62, ${(0.58 * fade * pulse).toFixed(3)})`;
        ctx.beginPath();
        const tilt = Math.sin(time * 3.1 + m.phase) * 1.1;
        ctx.ellipse(mx, my, m.size * 1.45, m.size * 0.72, tilt, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = `rgba(255, 248, 212, ${(0.45 * fade * pulse).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(mx, my, m.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // -------------------------------------------------------------------------
  // 3) Kupu-kupu mungil di tepi hutan & padang bunga (siang hari)
  // -------------------------------------------------------------------------
  const spots = surface.forestEdges;
  if (zoom >= 0.9 && day > 0.45 && spots && spots.length) {
    const fade = Math.min(1, (zoom - 0.9) / 0.35) * Math.min(1, (day - 0.45) / 0.35);
    const step = Math.max(1, Math.floor(spots.length / 18));
    for (let i = 0; i < spots.length; i += step) {
      const s = spots[i];
      const t = time * 1.35 + i * 2.17;
      const fx = s.fx + Math.sin(t * 0.6) * 0.95;
      const fy = s.fy + Math.cos(t * 0.85) * 0.85;
      const sp = tileToScreen(fx, fy, tw, th);
      const hgt = surface.surfaceHeightAt(fx, fy);
      const bx = sp.x;
      const by = sp.y - hgt - 10 - Math.sin(t * 2.2) * 4.5;
      if (bx < minX || bx > maxX || by < minY || by > maxY) continue;

      const wing = Math.abs(Math.sin(time * 11.5 + i * 3.1));
      const spread = 1.2 + wing * 2.6;
      ctx.fillStyle = i % 3 === 0
        ? `rgba(252, 244, 178, ${(0.85 * fade).toFixed(3)})`
        : `rgba(250, 248, 238, ${(0.82 * fade).toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(bx - spread * 0.65, by, spread * 0.7, 1.5, -0.3, 0, Math.PI * 2);
      ctx.ellipse(bx + spread * 0.65, by, spread * 0.7, 1.5, 0.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // -------------------------------------------------------------------------
  // 4) Kunang-kunang hangat di tepi hutan & danau (senja & malam)
  // -------------------------------------------------------------------------
  const night = 1 - day;
  if (night > 0.25 && zoom >= 0.55) {
    const glowBase = Math.min(1, (night - 0.25) / 0.45);
    const anchors = spots && spots.length ? spots : surface.shorePoints;
    if (anchors && anchors.length) {
      const step = Math.max(1, Math.floor(anchors.length / 28));
      for (let i = 0; i < anchors.length; i += step) {
        const a = anchors[i];
        const t = time * 0.75 + i * 1.93;
        const fx = a.fx + Math.sin(t * 0.9) * 0.7;
        const fy = a.fy + Math.cos(t * 0.73) * 0.7;
        const sp = tileToScreen(fx, fy, tw, th);
        const hgt = surface.surfaceHeightAt(fx, fy);
        const gx = sp.x;
        const gy = sp.y - hgt - 8 - Math.sin(t * 1.5) * 5;
        if (gx < minX || gx > maxX || gy < minY || gy > maxY) continue;

        const blink = Math.pow(0.5 + 0.5 * Math.sin(time * 2.3 + i * 2.7), 2);
        if (blink < 0.08) continue;

        // Halo pendar lembut
        ctx.fillStyle = `rgba(218, 248, 126, ${(0.24 * glowBase * blink).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(gx, gy, 5.2, 0, Math.PI * 2);
        ctx.fill();

        // Inti terang kunang-kunang
        ctx.fillStyle = `rgba(252, 255, 198, ${(0.9 * glowBase * blink).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(gx, gy, 1.45, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  ctx.restore();
}
