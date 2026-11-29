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
  for (let x = vis.x0; x <= vis.x1; x++) {
    for (let y = vis.y0; y <= vis.y1; y++) {
      const tile = world.getTile(x, y);
      if (!tile) continue;
      const prop = propAt(tile, x, y);
      if (!prop) continue;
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

  const shadow = new Path2D();
  for (const item of list) {
    const pos = basePoint(item, surfaceOffset, tileW, tileH, world);
    const r = tileW * 0.115 * item.prop.scale;
    shadow.moveTo(pos.cx + r, pos.cy);
    shadow.ellipse(pos.cx, pos.cy, r, r * 0.45, 0, 0, Math.PI * 2);
  }
  ctx.fillStyle = "rgba(32,50,26,0.085)";
  ctx.fill(shadow);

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
  const pad = 4;
  const w = 48;
  const h = 56;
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
  const h = (kind === "pine" ? 40 : 30) * s;
  const trunkW = 2.3 * s;
  const lean = (variant - 0.5) * 2 * s;

  // Batang
  ctx.beginPath();
  ctx.moveTo(cx - trunkW / 2, cy);
  ctx.lineTo(cx + trunkW / 2, cy);
  ctx.lineTo(cx + trunkW / 2 + lean * 0.5, cy - h * 0.6);
  ctx.lineTo(cx - trunkW / 2 + lean * 0.5, cy - h * 0.6);
  ctx.closePath();
  ctx.fillStyle = style.trunk;
  ctx.fill();

  if (kind === "pine") {
    for (let i = 0; i < 3; i++) {
      const w = (16 - i * 3.6) * s;
      const yBase = cy - h * (0.3 + i * 0.23);
      const yTip = yBase - h * 0.42;
      const bx = cx + lean * (0.3 + i * 0.2);
      ctx.beginPath();
      ctx.moveTo(bx, yTip);
      ctx.lineTo(bx + w, yBase);
      ctx.quadraticCurveTo(bx, yBase + 2.2 * s, bx - w, yBase);
      ctx.closePath();
      ctx.fillStyle = style.leaves[Math.min(i, style.leaves.length - 1)];
      ctx.fill();
      // Sisi terang.
      ctx.beginPath();
      ctx.moveTo(bx, yTip + 1.6 * s);
      ctx.lineTo(bx + w * 0.9, yBase - 1);
      ctx.lineTo(bx - w * 0.05, yBase - 1);
      ctx.closePath();
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = style.leaves[style.leaves.length - 1];
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    return;
  }

  const r = 10 * s;
  const topY = cy - h * 0.82;
  const blobs = [
    { x: cx + lean - r * 0.8, y: cy - h * 0.44, rr: r * 0.8, c: style.leaves[1] },
    { x: cx + lean + r * 0.75, y: cy - h * 0.48, rr: r * 0.78, c: style.leaves[1] },
    { x: cx + lean * 1.3, y: topY, rr: r, c: style.leaves[2] },
    { x: cx + lean * 1.1 - r * 0.25, y: topY - r * 0.3, rr: r * 0.62, c: style.leaves[3] },
    // Sisi gelap di bawah supaya pohon terbaca sebagai volume.
    { x: cx + lean - r * 0.15, y: cy - h * 0.28, rr: r * 0.72, c: style.leaves[0] },
  ];
  for (const b of blobs) {
    ctx.beginPath();
    ctx.ellipse(b.x, b.y, b.rr, b.rr * 0.9, 0, 0, Math.PI * 2);
    ctx.fillStyle = b.c;
    ctx.fill();
  }
}

function drawBush(ctx, cx, cy, s, variant) {
  const style = TREE_STYLES.bush;
  const r = 5.6 * s;
  ctx.beginPath();
  ctx.ellipse(cx - r * 0.6, cy - r * 0.5, r * 0.8, r * 0.66, 0, 0, Math.PI * 2);
  ctx.fillStyle = style.leaves[0];
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(cx + r * 0.5, cy - r * 0.55, r * 0.68, r * 0.58, 0, 0, Math.PI * 2);
  ctx.fillStyle = style.leaves[1];
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(cx + (variant - 0.5) * r * 0.5, cy - r * 0.95, r * 0.7, r * 0.6, 0, 0, Math.PI * 2);
  ctx.fillStyle = style.leaves[2];
  ctx.fill();
}

function drawRock(ctx, cx, cy, s) {
  const w = 7.5 * s;
  const h = 6 * s;
  ctx.beginPath();
  ctx.moveTo(cx - w, cy);
  ctx.lineTo(cx - w * 0.55, cy - h);
  ctx.lineTo(cx + w * 0.15, cy - h * 1.15);
  ctx.lineTo(cx + w, cy - h * 0.3);
  ctx.lineTo(cx + w * 0.8, cy);
  ctx.closePath();
  ctx.fillStyle = ROCK_STYLE.base;
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(cx - w * 0.55, cy - h);
  ctx.lineTo(cx + w * 0.15, cy - h * 1.15);
  ctx.lineTo(cx + w, cy - h * 0.3);
  ctx.lineTo(cx + w * 0.2, cy - h * 0.55);
  ctx.closePath();
  ctx.fillStyle = shadeColor(ROCK_STYLE.light, 0.05);
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(cx - w, cy);
  ctx.lineTo(cx - w * 0.55, cy - h);
  ctx.lineTo(cx - w * 0.12, cy - h * 0.35);
  ctx.lineTo(cx - w * 0.3, cy);
  ctx.closePath();
  ctx.fillStyle = ROCK_STYLE.dark;
  ctx.fill();
}
