// src/render/props.js
// Properti tanah (pohon, semak, batu, rumput tepi air) digambar sebagai
// bentuk vektor Canvas. Tidak ada emoji, tidak ada gambar eksternal.
//
// Semua properti diturunkan dari hash ubin (stabil antar-frame), sehingga
// tidak ada data yang perlu disimpan.
//
// Performa:
//   - Hanya ubin yang terlihat yang diproses.
//   - Bayangan semua properti dalam satu "band" digabung jadi satu fill.
//   - Saat zoom kecil, properti diganti titik warna.

import { tileToScreen, tileNoise, shadeColor } from "./iso.js";
import { TREE_STYLES, ROCK_STYLE } from "./sprites.js";

const TREE_THRESHOLD = 0.74;
const PINE_THRESHOLD = 0.9;
const BUSH_THRESHOLD = 0.14;

/** Deskripsi properti untuk ubin tertentu, atau null. */
export function propAt(tile, tx, ty) {
  const n = tileNoise(tx, ty, 23);
  if (tile === "forest") {
    // Rumpang sesekali supaya hutan terlihat berkelompok, bukan kanopi padat.
    if (n < 0.12) return null;
    const kind = tileNoise(tx, ty, 31) > 0.55 ? "pine" : "broadleaf";
    return { kind, scale: 0.8 + tileNoise(tx, ty, 37) * 0.4, jitter: n };
  }
  if (tile === "grass") {
    if (n > TREE_THRESHOLD) {
      const kind = n > PINE_THRESHOLD ? "pine" : "broadleaf";
      return { kind, scale: 0.62 + tileNoise(tx, ty, 41) * 0.33, jitter: n };
    }
    if (n < BUSH_THRESHOLD) {
      return { kind: "bush", scale: 0.5 + tileNoise(tx, ty, 43) * 0.35, jitter: n };
    }
    return null;
  }
  if (tile === "sand") {
    return n > 0.92 ? { kind: "bush", scale: 0.4, jitter: n } : null;
  }
  if (tile === "mountain") {
    // Batuan hanya sesekali, supaya lereng tetap terlihat seperti padang.
    return n > 0.72 ? { kind: "rock", scale: 0.65 + tileNoise(tx, ty, 47) * 0.45, jitter: n } : null;
  }
  return null;
}

/** Kumpulkan properti per kedalaman (x + y) untuk urutan gambar isometrik. */
export function collectPropsByDepth(world, vis) {
  const buckets = new Map();
  const wl = world.waterLevel;
  for (let x = vis.x0; x <= vis.x1; x++) {
    for (let y = vis.y0; y <= vis.y1; y++) {
      const tile = world.getTile(x, y);
      if (!tile) continue;
      const prop = propAt(tile, x, y);
      if (!prop) continue;
      // Pohon/batu tidak boleh berdiri di area yang tergenang. Ubin darat di
      // tepi danau bisa punya sebagian sudut di bawah air; properti dianggap
      // basah bila pusatnya (titik tengah ubin) di bawah garis air.
      if (prop.kind !== "bush") {
        const cxh = (world.cornerHeight(x, y) + world.cornerHeight(x + 1, y) +
          world.cornerHeight(x, y + 1) + world.cornerHeight(x + 1, y + 1)) / 4;
        if (cxh <= wl + 1.4) continue;
      }
      const depth = x + y;
      let list = buckets.get(depth);
      if (!list) {
        list = [];
        buckets.set(depth, list);
      }
      list.push({ x, y, prop });
    }
  }
  return buckets;
}

