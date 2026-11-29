// src/render/atmosphere.js
// Atmosfer dinamis 24 jam yang dioptimasi ketat untuk GPU HP RAM 4GB:
//   - Gradien langit & sinar matahari di-cache (tidak dialokasi tiap frame)
//   - Bayangan awan & kabut danau di-crop tepat ke batas layar (source-cropped
//     9-arg drawImage) dan dibatasi jumlahnya agar TIDAK PERNAH memicu
//     overdraw raksasa saat pemain melakukan zoom 3x.

import { WIND_DIR } from "./wind.js";

const SKY_KEYS = [
  { h: 0.0, c: [[18, 28, 52], [30, 44, 74], [46, 62, 88], [38, 52, 74]] },
  { h: 4.5, c: [[22, 34, 62], [38, 54, 84], [64, 78, 102], [54, 68, 88]] },
  { h: 6.0, c: [[102, 148, 188], [176, 204, 218], [242, 224, 192], [230, 222, 198]] },
  { h: 7.5, c: [[134, 184, 216], [198, 222, 232], [240, 238, 220], [228, 236, 214]] },
  { h: 12.0, c: [[148, 198, 228], [204, 228, 240], [234, 242, 232], [222, 234, 214]] },
  { h: 16.0, c: [[132, 182, 216], [196, 218, 226], [238, 230, 208], [228, 226, 200]] },
  { h: 17.8, c: [[86, 118, 162], [186, 158, 140], [244, 196, 142], [226, 186, 146]] },
  { h: 19.2, c: [[42, 56, 94], [86, 86, 118], [148, 114, 112], [96, 84, 96]] },
  { h: 20.8, c: [[20, 30, 56], [34, 48, 80], [52, 68, 94], [42, 56, 78]] },
  { h: 24.0, c: [[18, 28, 52], [30, 44, 74], [46, 62, 88], [38, 52, 74]] },
];

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function rgbStr(c) {
  return `rgb(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])})`;
}

/** Hitung 4 warna langit untuk jam tertentu (0..24). */
export function skyPaletteAt(hours) {
  const h = ((hours % 24) + 24) % 24;
  let k0 = SKY_KEYS[0];
  let k1 = SKY_KEYS[SKY_KEYS.length - 1];
  for (let i = 0; i < SKY_KEYS.length - 1; i++) {
    if (h >= SKY_KEYS[i].h && h <= SKY_KEYS[i + 1].h) {
      k0 = SKY_KEYS[i];
      k1 = SKY_KEYS[i + 1];
      break;
    }
  }
  const span = Math.max(0.001, k1.h - k0.h);
  const t = (h - k0.h) / span;
  const st = t * t * (3 - 2 * t);
  const out = [];
  for (let s = 0; s < 4; s++) {
    out.push([
      lerp(k0.c[s][0], k1.c[s][0], st),
      lerp(k0.c[s][1], k1.c[s][1], st),
      lerp(k0.c[s][2], k1.c[s][2], st),
    ]);
  }
  return out;
}

/** Intensitas siang 0 (malam penuh) .. 1 (siang cerah). */
export function daylightAt(hours) {
  const h = ((hours % 24) + 24) % 24;
  if (h >= 8.0 && h <= 16.5) return 1;
  if (h < 4.8 || h > 20.2) return 0;
  if (h < 8.0) return (h - 4.8) / 3.2;
  return 1 - (h - 16.5) / 3.7;
}

/** Intensitas jam emas (fajar & senja) 0..1. */
export function goldenHourAt(hours) {
  const h = ((hours % 24) + 24) % 24;
  const dawn = Math.max(0, 1 - Math.abs(h - 6.4) / 1.8);
  const dusk = Math.max(0, 1 - Math.abs(h - 17.7) / 1.7);
  return Math.max(dawn, dusk);
}