/** Gambar bayangan + properti satu kedalaman. */
export function drawPropsForDepth(ctx, list, surfaceOffset, tileW, tileH, zoom, world = null) {
  if (!list.length) return;
  // Urutkan kiri -> kanan supaya pohon kanan menutupi pohon kiri bila berimpit.
  list.sort((a, b) => a.y - b.y);

  if (zoom < 0.55) {
    // Zoom jauh: pohon diganti siluet kerucut kecil (bukan titik) supaya
    // hutan tetap terbaca sebagai hutan saat melihat seluruh peta.
    const dark = new Path2D();
    const mid = new Path2D();
    for (const item of list) {
      const p = tileToScreen(item.x, item.y, tileW, tileH);
      const off = surfaceOffset(item.x, item.y);
      const cx = p.x + (tileNoise(item.x, item.y, 9) - 0.5) * tileW * 0.3;
      const cy = p.y + off + tileH * 0.52;
      const h = 9 + item.prop.scale * 5;
      const w = h * 0.42;
      const path = item.prop.kind === "bush" || item.prop.kind === "rock" ? mid : dark;
      path.moveTo(cx, cy - h);
      path.lineTo(cx + w, cy);
      path.lineTo(cx - w, cy);
      path.closePath();
    }
    ctx.fillStyle = "rgba(42,74,34,0.8)";
    ctx.fill(dark);
    ctx.fillStyle = "rgba(76,110,52,0.75)";
    ctx.fill(mid);
    return;
  }

  // Bayangan jatuh: memanjang ke kanan-bawah (matahari dari kiri-atas),
  // bukan lingkaran simetris. Ini yang membuat pohon terasa "menempel" di
  // tanah dan memberi kesan 3D.
  const shadow = new Path2D();
  for (const item of list) {
    const pos = basePoint(item, surfaceOffset, tileW, tileH, world);
    const scale = item.prop.scale;
    const r = tileW * 0.135 * scale;
    const off = tileW * 0.1 * scale; // pergeseran bayangan
    const tall = item.prop.kind === "pine" ? 1.5 : 1.25;
    shadow.moveTo(pos.cx + off + r, pos.cy + off * 0.45);
    shadow.ellipse(pos.cx + off, pos.cy + off * 0.45, r * tall, r * 0.42, 0, 0, Math.PI * 2);
  }
  ctx.fillStyle = "rgba(34, 52, 26, 0.10)";
  ctx.fill(shadow);

  // Inti bayangan lebih gelap tepat di bawah pohon (kontak dengan tanah).
  const core = new Path2D();
  for (const item of list) {
    const pos = basePoint(item, surfaceOffset, tileW, tileH, world);
    const r = tileW * 0.085 * item.prop.scale;
    core.moveTo(pos.cx + r, pos.cy);
    core.ellipse(pos.cx, pos.cy, r, r * 0.5, 0, 0, Math.PI * 2);
  }
  ctx.fillStyle = "rgba(28, 44, 22, 0.14)";
  ctx.fill(core);

  for (const item of list) {
    const pos = basePoint(item, surfaceOffset, tileW, tileH, world);
    const variant = tileNoise(item.x, item.y, 57);
    const sprite = getSprite(item.prop, tileW, variant);
    if (sprite) {
      ctx.drawImage(sprite.canvas, pos.cx - sprite.ax, pos.cy - sprite.ay, sprite.w, sprite.h);
    } else {
      drawProp(ctx, item.prop, pos.cx, pos.cy, tileW, variant);
    }
  }
}

// ---------------------------------------------------------------------------
// Atlas sprite properti
// ---------------------------------------------------------------------------
// Menggambar pohon langsung per frame berarti puluhan ribu operasi fill per
// detik di HP kelas bawah. Jadi tiap jenis/ukuran/variasi properti
// dipra-render SEKALI ke canvas kecil, lalu cukup drawImage() (jauh murah).
// Kalau document tidak tersedia (unit test Node), otomatis kembali ke
// gambar vektor langsung.

const SPRITE_CACHE = new Map();
const SCALE_BUCKETS = [0.6, 0.85, 1.1];
const VARIANT_BUCKETS = 3;
const SPRITE_TYPES = ["broadleaf", "pine", "bush", "rock"];

function bucketOf(value, buckets) {
  let best = 0;
  let diff = Infinity;
  for (let i = 0; i < buckets.length; i++) {
    const d = Math.abs(buckets[i] - value);
    if (d < diff) {
      diff = d;
      best = i;
    }
  }
  return best;
}

function getSprite(prop, tileW, variant) {
  if (typeof document === "undefined" || typeof document.createElement !== "function") return null;
  const type = SPRITE_TYPES.includes(prop.kind) ? prop.kind : "broadleaf";
  if (tileW !== 64) return null; // atlas dibuat untuk ukuran ubin standar
  const scaleIdx = bucketOf(prop.scale, SCALE_BUCKETS);
  const varIdx = Math.min(VARIANT_BUCKETS - 1, Math.floor(variant * VARIANT_BUCKETS));
  const key = type + ":" + scaleIdx + ":" + varIdx;
  let sprite = SPRITE_CACHE.get(key);
  if (!sprite) {
    sprite = buildSprite(type, SCALE_BUCKETS[scaleIdx], (varIdx + 0.5) / VARIANT_BUCKETS);
    SPRITE_CACHE.set(key, sprite);
  }
  return sprite;
}

function buildSprite(kind, scale, variant) {
  // Digambar 2x lalu diperkecil saat drawImage -> tetap tajam di layar retina.
  const RES = 2;
  const pad = 5;
  const w = 64;
  const h = 76;
  const canvas = document.createElement("canvas");
  canvas.width = w * RES;
  canvas.height = h * RES;
  const ctx = canvas.getContext("2d");
  ctx.scale(RES, RES);
  const baseX = w / 2;
  const baseY = h - pad;
  if (kind === "rock") drawRock(ctx, baseX, baseY, scale);
  else if (kind === "bush") drawBush(ctx, baseX, baseY, scale, variant);
  else drawTree(ctx, baseX, baseY, scale, kind, variant);
  return { canvas, ax: baseX, ay: baseY, w, h };
}

/** Buang cache atlas (mis. setelah mengubah desain pohon saat dev). */
export function clearSpriteCache() {
  SPRITE_CACHE.clear();
}

function basePoint(item, surfaceOffset, tileW, tileH, world) {
  const p = tileToScreen(item.x, item.y, tileW, tileH);
  // Posisikan pohon di titik acak dalam ubin, lalu ikuti tinggi tanah di
  // titik itu (bukan tinggi rata-rata ubin) supaya pohon di lereng tetap
  // menapak tanah.
  const fx = item.x + 0.5 + (tileNoise(item.x, item.y, 9) - 0.5) * 0.34;
  const fy = item.y + 0.5 + (tileNoise(item.x, item.y, 13) - 0.5) * 0.34;
  let ground;
  if (world && typeof world.heightAt === "function" && world.waterLevel !== undefined) {
    ground = world.heightAt(fx, fy) - world.waterLevel;
  } else {
    ground = -surfaceOffset(item.x, item.y);
  }
  return {
    cx: p.x + (fx - item.x - 0.5) * tileW,
    cy: p.y + tileH / 2 + (fy - item.y - 0.5) * tileH - ground,
  };
}

export function drawProp(ctx, prop, cx, cy, tileW, variant = 0) {
  const s = tileW / 64;
  if (prop.kind === "rock") return drawRock(ctx, cx, cy, prop.scale * s);
  if (prop.kind === "bush") return drawBush(ctx, cx, cy, prop.scale * s, variant);
  return drawTree(ctx, cx, cy, prop.scale * s, prop.kind, variant);
}