// Stamp awan kumulus volumetris (220x120) dengan puncak cerah & perut kelabu-biru lembut
function buildPuffCanvas(seed, mode = "day") {
  if (typeof document === "undefined" || typeof document.createElement !== "function") return null;
  const w = 220;
  const h = 120;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext("2d");
  if (!g) return null;

  const isShadow = mode === "shadow";
  const isGold = mode === "gold";
  const shift = (seed - 1) * 0.055;

  if (isShadow) {
    const shadowPuffs = [
      { x: 0.50, y: 0.54, rx: 0.34, ry: 0.28, a: 0.48 },
      { x: 0.30, y: 0.56, rx: 0.24, ry: 0.22, a: 0.40 },
      { x: 0.70, y: 0.52, rx: 0.25, ry: 0.23, a: 0.40 },
      { x: 0.42 + shift, y: 0.40, rx: 0.22, ry: 0.20, a: 0.34 },
      { x: 0.60 - shift, y: 0.62, rx: 0.22, ry: 0.18, a: 0.32 },
    ];
    for (const p of shadowPuffs) {
      const cx = p.x * w;
      const cy = p.y * h;
      const rx = p.rx * w;
      const ry = p.ry * h;
      g.save();
      g.translate(cx, cy);
      g.scale(1, ry / rx);
      const grad = g.createRadialGradient(0, 0, rx * 0.08, 0, 0, rx);
      grad.addColorStop(0, `rgba(14, 28, 42, ${p.a})`);
      grad.addColorStop(0.55, `rgba(14, 28, 42, ${(p.a * 0.44).toFixed(3)})`);
      grad.addColorStop(1, "rgba(14, 28, 42, 0)");
      g.fillStyle = grad;
      g.beginPath();
      g.arc(0, 0, rx, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
    return canvas;
  }

  // 1) Alas kondensasi awan yang lebih datar & bernuansa biru-kelabu sejuk
  const baseCol = isGold ? "178, 134, 132" : "148, 172, 198";
  const underPuffs = [
    { x: 0.50, y: 0.66, rx: 0.36, ry: 0.17, a: 0.56 },
    { x: 0.30, y: 0.67, rx: 0.24, ry: 0.15, a: 0.48 },
    { x: 0.71, y: 0.65, rx: 0.24, ry: 0.15, a: 0.48 },
  ];
  for (const p of underPuffs) {
    const cx = p.x * w;
    const cy = p.y * h;
    const rx = p.rx * w;
    const ry = p.ry * h;
    g.save();
    g.translate(cx, cy);
    g.scale(1, ry / rx);
    const grad = g.createRadialGradient(0, 0, rx * 0.1, 0, 0, rx);
    grad.addColorStop(0, `rgba(${baseCol}, ${p.a})`);
    grad.addColorStop(0.62, `rgba(${baseCol}, ${(p.a * 0.42).toFixed(3)})`);
    grad.addColorStop(1, `rgba(${baseCol}, 0)`);
    g.fillStyle = grad;
    g.beginPath();
    g.arc(0, 0, rx, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }

  // 2) Kubah kumulus mengembang di tengah & atas yang tertimpa sinar matahari
  const topCol = isGold ? "255, 232, 198" : "255, 253, 249";
  const rimCol = isGold ? "255, 212, 166" : "242, 247, 252";
  const domePuffs = [
    { x: 0.50 + shift * 0.5, y: 0.50, rx: 0.29, ry: 0.24, a: 0.72, col: rimCol },
    { x: 0.33, y: 0.54, rx: 0.21, ry: 0.19, a: 0.64, col: rimCol },
    { x: 0.68, y: 0.53, rx: 0.21, ry: 0.19, a: 0.64, col: rimCol },
    { x: 0.44 + shift, y: 0.36, rx: 0.21, ry: 0.21, a: 0.78, col: topCol },
    { x: 0.59 - shift * 0.6, y: 0.41, rx: 0.17, ry: 0.17, a: 0.74, col: topCol },
    { x: 0.26, y: 0.56, rx: 0.14, ry: 0.13, a: 0.52, col: topCol },
    { x: 0.76, y: 0.56, rx: 0.13, ry: 0.12, a: 0.48, col: topCol },
  ];
  for (const p of domePuffs) {
    const cx = p.x * w;
    const cy = p.y * h;
    const rx = p.rx * w;
    const ry = p.ry * h;
    g.save();
    g.translate(cx, cy);
    g.scale(1, ry / rx);
    const grad = g.createRadialGradient(-rx * 0.12, -rx * 0.12, rx * 0.08, 0, 0, rx);
    grad.addColorStop(0, `rgba(${p.col}, ${p.a})`);
    grad.addColorStop(0.56, `rgba(${p.col}, ${(p.a * 0.55).toFixed(3)})`);
    grad.addColorStop(1, `rgba(${p.col}, 0)`);
    g.fillStyle = grad;
    g.beginPath();
    g.arc(0, 0, rx, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
  return canvas;
}

const STARS = Array.from({ length: 42 }, (_, i) => {
  const a = ((i * 2654435761) >>> 0) / 4294967296;
  const b = (((i + 17) * 2246822519) >>> 0) / 4294967296;
  const c = (((i + 53) * 3266489917) >>> 0) / 4294967296;
  return { x: a, y: b * 0.56, r: 0.7 + c * 1.1, phase: c * Math.PI * 2 };
});

const CLOUD_SLOTS = Array.from({ length: 14 }, (_, i) => {
  const r1 = (((i + 3) * 1597334677) >>> 0) / 4294967296;
  const r2 = (((i + 11) * 3812015801) >>> 0) / 4294967296;
  const r3 = (((i + 29) * 2971215073) >>> 0) / 4294967296;
  return {
    u: r1,
    v: r2,
    worldW: 340 + r3 * 380,
    worldH: 195 + r3 * 205,
    speed: 14 + r3 * 12,
    variant: i % 3,
    alpha: 0.65 + (i % 4) * 0.1,
  };
});

/**
 * Gambar stamp berpotongan tepat dengan batas layar [0..screenW, 0..screenH]
 * agar tidak pernah menyuruh GPU meraster piksel raksasa di luar layar saat zoom.
 */
function drawCroppedScreenStamp(ctx, stamp, dx, dy, dw, dh, screenW, screenH) {
  const x0 = Math.max(0, dx);
  const y0 = Math.max(0, dy);
  const x1 = Math.min(screenW, dx + dw);
  const y1 = Math.min(screenH, dy + dh);
  if (x1 <= x0 || y1 <= y0) return false;

  const sx = ((x0 - dx) / dw) * stamp.width;
  const sy = ((y0 - dy) / dh) * stamp.height;
  const sw = ((x1 - x0) / dw) * stamp.width;
  const sh = ((y1 - y0) / dh) * stamp.height;
  if (sw <= 0.25 || sh <= 0.25) return false;

  ctx.drawImage(stamp, sx, sy, sw, sh, x0, y0, x1 - x0, y1 - y0);
  return true;
}

export class Atmosphere {
  constructor() {
    this._shadowStamps = null;
    this._cloudStamps = null;
    this._goldCloudStamps = null;
    this._skyKey = "";
    this._skyGrad = null;
    this._sunGrad = null;
    this._goldGrad = null;
    this._vignette = null;
    this._vigW = 0;
    this._vigH = 0;
  }

  _ensureStamps() {
    if (!this._shadowStamps) {
      this._shadowStamps = [0, 1, 2].map((i) => buildPuffCanvas(i, "shadow"));
      this._cloudStamps = [0, 1, 2].map((i) => buildPuffCanvas(i, "day"));
      this._goldCloudStamps = [0, 1, 2].map((i) => buildPuffCanvas(i, "gold"));
    }
  }

  _ensureGradients(ctx, w, h, hours) {
    const bucket = Math.round((((hours % 24) + 24) % 24) * 12);
    const key = bucket + ":" + w + ":" + h;
    if (this._skyKey === key && this._skyGrad) return;
    this._skyKey = key;

    const pal = skyPaletteAt(hours);
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, rgbStr(pal[0]));
    g.addColorStop(0.36, rgbStr(pal[1]));
    g.addColorStop(0.74, rgbStr(pal[2]));
    g.addColorStop(1, rgbStr(pal[3]));
    this._skyGrad = g;

    const day = daylightAt(hours);
    const gold = goldenHourAt(hours);
    if (day > 0.05 || gold > 0.05) {
      const sunX = w * 0.14;
      const sunY = h * 0.14;
      const rad = Math.max(w, h) * 0.55;
      const sg = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, rad);
      const warmA = (0.14 * day + 0.24 * gold).toFixed(3);
      sg.addColorStop(0, gold > 0.2 ? `rgba(255, 224, 158, ${warmA})` : `rgba(255, 250, 232, ${warmA})`);
      sg.addColorStop(0.45, `rgba(255, 238, 198, ${(Number(warmA) * 0.35).toFixed(3)})`);
      sg.addColorStop(1, "rgba(255, 240, 200, 0)");
      this._sunGrad = sg;
    } else {
      this._sunGrad = null;
    }

    if (gold > 0.04) {
      const gg = ctx.createRadialGradient(w * 0.12, h * 0.08, 10, w * 0.12, h * 0.08, Math.max(w, h) * 0.82);
      gg.addColorStop(0, `rgba(255, 206, 128, ${(gold * 0.22).toFixed(3)})`);
      gg.addColorStop(0.5, `rgba(248, 178, 102, ${(gold * 0.09).toFixed(3)})`);
      gg.addColorStop(1, "rgba(180, 110, 88, 0)");
      this._goldGrad = gg;
    } else {
      this._goldGrad = null;
    }
  }

  /** Gambar latar langit dinamis 24 jam + bintang malam + awan cakrawala. */
  drawSky(ctx, w, h, hours = 12, time = 0) {
    this._ensureGradients(ctx, w, h, hours);
    ctx.fillStyle = this._skyGrad;
    ctx.fillRect(0, 0, w, h);

    if (this._sunGrad) {
      ctx.fillStyle = this._sunGrad;
      ctx.fillRect(0, 0, w, h);
    }

    const day = daylightAt(hours);
    const night = 1 - day;
    if (night > 0.35) {
      const starBase = (night - 0.35) / 0.65;
      ctx.fillStyle = "#eef4ff";
      for (let i = 0; i < STARS.length; i++) {
        const st = STARS[i];
        const tw = 0.45 + 0.55 * Math.sin(time * 1.8 + st.phase);
        ctx.globalAlpha = starBase * tw * 0.72;
        ctx.beginPath();
        ctx.arc(st.x * w, st.y * h, st.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    this._ensureStamps();
    if (this._cloudStamps && this._cloudStamps[0]) {
      const gold = goldenHourAt(hours);
      const stamps = gold > 0.25 && this._goldCloudStamps ? this._goldCloudStamps : this._cloudStamps;
      const cloudAlpha = 0.12 + day * 0.34 + gold * 0.14;
      for (let i = 0; i < 6; i++) {
        const stamp = stamps[i % 3];
        if (!stamp) continue;
        const spanW = w + 460;
        const cx = ((i * 290 + time * (6.2 + (i % 3) * 2.4)) % spanW) - 230;
        const cy = h * (0.04 + (i % 4) * 0.11);
        const dw = 230 + (i % 3) * 105;
        const dh = 122 + (i % 3) * 52;
        ctx.globalAlpha = cloudAlpha * (0.68 + (i % 3) * 0.14);
        drawCroppedScreenStamp(ctx, stamp, cx, cy, dw, dh, w, h);
      }
      ctx.globalAlpha = 1;
    }
  }

  /**
   * Gambar bayangan awan di ruang layar (source-cropped & dibatasi maks 5
   * awan terlihat) agar 100% aman dari overdraw GPU saat zoom 3x.
   */
  drawCloudShadowsScreen(ctx, worldBounds, originX, originY, zoom, screenW, screenH, time, hours = 12) {
    this._ensureStamps();
    if (!this._shadowStamps || !this._shadowStamps[0]) return;

    const day = daylightAt(hours);
    // Lembutkan bayangan awan saat zoom sangat dekat supaya fokus ke rumput/daun
    const zoomFade = zoom > 2.2 ? Math.max(0.25, 1 - (zoom - 2.2) * 0.65) : 1;
    const baseAlpha = (0.07 + day * 0.16) * zoomFade;
    const spanX = (worldBounds.maxX - worldBounds.minX) + 840;
    const spanY = (worldBounds.maxY - worldBounds.minY) + 480;
    const origX = worldBounds.minX - 420;
    const origY = worldBounds.minY - 240;

    let drawn = 0;
    for (let i = 0; i < CLOUD_SLOTS.length; i++) {
      if (drawn >= 5) break;
      const c = CLOUD_SLOTS[i];
      const stamp = this._shadowStamps[c.variant];
      if (!stamp) continue;

      const wx = origX + (((c.u * spanX + time * c.speed * WIND_DIR.x) % spanX) + spanX) % spanX - c.worldW * 0.5;
      const wy = origY + (((c.v * spanY + time * c.speed * WIND_DIR.y) % spanY) + spanY) % spanY - c.worldH * 0.5;

      const sx = originX + wx * zoom;
      const sy = originY + wy * zoom;
      const sw = c.worldW * zoom;
      const sh = c.worldH * zoom;
      if (sx + sw <= 0 || sx >= screenW || sy + sh <= 0 || sy >= screenH) continue;

      ctx.globalAlpha = baseAlpha * c.alpha;
      if (drawCroppedScreenStamp(ctx, stamp, sx, sy, sw, sh, screenW, screenH)) {
        drawn++;
      }
    }
    ctx.globalAlpha = 1;
  }

  /** Kabut tipis pagi & senja di atas danau (source-cropped di ruang layar). */
  drawValleyMistScreen(ctx, surface, originX, originY, zoom, screenW, screenH, time, hours = 12) {
    if (!surface || !surface.waterSamples || !surface.waterSamples.length) return;
    const h = ((hours % 24) + 24) % 24;
    const morning = Math.max(0, 1 - Math.abs(h - 6.6) / 2.4);
    const dusk = Math.max(0, 1 - Math.abs(h - 19.3) / 1.5) * 0.55;
    const mistStrength = Math.max(morning, dusk);
    if (mistStrength < 0.04) return;

    this._ensureStamps();
    const stamp = this._cloudStamps && this._cloudStamps[1];
    if (!stamp) return;

    const samples = surface.waterSamples;
    const step = Math.max(1, Math.floor(samples.length / 6));
    let drawn = 0;

    for (let i = 0; i < samples.length; i += step) {
      if (drawn >= 4) break;
      const s = samples[i];
      const driftX = Math.sin(time * 0.24 + i * 1.7) * 28 + ((time * 4.8 + i * 29) % 64) - 32;
      const driftY = Math.cos(time * 0.19 + i * 2.3) * 9;
      const rw = 180 + (i % 3) * 50;
      const rh = 82 + (i % 2) * 22;

      const sx = originX + (s.sx + driftX - rw * 0.5) * zoom;
      const sy = originY + (s.sy + driftY - rh * 0.52) * zoom;
      const sw = rw * zoom;
      const sh = rh * zoom;
      if (sx + sw <= 0 || sx >= screenW || sy + sh <= 0 || sy >= screenH) continue;

      const pulse = 0.65 + 0.35 * Math.sin(time * 0.45 + i * 2.1);
      ctx.globalAlpha = mistStrength * 0.18 * pulse;
      if (drawCroppedScreenStamp(ctx, stamp, sx, sy, sw, sh, screenW, screenH)) {
        drawn++;
      }
    }
    ctx.globalAlpha = 1;
  }

  /** Pewarnaan atmosfer layar penuh (jam emas, cahaya bulan, & vinyet halus). */
  drawScreenAtmosphere(ctx, w, h, hours = 12, time = 0, nightOverlay = null) {
    this._ensureGradients(ctx, w, h, hours);
    const day = daylightAt(hours);

    if (this._goldGrad) {
      ctx.fillStyle = this._goldGrad;
      ctx.fillRect(0, 0, w, h);
    }

    if (nightOverlay) {
      ctx.fillStyle = nightOverlay;
      ctx.fillRect(0, 0, w, h);
    } else if (day < 0.7) {
      const na = (1 - day / 0.7) * 0.32;
      ctx.fillStyle = `rgba(16, 28, 62, ${na.toFixed(3)})`;
      ctx.fillRect(0, 0, w, h);
    }

    if (!this._vignette || this._vigW !== w || this._vigH !== h) {
      const vg = ctx.createRadialGradient(
        w * 0.5, h * 0.46, Math.min(w, h) * 0.44,
        w * 0.5, h * 0.5, Math.max(w, h) * 0.82,
      );
      vg.addColorStop(0, "rgba(18, 28, 20, 0)");
      vg.addColorStop(1, "rgba(16, 26, 20, 0.18)");
      this._vignette = vg;
      this._vigW = w;
      this._vigH = h;
    }
    ctx.fillStyle = this._vignette;
    ctx.fillRect(0, 0, w, h);
    void time;
  }
}