function drawTree(ctx, cx, cy, s, kind, variant) {
  const style = TREE_STYLES[kind] || TREE_STYLES.broadleaf;
  const isPine = kind === "pine";
  const h = (isPine ? 42 : 32) * s;
  const trunkW = (isPine ? 2.1 : 2.8) * s;
  const lean = (variant - 0.5) * 2 * s;

  // --- Akar: dua guratan kecil di pangkal batang -------------------------
  ctx.strokeStyle = shadeColor(style.trunk, -0.12);
  ctx.lineWidth = 1.15 * s;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(cx - trunkW * 0.9, cy + 0.6 * s);
  ctx.lineTo(cx - trunkW * 1.9, cy + 1.4 * s);
  ctx.moveTo(cx + trunkW * 0.9, cy + 0.5 * s);
  ctx.lineTo(cx + trunkW * 1.7, cy + 1.3 * s);
  ctx.stroke();
  ctx.lineCap = "butt";

  // --- Batang: trapesium dengan sisi terang & gelap ----------------------
  const trunkTop = cy - (isPine ? h * 0.92 : h * 0.62);
  ctx.beginPath();
  ctx.moveTo(cx - trunkW * 0.5, cy);
  ctx.lineTo(cx + trunkW * 0.5, cy);
  ctx.lineTo(cx + trunkW * 0.3 + lean * 0.6, trunkTop);
  ctx.lineTo(cx - trunkW * 0.3 + lean * 0.6, trunkTop);
  ctx.closePath();
  ctx.fillStyle = style.trunk;
  ctx.fill();

  // Sisi terang batang (kiri, karena matahari dari kiri-atas).
  ctx.beginPath();
  ctx.moveTo(cx - trunkW * 0.5, cy);
  ctx.lineTo(cx - trunkW * 0.1, cy);
  ctx.lineTo(cx - trunkW * 0.08 + lean * 0.6, trunkTop);
  ctx.lineTo(cx - trunkW * 0.3 + lean * 0.6, trunkTop);
  ctx.closePath();
  ctx.fillStyle = shadeColor(style.trunk, 0.16);
  ctx.fill();

  // Goresan kulit kayu.
  ctx.strokeStyle = shadeColor(style.trunk, -0.18);
  ctx.lineWidth = 0.6 * s;
  ctx.beginPath();
  for (let i = 0; i < 3; i++) {
    const t = 0.22 + i * 0.24;
    const yy = cy - (cy - trunkTop) * t;
    ctx.moveTo(cx - trunkW * 0.34 + lean * t * 0.6, yy);
    ctx.lineTo(cx + trunkW * 0.16 + lean * t * 0.6, yy - 1.1 * s);
  }
  ctx.stroke();

  if (isPine) {
    // --- Pinus: 4 lapis dedaunan bergerigi (bukan segitiga polos) ----------
    // Tiap lapis digambar sebagai gumpalan bergerigi supaya terbaca sebagai
    // jarum, lalu diberi sisi terang & bayangan dasar.
    const layers = 4;
    for (let i = 0; i < layers; i++) {
      const w = (15 - i * 2.9) * s;
      const yBase = cy - h * (0.26 + i * 0.2);
      const yTip = yBase - h * 0.3;
      const bx = cx + lean * (0.28 + i * 0.16);
      const leaf = style.leaves[Math.min(i + 1, style.leaves.length - 1)];

      // Gumpalan bergerigi: 5 titik luar dengan lekukan di antaranya.
      ctx.beginPath();
      ctx.moveTo(bx, yTip);
      const spikes = 5;
      for (let sp = 1; sp <= spikes; sp++) {
        const t = sp / spikes; // 0..1 dari puncak ke tepi
        const side = sp % 2 === 0 ? 1 : -1;
        const px = bx + side * w * t;
        const py = yTip + (yBase - yTip) * t;
        // Ujung luar.
        ctx.lineTo(px, py + 1.4 * s);
        // Lekukan masuk.
        if (sp < spikes) {
          const nx = bx + side * w * (t + 0.09);
          ctx.lineTo(nx, py - 0.9 * s);
        }
      }
      ctx.lineTo(bx + w * 0.3, yBase + 2.2 * s);
      ctx.lineTo(bx - w * 0.28, yBase + 2.2 * s);
      ctx.closePath();
      ctx.fillStyle = leaf;
      ctx.fill();

      // Sisi terang di kiri.
      ctx.globalAlpha = 0.42;
      ctx.beginPath();
      ctx.moveTo(bx, yTip + 1.3 * s);
      ctx.lineTo(bx - w * 0.72, yBase - h * 0.02);
      ctx.lineTo(bx - w * 0.2, yBase + 1.6 * s);
      ctx.closePath();
      ctx.fillStyle = style.leaves[style.leaves.length - 1];
      ctx.fill();
      ctx.globalAlpha = 1;

      // Bayangan tipis di dasar lapis.
      ctx.globalAlpha = 0.16;
      ctx.fillStyle = "#132510";
      ctx.beginPath();
      ctx.ellipse(bx, yBase + 2.1 * s, w * 0.85, 1.5 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    // Puncak runcing.
    ctx.beginPath();
    ctx.moveTo(cx + lean * 1.4, cy - h * 1.06);
    ctx.lineTo(cx + lean * 1.4 + 2.1 * s, cy - h * 0.94);
    ctx.lineTo(cx + lean * 1.4 - 2.1 * s, cy - h * 0.94);
    ctx.closePath();
    ctx.fillStyle = style.leaves[style.leaves.length - 1];
    ctx.fill();
    return;
  }

  // --- Pohon berdaun lebar: cabang + gugusan daun -----------------------
  // Cabang terlihat di antara daun.
  ctx.strokeStyle = shadeColor(style.trunk, 0.02);
  ctx.lineWidth = 1.5 * s;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(cx + lean * 0.4, cy - h * 0.52);
  ctx.quadraticCurveTo(cx + lean - 6 * s, cy - h * 0.66, cx + lean - 9 * s, cy - h * 0.78);
  ctx.moveTo(cx + lean * 0.5, cy - h * 0.58);
  ctx.quadraticCurveTo(cx + lean + 5 * s, cy - h * 0.7, cx + lean + 8 * s, cy - h * 0.82);
  ctx.stroke();
  ctx.lineCap = "butt";

  const r = 10 * s;
  const topY = cy - h * 0.86;
  const blobs = [
    // Lapisan bawah (gelap) supaya ada volume.
    { x: cx + lean - r * 0.95, y: cy - h * 0.42, rr: r * 0.82, c: style.leaves[0] },
    { x: cx + lean + r * 0.95, y: cy - h * 0.46, rr: r * 0.78, c: style.leaves[0] },
    { x: cx + lean, y: cy - h * 0.34, rr: r * 0.85, c: style.leaves[0] },
    // Lapisan tengah.
    { x: cx + lean - r * 0.6, y: cy - h * 0.6, rr: r * 0.85, c: style.leaves[1] },
    { x: cx + lean + r * 0.7, y: cy - h * 0.62, rr: r * 0.8, c: style.leaves[1] },
    // Puncak.
    { x: cx + lean * 1.25, y: topY, rr: r * 0.95, c: style.leaves[2] },
    { x: cx + lean * 1.1 - r * 0.3, y: topY - r * 0.35, rr: r * 0.6, c: style.leaves[3] },
    // Kilau matahari di kiri-atas.
    { x: cx + lean - r * 0.45, y: topY + r * 0.15, rr: r * 0.42, c: style.leaves[3] },
  ];
  for (const b of blobs) {
    ctx.beginPath();
    ctx.ellipse(b.x, b.y, b.rr, b.rr * 0.92, 0, 0, Math.PI * 2);
    ctx.fillStyle = b.c;
    ctx.fill();
  }

  // Bintik daun: beberapa titik kecil lebih terang di puncak.
  ctx.globalAlpha = 0.5;
  ctx.fillStyle = style.leaves[3];
  ctx.beginPath();
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + variant * 3;
    const px = cx + lean + Math.cos(a) * r * 0.45;
    const py = topY - Math.abs(Math.sin(a)) * r * 0.35;
    ctx.moveTo(px + 1.2 * s, py);
    ctx.ellipse(px, py, 1.2 * s, 0.8 * s, 0, 0, Math.PI * 2);
  }
  ctx.fill();
  ctx.globalAlpha = 1;
}

function drawBush(ctx, cx, cy, s, variant) {
  const style = TREE_STYLES.bush;
  const r = 6.2 * s;

  // Daun bawah (gelap).
  ctx.beginPath();
  ctx.ellipse(cx - r * 0.55, cy - r * 0.42, r * 0.78, r * 0.6, 0, 0, Math.PI * 2);
  ctx.fillStyle = style.leaves[0];
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(cx + r * 0.55, cy - r * 0.45, r * 0.72, r * 0.58, 0, 0, Math.PI * 2);
  ctx.fillStyle = style.leaves[1];
  ctx.fill();

  // Puncak.
  ctx.beginPath();
  ctx.ellipse(cx + (variant - 0.5) * r * 0.45, cy - r * 0.95, r * 0.72, r * 0.62, 0, 0, Math.PI * 2);
  ctx.fillStyle = style.leaves[2];
  ctx.fill();

  // Kilau kecil di kiri-atas.
  ctx.globalAlpha = 0.55;
  ctx.beginPath();
  ctx.ellipse(cx - r * 0.28, cy - r * 1.1, r * 0.26, r * 0.18, 0, 0, Math.PI * 2);
  ctx.fillStyle = shadeColor(style.leaves[2], 0.2);
  ctx.fill();
  ctx.globalAlpha = 1;

  // Beberapa daun titik supaya tidak terlihat seperti bola.
  ctx.fillStyle = style.leaves[0];
  ctx.globalAlpha = 0.45;
  for (let i = 0; i < 3; i++) {
    const a = variant * 6 + i * 2.1;
    ctx.beginPath();
    ctx.ellipse(cx + Math.cos(a) * r * 0.6, cy - r * 0.7 + Math.sin(a) * r * 0.25, 1.1 * s, 0.7 * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawRock(ctx, cx, cy, s) {
  const w = 8.2 * s;
  const h = 6.4 * s;

  // Badan batu.
  ctx.beginPath();
  ctx.moveTo(cx - w, cy);
  ctx.lineTo(cx - w * 0.62, cy - h * 0.88);
  ctx.lineTo(cx - w * 0.08, cy - h * 1.18);
  ctx.lineTo(cx + w * 0.55, cy - h * 0.72);
  ctx.lineTo(cx + w * 0.92, cy - h * 0.18);
  ctx.lineTo(cx + w * 0.72, cy);
  ctx.closePath();
  ctx.fillStyle = ROCK_STYLE.base;
  ctx.fill();

  // Sisi terang (menghadap matahari kiri-atas).
  ctx.beginPath();
  ctx.moveTo(cx - w * 0.62, cy - h * 0.88);
  ctx.lineTo(cx - w * 0.08, cy - h * 1.18);
  ctx.lineTo(cx + w * 0.18, cy - h * 0.62);
  ctx.lineTo(cx - w * 0.42, cy - h * 0.38);
  ctx.closePath();
  ctx.fillStyle = ROCK_STYLE.light;
  ctx.fill();

  // Sisi gelap (kanan-bawah).
  ctx.beginPath();
  ctx.moveTo(cx + w * 0.18, cy - h * 0.62);
  ctx.lineTo(cx + w * 0.55, cy - h * 0.72);
  ctx.lineTo(cx + w * 0.92, cy - h * 0.18);
  ctx.lineTo(cx + w * 0.72, cy);
  ctx.lineTo(cx + w * 0.12, cy);
  ctx.closePath();
  ctx.fillStyle = ROCK_STYLE.dark;
  ctx.fill();

  // Retakan.
  ctx.strokeStyle = "rgba(48, 44, 36, 0.35)";
  ctx.lineWidth = 0.7 * s;
  ctx.beginPath();
  ctx.moveTo(cx - w * 0.28, cy - h * 0.86);
  ctx.lineTo(cx - w * 0.02, cy - h * 0.5);
  ctx.lineTo(cx + w * 0.2, cy - h * 0.42);
  ctx.stroke();

  // Lumut di dasar batu.
  ctx.globalAlpha = 0.32;
  ctx.fillStyle = "#6d8f43";
  ctx.beginPath();
  ctx.ellipse(cx - w * 0.3, cy - 0.6 * s, w * 0.34, 1.6 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  // Kerikil kecil di samping.
  ctx.fillStyle = shadeColor(ROCK_STYLE.base, -0.1);
  ctx.beginPath();
  ctx.ellipse(cx + w * 0.85, cy - 0.4 * s, 1.5 * s, 1.0 * s, 0, 0, Math.PI * 2);
  ctx.fill();
}
